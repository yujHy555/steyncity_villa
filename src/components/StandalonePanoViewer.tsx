import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { Compass, Loader2, Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { buildCourtyardVillaScene, type ZoneMaterialsState } from '../three/CourtyardVillaScene';
import {
  capture360EquirectFromScene,
  generateHeuristic360DepthMap,
  VILLA_360_ROOM_PRESETS,
} from '../services/panorama360Service';
import { Panorama360Viewer } from './Panorama360Viewer';

interface Props {
  zoneMaterials: ZoneMaterialsState;
  defaultPropertyTitle: string;
}

/**
 * Full-screen, zero-chrome standalone 360° Panorama Viewer rendered when opening a shared link
 * (`?panoViewer=1&pano=...` or `?panoViewer=1&room=...&lighting=...`).
 * Engineered for silky zero-flash mobile touch (1-finger swipe + flick inertia, 2-finger pinch zoom,
 * optional Gyroscope VR look-around, and thumb-friendly mobile controls) + ultrawide desktop.
 */
export const StandalonePanoViewer: React.FC<Props> = ({ zoneMaterials, defaultPropertyTitle }) => {
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const sharedPanoParam = params.get('pano') || '';
  const roomParam = params.get('room') || 'pool-terrace';
  const lightingParam = params.get('lighting');
  const lightingMode: 'daylight' | 'overcast' | 'dusk' =
    lightingParam === 'overcast' || lightingParam === 'dusk' ? lightingParam : 'daylight';

  const preset = VILLA_360_ROOM_PRESETS.find((p) => p.id === roomParam) ?? VILLA_360_ROOM_PRESETS[0];
  const title = params.get('title') || `${defaultPropertyTitle} — ${preset.name}`;
  const subtitle =
    params.get('subtitle') ||
    (sharedPanoParam ? 'Interactive 360° AI Photoreal Panorama' : `${preset.subtitle} • Interactive 360° WebGL Panorama`);

  const [panoUrl, setPanoUrl] = useState<string>('');
  const [depthMapUrl, setDepthMapUrl] = useState<string>('');
  const [loadingMsg, setLoadingMsg] = useState<string>('Loading Interactive 360° Panorama…');
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [fov, setFov] = useState<number>(74);
  const [gyroEnabled, setGyroEnabled] = useState<boolean>(false);
  const [showMobileHint, setShowMobileHint] = useState<boolean>(true);
  const [resetNonce, setResetNonce] = useState<number>(0);

  const isTouchDevice =
    typeof window !== 'undefined' &&
    (window.innerWidth < 900 || (navigator.maxTouchPoints ?? 0) > 0);

  useEffect(() => {
    const t = window.setTimeout(() => setShowMobileHint(false), 4500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (sharedPanoParam && /^https?:\/\//i.test(sharedPanoParam)) {
        setPanoUrl(sharedPanoParam);
        // Skip heavy client-side depth heuristic on mobile touch devices for instant, zero-stutter 60fps mobile rendering
        if (!isTouchDevice) {
          try {
            const depth = await generateHeuristic360DepthMap(sharedPanoParam, 512, 256);
            if (!cancelled) setDepthMapUrl(depth);
          } catch {
            // viewer renders cleanly without depth map
          }
        }
        return;
      }

      setLoadingMsg(`Rendering 360° ${preset.name} (${lightingMode})…`);
      await new Promise((r) => window.setTimeout(r, 40));
      if (cancelled) return;

      const offScene = new THREE.Scene();
      const offRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      offRenderer.setPixelRatio(1);
      offRenderer.setSize(512, 512, false);
      offRenderer.shadowMap.enabled = true;
      offRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
      offRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      offRenderer.toneMappingExposure = lightingMode === 'dusk' ? 0.92 : lightingMode === 'overcast' ? 0.96 : 0.92;

      let resolveLoaded: (() => void) | null = null;
      const assetsReady = new Promise<void>((resolve) => {
        resolveLoaded = resolve;
        window.setTimeout(resolve, 1800);
      });
      const rig = buildCourtyardVillaScene(offScene, zoneMaterials, offRenderer, (p) => {
        if (p.done) resolveLoaded?.();
      });
      rig.setCutaway('roof');
      rig.setLighting(lightingMode);
      rig.setTerrainDisplayMode('texture-only');
      rig.setOuterEnvironment('estate-parkland');
      rig.setAllDoors(true);
      const bounceFill = new THREE.HemisphereLight(
        lightingMode === 'dusk' ? '#ffd9b3' : '#f4f8ff',
        lightingMode === 'dusk' ? '#2c2638' : '#7a6f62',
        lightingMode === 'dusk' ? 0.55 : lightingMode === 'overcast' ? 0.5 : 0.62,
      );
      offScene.add(bounceFill);

      await assetsReady;
      await new Promise((r) => window.setTimeout(r, 240));
      if (cancelled) {
        rig.dispose();
        offRenderer.dispose();
        return;
      }
      offRenderer.shadowMap.needsUpdate = true;
      const captured = capture360EquirectFromScene(
        offRenderer,
        offScene,
        preset.worldPos,
        isTouchDevice ? 1536 : 2048,
        isTouchDevice ? 768 : 1024,
      );
      rig.dispose();
      offRenderer.dispose();

      if (!isTouchDevice) {
        const depth = await generateHeuristic360DepthMap(captured, 512, 256);
        if (!cancelled) setDepthMapUrl(depth);
      }
      if (!cancelled) {
        setPanoUrl(captured);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [sharedPanoParam, preset, lightingMode, zoneMaterials, isTouchDevice]);

  const toggleGyro = async () => {
    if (gyroEnabled) {
      setGyroEnabled(false);
      return;
    }
    try {
      const devOrient = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> };
      if (typeof devOrient?.requestPermission === 'function') {
        const res = await devOrient.requestPermission();
        if (res !== 'granted') return;
      }
      setAutoSpin(false);
      setGyroEnabled(true);
    } catch {
      setGyroEnabled(false);
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="relative h-[100dvh] w-screen overflow-hidden bg-[#0a0e16] text-white select-none"
      style={{ touchAction: 'none', overscrollBehavior: 'none' }}
    >
      {panoUrl ? (
        <Panorama360Viewer
          key={resetNonce}
          panoUrl={panoUrl}
          depthMapUrl={depthMapUrl}
          parallaxStrength={isTouchDevice ? 0 : 0.62}
          autoSpin={autoSpin}
          fovOverride={fov}
          gyroEnabled={gyroEnabled}
          onUserInteract={() => setShowMobileHint(false)}
          hotspots={[]}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-[#E5DEC9]">
          <Loader2 className="h-7 w-7 animate-spin text-[#C7AD84]" />
          <div className="text-xs font-semibold tracking-[0.18em] uppercase">{loadingMsg}</div>
        </div>
      )}

      {/* Top-Left Title Badge (compact on mobile, crisp on desktop) */}
      <div className="pointer-events-none fixed top-3 left-3 right-3 z-20 max-w-[420px] rounded-xl border border-white/15 bg-[#0a0e16]/72 px-3 py-2 backdrop-blur-md sm:top-4 sm:left-4 sm:right-auto sm:px-3.5 sm:py-2.5">
        <div className="truncate text-[12px] font-bold tracking-[0.11em] uppercase text-[#F5EAD6] sm:text-[13px]">
          {title}
        </div>
        <div className="mt-0.5 truncate text-[10.5px] text-white/75 sm:text-[11px]">{subtitle}</div>
      </div>

      {/* Gentle 1-time mobile swipe / pinch gesture hint (auto-hides on first touch or 4.5s) */}
      {showMobileHint && panoUrl && (
        <div className="pointer-events-none fixed top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#C7AD84]/50 bg-[#0a0e16]/82 px-4 py-2 text-center text-[11px] font-medium tracking-wide text-[#F5EAD6] shadow-xl backdrop-blur-md">
          {isTouchDevice ? 'Swipe to look 360° • Pinch to zoom • Tap Gyro' : 'Drag to look 360° • Scroll to zoom'}
        </div>
      )}

      {/* Bottom-Center Thumb-Friendly Controls Bar (responsive mobile + desktop) */}
      <div
        className="fixed bottom-3 left-1/2 z-20 flex max-w-[calc(100vw-20px)] -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/20 bg-[#0a0e16]/82 px-2.5 py-1.5 shadow-2xl backdrop-blur-md sm:bottom-4 sm:gap-2 sm:px-3"
        style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {/* Zoom Out / In — thumb-sized for 1-hand mobile zoom */}
        <button
          type="button"
          onClick={() => setFov((v) => Math.min(102, v + 10))}
          aria-label="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white active:scale-95 hover:border-[#C7AD84]"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setFov((v) => Math.max(38, v - 10))}
          aria-label="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white active:scale-95 hover:border-[#C7AD84]"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        {/* Mobile Gyroscope VR Look-Around Toggle */}
        {isTouchDevice && (
          <button
            type="button"
            onClick={() => void toggleGyro()}
            className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[10.5px] font-semibold tracking-wider transition active:scale-95 ${
              gyroEnabled
                ? 'border-[#C7AD84] bg-[#8C7758] text-white'
                : 'border-white/20 bg-white/10 text-white hover:border-[#C7AD84]'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            <span>{gyroEnabled ? 'Gyro ON' : 'Gyro'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setGyroEnabled(false);
            setAutoSpin((v) => !v);
          }}
          className={`h-8 rounded-full border px-2.5 text-[10.5px] font-semibold tracking-wider transition active:scale-95 sm:px-3 sm:text-[11px] ${
            autoSpin
              ? 'border-[#C7AD84] bg-[#8C7758] text-white'
              : 'border-white/20 bg-white/10 text-white hover:border-[#C7AD84]'
          }`}
        >
          {autoSpin ? 'Spin: ON' : 'Spin: OFF'}
        </button>

        <button
          type="button"
          onClick={() => {
            setGyroEnabled(false);
            setFov(74);
            setResetNonce((n) => n + 1);
          }}
          aria-label="Reset view"
          className="inline-flex h-8 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 text-[10.5px] font-semibold tracking-wider text-white transition active:scale-95 hover:border-[#C7AD84] sm:px-3 sm:text-[11px]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Reset</span>
        </button>

        {typeof document !== 'undefined' && typeof document.documentElement?.requestFullscreen === 'function' && (
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 text-[10.5px] font-semibold tracking-wider text-white transition active:scale-95 hover:border-[#C7AD84] sm:px-3 sm:text-[11px]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Fullscreen</span>
          </button>
        )}

        <span className="hidden px-1.5 text-[10px] text-white/65 md:inline">
          Drag 360° • Scroll Zoom • F Fullscreen
        </span>
      </div>
    </div>
  );
};
