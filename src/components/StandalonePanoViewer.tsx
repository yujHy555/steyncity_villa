import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { Loader2 } from 'lucide-react';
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
 * Mirrors the exact visual layout & controls of the exported standalone HTML file.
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
  const [resetNonce, setResetNonce] = useState<number>(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (sharedPanoParam && /^https?:\/\//i.test(sharedPanoParam)) {
        setPanoUrl(sharedPanoParam);
        try {
          const depth = await generateHeuristic360DepthMap(sharedPanoParam, 512, 256);
          if (!cancelled) setDepthMapUrl(depth);
        } catch {
          // viewer renders cleanly even without depth map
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
      const captured = capture360EquirectFromScene(offRenderer, offScene, preset.worldPos, 1536, 768);
      rig.dispose();
      offRenderer.dispose();

      const depth = await generateHeuristic360DepthMap(captured, 512, 256);
      if (!cancelled) {
        setPanoUrl(captured);
        setDepthMapUrl(depth);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [sharedPanoParam, preset, lightingMode, zoneMaterials]);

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
    <div className="relative h-screen w-screen overflow-hidden bg-[#0a0e16] text-white select-none">
      {panoUrl ? (
        <Panorama360Viewer
          key={resetNonce}
          panoUrl={panoUrl}
          depthMapUrl={depthMapUrl}
          parallaxStrength={0.62}
          autoSpin={autoSpin}
          hotspots={[]}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-[#E5DEC9]">
          <Loader2 className="h-7 w-7 animate-spin text-[#C7AD84]" />
          <div className="text-xs font-semibold tracking-[0.18em] uppercase">{loadingMsg}</div>
        </div>
      )}

      {/* Top-Left Title Badge (exact match to exported HTML viewer) */}
      <div className="pointer-events-none fixed top-4 left-4 z-20 max-w-[min(420px,calc(100vw-32px))] rounded-xl border border-white/15 bg-[#0a0e16]/75 px-3.5 py-2.5 backdrop-blur-md">
        <div className="text-[13px] font-bold tracking-[0.12em] uppercase text-[#F5EAD6]">{title}</div>
        <div className="mt-0.5 text-[11px] text-white/75">{subtitle}</div>
      </div>

      {/* Bottom-Center Controls Pill (exact match to exported HTML viewer) */}
      <div className="fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/20 bg-[#0a0e16]/80 px-3 py-1.5 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setAutoSpin((v) => !v)}
          className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold tracking-wider transition ${
            autoSpin
              ? 'border-[#C7AD84] bg-[#8C7758] text-white'
              : 'border-white/20 bg-white/10 text-white hover:border-[#C7AD84]'
          }`}
        >
          {autoSpin ? 'Auto-Spin: ON' : 'Auto-Spin: OFF'}
        </button>
        <button
          type="button"
          onClick={() => setResetNonce((n) => n + 1)}
          className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-white transition hover:border-[#C7AD84] hover:bg-[#8C7758]/40"
        >
          Reset View
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-white transition hover:border-[#C7AD84] hover:bg-[#8C7758]/40"
        >
          Fullscreen
        </button>
        <span className="hidden px-1.5 text-[10px] text-white/65 sm:inline">
          Drag 360° • Scroll Zoom • F Fullscreen
        </span>
      </div>
    </div>
  );
};
