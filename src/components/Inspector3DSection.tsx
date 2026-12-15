import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ArrowLeftRight,
  Box,
  Camera,
  Compass,
  DoorOpen,
  Eye,
  EyeOff,
  Film,
  Grid3x3,
  GripVertical,
  Layers,
  Maximize2,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Ruler,
  Scissors,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildCourtyardVillaScene,
  WEB_VILLA_BIM_ELEMENTS,
  type CourtyardVillaRig,
  type OuterEnvironmentPreset,
  type SceneLoadProgress,
  type SectionSliceAxis,
  type TerrainDisplayMode,
  type ZoneMaterialsState,
} from '../three/CourtyardVillaScene';
import type { ArchPlanShowcaseManifest, Captured3DCameraShot, MaterialSwatch, MaterialZoneId } from '../types/showcase';
import { ResizablePanel } from './ResizablePanel';
import { ambientAudio } from '../services/ambientAudioEngine';
import { furnitureLayoutStore } from '../services/furnitureLayoutStore';

interface Props {
  manifest: ArchPlanShowcaseManifest;
  zoneMaterials: ZoneMaterialsState;
  isActive?: boolean;
  onUpdateZoneMaterial: (zone: MaterialZoneId, swatch: MaterialSwatch) => void;
  savedShots?: Captured3DCameraShot[];
  onSaveCameraShot?: (shot: Captured3DCameraShot) => void;
  onRemoveSavedShot?: (id: string) => void;
  onSendCameraShotToAiStudio?: (shot: Captured3DCameraShot, autoRender?: boolean) => void;
}

interface VideoKeyframePose {
  beautyDataUrl: string;
  normalDataUrl: string;
  position: [number, number, number];
  target: [number, number, number];
  focalLengthMm: number;
  cameraHeightM: number;
}

const ZONE_LABELS: Record<MaterialZoneId, string> = {
  terrace: 'Pool Terrace',
  'stone-piers': 'Feature Stone Walls',
  'timber-soffit': 'Timber Soffits & Screens',
  'facade-plaster': 'Concrete & Plaster Facade',
  'metal-frames': 'Window Frames & Mullions',
};

export const Inspector3DSection: React.FC<Props> = ({
  manifest,
  zoneMaterials,
  isActive = true,
  onUpdateZoneMaterial,
  savedShots = [],
  onSaveCameraShot,
  onRemoveSavedShot,
  onSendCameraShotToAiStudio,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rigRef = useRef<CourtyardVillaRig | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

  const [dollhouseOn, setDollhouseOn] = useState(false);
  const [showGround, setShowGround] = useState(true);
  const [showFirst, setShowFirst] = useState(true);
  const [showRoof, setShowRoof] = useState(true);
  const [sectionAxis, setSectionAxis] = useState<SectionSliceAxis>('off');
  const [sectionPos, setSectionPos] = useState(0);
  const [sectionFlip, setSectionFlip] = useState(false);
  const [showBimPins, setShowBimPins] = useState(true);
  const [selectedBimId, setSelectedBimId] = useState<string | null>(null);
  const [projectedPins, setProjectedPins] = useState<{ id: string; x: number; y: number; visible: boolean }[]>([]);
  const [cameraMode, setCameraMode] = useState(false);
  const [focalLengthMm, setFocalLengthMm] = useState(28);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '4:3' | '1:1' | '9:16'>('16:9');
  const [showRuleOfThirds, setShowRuleOfThirds] = useState(true);
  const [cameraHeightM, setCameraHeightM] = useState(4.2);
  const [videoStart, setVideoStart] = useState<VideoKeyframePose | null>(null);
  const [videoEnd, setVideoEnd] = useState<VideoKeyframePose | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState<number>(5);
  const [videoPreviewPlaying, setVideoPreviewPlaying] = useState(false);
  const [videoPreviewProgress, setVideoPreviewProgress] = useState(0);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [lighting, setLighting] = useState<'daylight' | 'overcast' | 'dusk'>('daylight');
  const [loadProgress, setLoadProgress] = useState<SceneLoadProgress>({ loaded: 0, total: 1, percent: 8, label: 'Loading 3D Assets...', done: false });
  const [sunAzimuthDeg, setSunAzimuthDeg] = useState(140);
  const [sunElevationDeg, setSunElevationDeg] = useState(42);
  const [hdriExposure, setHdriExposure] = useState(0.52);
  const [hdriRotateOn, setHdriRotateOn] = useState(true);
  const [terrainMode, setTerrainMode] = useState<TerrainDisplayMode>('grid-textured');
  const [outerEnv, setOuterEnv] = useState<OuterEnvironmentPreset>('estate-parkland');
  const [fogEnabled, setFogEnabled] = useState(false);
  const [fogStrength, setFogStrength] = useState(0.0085);
  const [showAdjacentPlots, setShowAdjacentPlots] = useState(true);
  const [targetZoneOverride, setTargetZoneOverride] = useState<'auto' | MaterialZoneId>('auto');
  const [fpsDisplay, setFpsDisplay] = useState(60);
  const [moodboardCategory, setMoodboardCategory] = useState<'STONE' | 'TIMBER' | 'METALS' | 'FINISHES'>('STONE');
  const [selectedSwatch, setSelectedSwatch] = useState<MaterialSwatch | null>(null);
  const [draggedSwatch, setDraggedSwatch] = useState<MaterialSwatch | null>(null);
  const [hoverZone, setHoverZone] = useState<MaterialZoneId | null>(null);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<THREE.Vector3[]>([]);
  const [measuredDist, setMeasuredDist] = useState<number | null>(null);
  const [activeJumpRoom, setActiveJumpRoom] = useState<string>('Central Courtyard');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [doorsOpen, setDoorsOpen] = useState(false);
  const [hoverDoorLabel, setHoverDoorLabel] = useState<string | null>(null);
  const [gizmoAngles, setGizmoAngles] = useState({ yaw: 0.65, pitch: -0.45 });

  const measureModeRef = useRef(measureMode);
  measureModeRef.current = measureMode;
  const showBimPinsRef = useRef(showBimPins);
  showBimPinsRef.current = showBimPins;
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const didMountMaterialsRef = useRef(false);

  const selectedBim = WEB_VILLA_BIM_ELEMENTS.find((b) => b.id === selectedBimId) ?? null;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.15,
      1500,
    );
    camera.position.set(17, 13.5, 22);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.35));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Next-Gen GPU Optimization: bake shadow map on-demand only when sun/doors/storeys change!
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.78;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.rotateSpeed = 0.95;
    controls.zoomSpeed = 1.25;
    controls.panSpeed = 1.0;
    controls.screenSpacePanning = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.015;
    controls.minDistance = 4.5;
    controls.maxDistance = 54;
    controls.target.set(0, 2.0, 1.5);
    controls.update();
    controlsRef.current = controls;

    setLoadProgress({ loaded: 0, total: 1, percent: 8, label: 'Loading HDRI & PBR Materials...', done: false });
    const rig = buildCourtyardVillaScene(scene, zoneMaterials, renderer, (p) => {
      setLoadProgress(p);
      if (p.done) {
        try {
          renderer.compile(scene, camera);
        } catch {
          // ignore compile warnings
        }
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
      }
    });
    rig.setFurnitureLayout(furnitureLayoutStore.getItems());
    const unsubFurniture = furnitureLayoutStore.subscribe((items) => {
      rig.setFurnitureLayout(items);
      renderer.shadowMap.needsUpdate = true;
    });
    rigRef.current = rig;

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(handleResize);
    observer.observe(container);

    const raycaster = new THREE.Raycaster();
    const hoverNdc = new THREE.Vector2();
    let pointerDownXY: [number, number] | null = null;
    let lastHoverTs = 0;
    let lastHoverDoor: string | null = null;
    const handlePointerDown = (e: PointerEvent) => {
      pointerDownXY = [e.clientX, e.clientY];
    };
    const handlePointerMove = (e: PointerEvent) => {
      if (measureModeRef.current || e.buttons !== 0) return;
      const now = performance.now();
      if (now - lastHoverTs < 70) return;
      lastHoverTs = now;
      const rect = renderer.domElement.getBoundingClientRect();
      hoverNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(hoverNdc, camera);
      const hits = raycaster.intersectObjects(rig.doorHitTargets, false);
      const hitLabel = (hits[0]?.object?.userData?.doorLabel as string | undefined) ?? null;
      if (hitLabel !== lastHoverDoor) {
        lastHoverDoor = hitLabel;
        setHoverDoorLabel(hitLabel);
        renderer.domElement.style.cursor = hitLabel ? 'pointer' : 'grab';
      }
    };
    const handlePointerClick = (e: MouseEvent) => {
      const moved = pointerDownXY ? Math.hypot(e.clientX - pointerDownXY[0], e.clientY - pointerDownXY[1]) : 0;
      if (moved > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      if (measureModeRef.current) {
        const hits = raycaster.intersectObjects(rig.root.children, true);
        if (hits[0]) {
          const p = hits[0].point.clone();
          setMeasurePoints((prev) => {
            const next = prev.length >= 2 ? [p] : [...prev, p];
            if (next.length === 2) {
              setMeasuredDist(Number(next[0].distanceTo(next[1]).toFixed(2)));
            } else {
              setMeasuredDist(null);
            }
            return next;
          });
        }
        return;
      }

      const doorHits = raycaster.intersectObjects(rig.doorHitTargets, false);
      const doorId = doorHits[0]?.object?.userData?.doorId as string | undefined;
      if (doorId) {
        const toggled = rig.toggleDoorById(doorId);
        if (toggled) {
          setToastMsg(`${toggled.label}: ${toggled.isOpen ? 'OPEN' : 'CLOSED'} (click again to toggle)`);
          window.setTimeout(() => setToastMsg(null), 2600);
        }
        return;
      }

      const bimHits = raycaster.intersectObjects(rig.bimHitTargets, false);
      const bimId = bimHits[0]?.object?.userData?.bimId as string | undefined;
      setSelectedBimId(bimId ?? null);
      rig.highlightBimElement(bimId ?? null);
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('click', handlePointerClick);

    let rafId = 0;
    let prevTime = performance.now();
    let frameCount = 0;
    let fpsFrames = 0;
    let fpsWindowStart = performance.now();
    let lastCamSig = '';
    const tmpVec = new THREE.Vector3();
    const tmpOffset = new THREE.Vector3();
    let isViewportVisible = true;
    const visObs = new IntersectionObserver(
      (entries) => {
        isViewportVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 },
    );
    visObs.observe(container);

    const getTerrainGroundY = (wx: number, wz: number): number => {
      if (Math.abs(wx) < 11.4 && wz > -10.8 && wz < 11.5) return 0.14;
      if (wz <= -10.2 && wz >= -20.2) return 0.04;
      if (wx <= -12.1 && wx >= -22.5 && wz <= -10.2) return 0.04;
      const dxLot = Math.max(0, Math.abs(wx) - 12.2);
      const dzLot = Math.max(0, wz < -20.4 ? -20.4 - wz : wz > 12.2 ? wz - 12.2 : 0);
      const dxWestRoad = wz < -18.0 ? Math.max(0, Math.min(Math.abs(wx + 12.4), Math.abs(wx + 22.2))) : 99;
      const blend = Math.min(1, Math.min(Math.hypot(dxLot, dzLot), dxWestRoad) / 18);
      const hillY = (Math.sin(wx * 0.055) * Math.cos(wz * 0.05) * 1.45 + Math.sin(wx * 0.095 + wz * 0.075) * 0.55 + 0.35) * blend * blend;
      return -0.05 + hillY;
    };

    let currentPr = Math.min(window.devicePixelRatio, 1.35);
    const maxPr = Math.min(window.devicePixelRatio, 1.35);
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (document.hidden || !isViewportVisible || !isActiveRef.current) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;
      controls.update();
      const minCamY = getTerrainGroundY(camera.position.x, camera.position.z) + 0.85;
      if (camera.position.y < minCamY) camera.position.y = minCamY;
      if (controls.target.y < 0.15) controls.target.y = 0.15;
      rig.tick(dt, camera);

      fpsFrames++;
      if (now - fpsWindowStart >= 500) {
        const measured = Math.min(240, Math.max(1, Math.round((fpsFrames * 1000) / (now - fpsWindowStart))));
        setFpsDisplay(measured);
        if (measured < 52 && currentPr > 0.82) {
          currentPr = Math.max(0.8, Number((currentPr - 0.12).toFixed(2)));
          renderer.setPixelRatio(currentPr);
        } else if (measured >= 78 && currentPr < maxPr) {
          currentPr = Math.min(maxPr, Number((currentPr + 0.08).toFixed(2)));
          renderer.setPixelRatio(currentPr);
        }
        fpsFrames = 0;
        fpsWindowStart = now;
      }

      frameCount++;
      if (frameCount % 6 === 0) {
        const sig = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}:${controls.target.x.toFixed(2)},${controls.target.y.toFixed(2)},${controls.target.z.toFixed(2)}:${camera.fov}`;
        if (sig !== lastCamSig) {
          lastCamSig = sig;
          tmpOffset.copy(camera.position).sub(controls.target);
          const dist = Math.max(1, tmpOffset.length());
          setGizmoAngles({
            yaw: Math.atan2(tmpOffset.x, tmpOffset.z),
            pitch: Math.asin(Math.max(-0.98, Math.min(0.98, -tmpOffset.y / dist))),
          });
          if (showBimPinsRef.current && container) {
            const cw = container.clientWidth;
            const ch = container.clientHeight;
            setProjectedPins(
              WEB_VILLA_BIM_ELEMENTS.map((el) => {
                tmpVec.set(el.anchor[0], el.anchor[1], el.anchor[2]);
                tmpVec.project(camera);
                const px = (tmpVec.x * 0.5 + 0.5) * cw;
                const py = (-tmpVec.y * 0.5 + 0.5) * ch;
                const visible = tmpVec.z < 1 && tmpVec.z > -1 && px > 215 && px < cw - 295 && py > 24 && py < ch - 48;
                return { id: el.id, x: px, y: py, visible };
              }),
            );
          }
        }
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      unsubFurniture();
      observer.disconnect();
      visObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handlePointerClick);
      controls.dispose();
      rig.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    rigRef.current?.setStoreyVisibility({
      ground: showGround,
      first: showFirst,
      roof: showRoof,
      dollhouse: dollhouseOn,
    });
    if (rendererRef.current) rendererRef.current.shadowMap.needsUpdate = true;
  }, [showGround, showFirst, showRoof, dollhouseOn]);

  useEffect(() => {
    rigRef.current?.setSectionSlice({ axis: sectionAxis, position: sectionPos, flip: sectionFlip });
    if (rendererRef.current) rendererRef.current.shadowMap.needsUpdate = true;
  }, [sectionAxis, sectionPos, sectionFlip]);

  useEffect(() => {
    rigRef.current?.setLighting(lighting);
    ambientAudio.setTimeOfDay(lighting === 'dusk' ? 'dusk' : 'daylight');
    if (rendererRef.current) rendererRef.current.shadowMap.needsUpdate = true;
  }, [lighting]);

  useEffect(() => {
    rigRef.current?.setHdriRotation(hdriRotateOn, 0.014);
  }, [hdriRotateOn]);

  useEffect(() => {
    rigRef.current?.setSunRotation(sunAzimuthDeg, sunElevationDeg, hdriExposure);
    if (rendererRef.current) rendererRef.current.shadowMap.needsUpdate = true;
  }, [sunAzimuthDeg, sunElevationDeg, hdriExposure]);

  useEffect(() => {
    rigRef.current?.setTerrainDisplayMode(terrainMode);
  }, [terrainMode]);

  useEffect(() => {
    rigRef.current?.setOuterEnvironment(outerEnv);
    if (rendererRef.current) rendererRef.current.shadowMap.needsUpdate = true;
  }, [outerEnv]);

  useEffect(() => {
    if (!didMountMaterialsRef.current) {
      didMountMaterialsRef.current = true;
      return;
    }
    const rig = rigRef.current;
    if (!rig) return;
    (Object.keys(zoneMaterials) as MaterialZoneId[]).forEach((z) => {
      rig.applyMaterialSwatch(z, zoneMaterials[z]);
    });
  }, [zoneMaterials]);

  useEffect(() => {
    rigRef.current?.highlightZone(hoverZone);
  }, [hoverZone]);

  useEffect(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    const clamped = Math.max(16, Math.min(85, focalLengthMm));
    cam.fov = Math.round((2 * Math.atan(24 / (2 * clamped)) * 180) / Math.PI);
    cam.updateProjectionMatrix();
  }, [focalLengthMm]);

  const captureCropped3DPasses = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const cam = cameraRef.current;
    if (!renderer || !scene || !cam) return null;

    // 1. Render crisp beauty pass
    renderer.render(scene, cam);
    const srcCanvas = renderer.domElement;
    const sw = srcCanvas.width;
    const sh = srcCanvas.height;

    const targetRatio =
      aspectRatio === '16:9' ? 16 / 9 : aspectRatio === '4:3' ? 4 / 3 : aspectRatio === '1:1' ? 1 : 9 / 16;
    const srcRatio = sw / sh;
    let cw = sw;
    let ch = sh;
    if (srcRatio > targetRatio) {
      cw = Math.round(sh * targetRatio);
    } else {
      ch = Math.round(sw / targetRatio);
    }
    const sx = Math.round((sw - cw) / 2);
    const sy = Math.round((sh - ch) / 2);

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = Math.min(1600, cw);
    cropCanvas.height = Math.round(cropCanvas.width / targetRatio);
    const cctx = cropCanvas.getContext('2d')!;
    cctx.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, cropCanvas.width, cropCanvas.height);
    const beautyDataUrl = cropCanvas.toDataURL('image/jpeg', 0.93);

    // 2. Render exact 3D Geometry Normal pass for AI structure conditioning
    const prevBg = scene.background;
    const normalMat = new THREE.MeshNormalMaterial();
    scene.overrideMaterial = normalMat;
    scene.background = new THREE.Color('#141418');
    renderer.render(scene, cam);
    cctx.clearRect(0, 0, cropCanvas.width, cropCanvas.height);
    cctx.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, cropCanvas.width, cropCanvas.height);
    const normalDataUrl = cropCanvas.toDataURL('image/png');
    scene.overrideMaterial = null;
    scene.background = prevBg;
    normalMat.dispose();
    renderer.render(scene, cam);

    return { beautyDataUrl, normalDataUrl };
  };

  const applyInterpolatedVideoPose = (rawT: number, startPose: VideoKeyframePose, endPose: VideoKeyframePose) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const t = Math.max(0, Math.min(1, rawT));
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    cam.position.set(
      startPose.position[0] + (endPose.position[0] - startPose.position[0]) * eased,
      startPose.position[1] + (endPose.position[1] - startPose.position[1]) * eased,
      startPose.position[2] + (endPose.position[2] - startPose.position[2]) * eased,
    );
    ctrl.target.set(
      startPose.target[0] + (endPose.target[0] - startPose.target[0]) * eased,
      startPose.target[1] + (endPose.target[1] - startPose.target[1]) * eased,
      startPose.target[2] + (endPose.target[2] - startPose.target[2]) * eased,
    );
    const interpMm = startPose.focalLengthMm + (endPose.focalLengthMm - startPose.focalLengthMm) * eased;
    cam.fov = (2 * Math.atan(24 / (2 * Math.max(12, interpMm))) * 180) / Math.PI;
    cam.updateProjectionMatrix();
    ctrl.update();
  };

  // Smooth 60fps real-time 3D camera path playback between Start & End keyframes
  useEffect(() => {
    if (!videoPreviewPlaying || !videoStart || !videoEnd) return;
    const durMs = Math.max(1000, videoDurationSec * 1000);
    const startFrac = videoPreviewProgress >= 0.995 ? 0 : videoPreviewProgress;
    const startedAt = performance.now() - startFrac * durMs;
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startedAt) / durMs);
      setVideoPreviewProgress(t);
      applyInterpolatedVideoPose(t, videoStart, videoEnd);
      if (t >= 1) {
        setVideoPreviewPlaying(false);
        setFocalLengthMm(videoEnd.focalLengthMm);
        setCameraHeightM(videoEnd.cameraHeightM);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [videoPreviewPlaying, videoStart, videoEnd, videoDurationSec]);

  const captureVideoKeyframe = (role: 'start' | 'end') => {
    const passes = captureCropped3DPasses();
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!passes || !cam || !ctrl) return;
    setVideoPreviewPlaying(false);
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 160);
    const pose: VideoKeyframePose = {
      beautyDataUrl: passes.beautyDataUrl,
      normalDataUrl: passes.normalDataUrl,
      position: [cam.position.x, cam.position.y, cam.position.z],
      target: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
      focalLengthMm,
      cameraHeightM: Number(cam.position.y.toFixed(1)),
    };
    if (role === 'start') {
      setVideoStart(pose);
      setVideoPreviewProgress(0);
      setToastMsg(
        videoEnd
          ? 'Updated Video START angle! Click Preview Move on the timeline to inspect or Send to AI Video.'
          : 'Locked Video START angle! Now move camera to your END angle and click Set End.',
      );
    } else {
      setVideoEnd(pose);
      setVideoPreviewProgress(1);
      setToastMsg(
        videoStart
          ? 'Locked Video END angle! Click Preview Move to watch the camera path before sending to AI Video.'
          : 'Locked Video END angle! Now frame your START angle and click Set Start.',
      );
    }
    window.setTimeout(() => setToastMsg(null), 3200);
  };

  const jumpToVideoKeyframe = (pose: VideoKeyframePose, role: 'start' | 'end') => {
    setVideoPreviewPlaying(false);
    flyTo(pose.position, pose.target, role === 'start' ? 'Video Start Angle' : 'Video End Angle');
    setFocalLengthMm(pose.focalLengthMm);
    setCameraHeightM(pose.cameraHeightM);
    setVideoPreviewProgress(role === 'start' ? 0 : 1);
  };

  const describeCameraMove = (startPose: VideoKeyframePose, endPose: VideoKeyframePose, durSec: number): string => {
    const startDist = Math.hypot(
      startPose.position[0] - startPose.target[0],
      startPose.position[2] - startPose.target[2],
    );
    const endDist = Math.hypot(
      endPose.position[0] - endPose.target[0],
      endPose.position[2] - endPose.target[2],
    );
    const startAng = Math.atan2(startPose.position[0] - startPose.target[0], startPose.position[2] - startPose.target[2]);
    const endAng = Math.atan2(endPose.position[0] - endPose.target[0], endPose.position[2] - endPose.target[2]);
    let dAng = ((endAng - startAng) * 180) / Math.PI;
    while (dAng > 180) dAng -= 360;
    while (dAng < -180) dAng += 360;
    const dy = endPose.position[1] - startPose.position[1];
    const dDist = endDist - startDist;
    const moves: string[] = [];
    if (Math.abs(dDist) > 0.6) moves.push(dDist < 0 ? `push in ${Math.abs(dDist).toFixed(1)}m closer` : `pull back ${dDist.toFixed(1)}m wider`);
    if (Math.abs(dAng) > 4) moves.push(`smoothly orbit ${dAng > 0 ? 'right' : 'left'} ${Math.abs(Math.round(dAng))}°`);
    if (Math.abs(dy) > 0.4) moves.push(dy > 0 ? `crane up +${dy.toFixed(1)}m` : `descend ${Math.abs(dy).toFixed(1)}m`);
    if (Math.abs(endPose.focalLengthMm - startPose.focalLengthMm) >= 4) {
      moves.push(`zoom ${startPose.focalLengthMm}mm to ${endPose.focalLengthMm}mm`);
    }
    return moves.length > 0
      ? `${durSec}s smooth cinema gimbal camera move: ${moves.join(', ')}, transitioning precisely from exact start frame to exact end frame`
      : `${durSec}s steady smooth cinema gimbal glide from exact start frame to exact end frame`;
  };

  const capture3DVideoPreviewFrames = (
    startPose: VideoKeyframePose,
    endPose: VideoKeyframePose,
    frameCount = 30,
  ): string[] => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!renderer || !scene || !cam || !ctrl) return [startPose.beautyDataUrl, endPose.beautyDataUrl];

    const savedPos = cam.position.clone();
    const savedTarget = ctrl.target.clone();
    const savedFov = cam.fov;

    const srcCanvas = renderer.domElement;
    const srcW = srcCanvas.width;
    const srcH = srcCanvas.height;
    const targetRatio =
      aspectRatio === '16:9' ? 16 / 9 : aspectRatio === '4:3' ? 4 / 3 : aspectRatio === '1:1' ? 1 : 9 / 16;
    let cw = srcW;
    let ch = srcH;
    let sx = 0;
    let sy = 0;
    if (srcW / srcH > targetRatio) {
      cw = Math.round(srcH * targetRatio);
      sx = Math.round((srcW - cw) / 2);
    } else {
      ch = Math.round(srcW / targetRatio);
      sy = Math.round((srcH - ch) / 2);
    }

    const outW = Math.min(960, cw);
    const outH = Math.max(180, Math.round(outW / targetRatio));
    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = outW;
    cropCanvas.height = outH;
    const cctx = cropCanvas.getContext('2d')!;

    const frames: string[] = [];
    for (let i = 0; i < frameCount; i++) {
      const t = frameCount > 1 ? i / (frameCount - 1) : 0;
      applyInterpolatedVideoPose(t, startPose, endPose);
      renderer.render(scene, cam);
      cctx.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, outW, outH);
      frames.push(cropCanvas.toDataURL('image/jpeg', 0.84));
    }

    cam.position.copy(savedPos);
    ctrl.target.copy(savedTarget);
    cam.fov = savedFov;
    cam.updateProjectionMatrix();
    ctrl.update();
    renderer.render(scene, cam);
    return frames;
  };

  const buildCurrentCameraShot = (mode: 'still' | 'video'): Captured3DCameraShot | null => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return null;
    const matSummary = `Terrace: ${zoneMaterials.terrace.name}; Stone: ${zoneMaterials['stone-piers'].name}; Timber: ${zoneMaterials['timber-soffit'].name}; Facade: ${zoneMaterials['facade-plaster'].name}`;

    if (mode === 'video' && videoStart) {
      const endPose = videoEnd ?? (() => {
        const curPasses = captureCropped3DPasses();
        if (!curPasses) return null;
        return {
          beautyDataUrl: curPasses.beautyDataUrl,
          normalDataUrl: curPasses.normalDataUrl,
          position: [cam.position.x, cam.position.y, cam.position.z] as [number, number, number],
          target: [ctrl.target.x, ctrl.target.y, ctrl.target.z] as [number, number, number],
          focalLengthMm,
          cameraHeightM: Number(cam.position.y.toFixed(1)),
        };
      })();
      const previewFrames = endPose ? capture3DVideoPreviewFrames(videoStart, endPose, 30) : [videoStart.beautyDataUrl];
      const motionSummary = endPose ? describeCameraMove(videoStart, endPose, videoDurationSec) : undefined;
      setShutterFlash(true);
      window.setTimeout(() => setShutterFlash(false), 180);
      return {
        id: `shot-${Date.now()}`,
        mode: 'video',
        beautyDataUrl: videoStart.beautyDataUrl,
        normalDataUrl: videoStart.normalDataUrl,
        ...(endPose
          ? {
              endBeautyDataUrl: endPose.beautyDataUrl,
              endCameraPosition: endPose.position,
              endCameraTarget: endPose.target,
            }
          : {}),
        videoDurationSec,
        videoPreviewFrames: previewFrames,
        videoMotionSummary: motionSummary,
        focalLengthMm: videoStart.focalLengthMm,
        aspectRatio,
        cameraHeightM: videoStart.cameraHeightM,
        cameraPosition: videoStart.position,
        cameraTarget: videoStart.target,
        lighting,
        materialSummary: matSummary,
        label: `3D Cinema Video (${videoDurationSec}s · ${videoStart.focalLengthMm}mm)`,
      };
    }

    const passes = captureCropped3DPasses();
    if (!passes) return null;
    // Crisp camera shutter flash
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);
    return {
      id: `shot-${Date.now()}`,
      mode,
      beautyDataUrl: passes.beautyDataUrl,
      normalDataUrl: passes.normalDataUrl,
      ...(mode === 'video' && videoEnd
        ? {
            endBeautyDataUrl: videoEnd.beautyDataUrl,
            endCameraPosition: videoEnd.position,
            endCameraTarget: videoEnd.target,
          }
        : {}),
      ...(mode === 'video' ? { videoDurationSec } : {}),
      focalLengthMm,
      aspectRatio,
      cameraHeightM: Number(cam.position.y.toFixed(1)),
      cameraPosition: [cam.position.x, cam.position.y, cam.position.z],
      cameraTarget: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
      lighting,
      materialSummary: matSummary,
      label:
        mode === 'video'
          ? `3D Cinema Video (${videoDurationSec}s · ${focalLengthMm}mm)`
          : `Shot ${savedShots.length + 1} (${focalLengthMm}mm · ${aspectRatio})`,
    };
  };

  const handleSaveShotOnly = () => {
    const shot = buildCurrentCameraShot('still');
    if (!shot) return;
    onSaveCameraShot?.(shot);
    setToastMsg(`Saved "${shot.label}" to Camera Roll! Frame another angle or Send to AI Studio.`);
    window.setTimeout(() => setToastMsg(null), 2800);
  };

  const handleSendToAiRenderStudio = (mode: 'still' | 'video', autoRender = false) => {
    setVideoPreviewPlaying(false);
    const shot = buildCurrentCameraShot(mode);
    if (!shot || !onSendCameraShotToAiStudio) return;
    onSendCameraShotToAiStudio(shot, autoRender);
  };

  const flyTo = (pos: [number, number, number], target: [number, number, number], label?: string) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    cam.position.set(...pos);
    ctrl.target.set(...target);
    ctrl.update();
    if (label) setActiveJumpRoom(label);
  };

  const applySwatchToZone = (swatch: MaterialSwatch, zone: MaterialZoneId) => {
    onUpdateZoneMaterial(zone, swatch);
    setToastMsg(`Applied ${swatch.name} to ${ZONE_LABELS[zone]}`);
    window.setTimeout(() => setToastMsg(null), 2600);
  };

  useEffect(() => {
    rigRef.current?.setFogSettings({ enabled: fogEnabled, strength: fogStrength });
  }, [fogEnabled, fogStrength]);

  useEffect(() => {
    rigRef.current?.setAdjacentPlotSettings({ visible: showAdjacentPlots });
  }, [showAdjacentPlots]);

  const pickZoneFromClientPoint = (clientX: number, clientY: number): MaterialZoneId | null => {
    if (!mountRef.current || !cameraRef.current || !rigRef.current) return null;
    const rect = mountRef.current.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, cameraRef.current);
    return rigRef.current.pickZoneAt(ray);
  };

  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!draggedSwatch) return;
    e.preventDefault();
    const hitZone = pickZoneFromClientPoint(e.clientX, e.clientY);
    setHoverZone(hitZone);
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!draggedSwatch) return;
    // Always raycast fresh at the EXACT drop pixel so the exact targeted surface is swapped 100% accurately!
    const exactZone = pickZoneFromClientPoint(e.clientX, e.clientY) ?? (targetZoneOverride !== 'auto' ? targetZoneOverride : null);
    if (exactZone) {
      applySwatchToZone(draggedSwatch, exactZone);
    } else {
      setToastMsg('Drop directly onto a building surface (Stone, Timber, Plaster, Terrace, or Metal Frame)');
      window.setTimeout(() => setToastMsg(null), 2600);
    }
    setDraggedSwatch(null);
    setHoverZone(null);
  };

  const filteredSwatches = manifest.materials.filter((m) => m.category === moodboardCategory);

  return (
    <section
      className={`relative flex h-full w-full flex-shrink-0 flex-col justify-between overflow-hidden p-5 lg:p-8 transition-colors duration-500 ${
        lighting === 'dusk' ? 'bg-[#1F2430] text-white' : 'bg-[#F6F3EC] text-[#1C1B18]'
      }`}
    >
      {/* Top Row matching media_1797223701955_cee7e174.jpg */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-[0.14em] sm:text-xl">04 / INSPECT IN 3D</h2>
          <p className={`text-xs ${lighting === 'dusk' ? 'text-white/70' : 'text-[#6F6A5F]'}`}>
            Interactive 3D Cutaway & Architectural Material Explorer &nbsp;|&nbsp; {manifest.property.title} • {manifest.property.totalAreaSqm} m²
          </p>
        </div>

        {/* Top Floating Toolbar Pill */}
        <div className="hidden xl:flex items-center gap-3 rounded-full border border-[#DED7C8] bg-white/95 px-4 py-1.5 text-[11px] font-medium tracking-wider text-[#1C1B18] shadow-xs">
          <span>ROTATE</span>
          <span>•</span>
          <span>ZOOM</span>
          <span>•</span>
          <button
            onClick={() => {
              setMeasureMode((v) => !v);
              setMeasurePoints([]);
              setMeasuredDist(null);
            }}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
              measureMode ? 'bg-[#8C7758] text-white' : 'hover:bg-[#EDE8DC]'
            }`}
          >
            <Ruler className="h-3 w-3" />
            <span>MEASURE</span>
          </button>
          <span>•</span>
          <button
            onClick={() => handleSendToAiRenderStudio('still', false)}
            data-testid="web-quick-snap-to-ai-btn"
            title="Snap current 3D view straight to AI Render Studio ready for photoreal rendering"
            className="inline-flex items-center gap-1 rounded bg-[#8C7758] px-2.5 py-0.5 font-semibold text-white transition hover:bg-[#6E5C42]"
          >
            <Sparkles className="h-3 w-3" />
            <span>SNAP → AI RENDER</span>
          </button>
          <span>•</span>
          <button
            onClick={() => {
              const next = !cameraMode;
              setCameraMode(next);
              if (next && cameraRef.current) {
                setCameraHeightM(Number(cameraRef.current.position.y.toFixed(1)));
              }
            }}
            data-testid="web-camera-mode-btn"
            className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 font-semibold transition ${
              cameraMode ? 'bg-[#0284C7] text-white' : 'bg-[#EDE6D8] text-[#1C1B18] hover:bg-[#8C7758] hover:text-white'
            }`}
          >
            <Camera className="h-3 w-3" />
            <span>{cameraMode ? 'CAMERA MODE: ON' : 'CAMERA MODE'}</span>
          </button>
          <span>•</span>
          <button
            onClick={() => {
              const next = !dollhouseOn;
              setDollhouseOn(next);
              if (next) {
                flyTo([15.5, 16.5, 18.5], [0, 1.8, 0.2], 'Dollhouse Cutaway');
              }
            }}
            data-testid="web-dollhouse-btn"
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
              dollhouseOn ? 'bg-[#8C7758] text-white' : 'hover:bg-[#EDE8DC]'
            }`}
          >
            <Layers className="h-3 w-3" />
            <span>DOLLHOUSE: {dollhouseOn ? 'ON' : 'OFF'}</span>
          </button>
          <span>•</span>
          <button
            onClick={() => setShowBimPins((v) => !v)}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
              showBimPins ? 'bg-[#8C7758]/15 text-[#1C1B18]' : 'hover:bg-[#EDE8DC]'
            }`}
          >
            {showBimPins ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>BIM ICONS</span>
          </button>
          <span>•</span>
          <button
            onClick={() => {
              const next = !doorsOpen;
              setDoorsOpen(next);
              rigRef.current?.setAllDoors(next);
              setToastMsg(next ? 'Opened all sliders, pivot door & cedar garage doors' : 'Closed all architectural doors');
              window.setTimeout(() => setToastMsg(null), 2400);
            }}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition ${
              doorsOpen ? 'bg-[#8C7758] text-white' : 'hover:bg-[#EDE8DC]'
            }`}
          >
            <DoorOpen className="h-3 w-3" />
            <span>{doorsOpen ? 'CLOSE DOORS' : 'OPEN DOORS'}</span>
          </button>
        </div>

        {/* DAYTIME | OVERCAST | EVENING Toggle */}
        <div className="flex items-center gap-1 rounded-md border border-[#DED7C8] bg-white p-0.5 text-[#1C1B18] shadow-xs">
          <button
            onClick={() => setLighting('daylight')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11px] font-medium tracking-wider transition ${
              lighting === 'daylight' ? 'bg-[#8C7758] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            <span>DAYTIME</span>
          </button>
          <button
            onClick={() => setLighting('overcast')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11px] font-medium tracking-wider transition ${
              lighting === 'overcast' ? 'bg-[#5E6D7E] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
            }`}
          >
            <span>OVERCAST</span>
          </button>
          <button
            onClick={() => setLighting('dusk')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11px] font-medium tracking-wider transition ${
              lighting === 'dusk' ? 'bg-[#1F2430] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            <span>EVENING</span>
          </button>
        </div>
      </div>

      {/* Center Interactive 3D Viewport + Floating Left Panel + Right Material Moodboard */}
      <div className="relative my-3 min-h-0 flex-1 overflow-hidden rounded-xl border border-[#DED7C8]/70 shadow-inner">
        {/* Three.js Canvas Drop Target */}
        <div
          ref={mountRef}
          onDragOver={handleCanvasDragOver}
          onDrop={handleCanvasDrop}
          className="h-full w-full cursor-grab active:cursor-grabbing"
        />

        {/* Media Preloader Overlay — ensures HDRI, PBR maps, solar, rocks & foliage are 100% GPU-ready */}
        {!loadProgress.done && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#181715]/92 text-white backdrop-blur-sm transition-opacity duration-300">
            <div className="w-72 rounded-xl border border-white/15 bg-black/55 p-5 text-center shadow-2xl">
              <div className="text-[10px] font-semibold tracking-[0.22em] text-[#D2B990]">
                PREPARING 3D ARCHITECTURAL SCENE
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8C7758] to-[#E5CFA6] transition-all duration-200"
                  style={{ width: `${Math.max(8, loadProgress.percent)}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between font-mono-tech text-[10px] text-white/75">
                <span className="truncate pr-2">{loadProgress.label}</span>
                <span>{loadProgress.percent}%</span>
              </div>
            </div>
          </div>
        )}

        {/* Drag-and-Drop Overlay Prompt matching media_1797223701955_cee7e174.jpg */}
        {draggedSwatch && (
          <div className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-lg border border-[#8C7758] bg-white/95 px-4 py-2 text-center shadow-lg">
            <div className="text-xs font-semibold text-[#1C1B18]">
              Drop to apply {draggedSwatch.name}
            </div>
            <div className="text-[11px] text-[#8C7758]">
              Release to apply to {ZONE_LABELS[hoverZone ?? draggedSwatch.defaultZoneId]}
            </div>
          </div>
        )}

        {/* Measurement / Door Toast Pill */}
        {(toastMsg || measuredDist !== null || measureMode || hoverDoorLabel) && (
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-full border border-[#8C7758] bg-white/95 px-4 py-1.5 text-xs font-medium text-[#1C1B18] shadow-md">
            {toastMsg
              ? toastMsg
              : hoverDoorLabel
                ? `Click to Open / Close: ${hoverDoorLabel}`
                : measuredDist !== null
                  ? `Measured Distance: ${measuredDist} m`
                  : `Measure Active — Click point ${measurePoints.length + 1} of 2 on 3D model`}
          </div>
        )}

        {/* Top-Right Blender Axis Nav Gizmo (left of Moodboard panel) */}
        <div
          className="absolute top-4 right-80 z-10 hidden h-20 w-20 flex-col items-center justify-center rounded-full border border-[#DED7C8]/80 bg-white/85 shadow-sm backdrop-blur-sm md:flex"
          title="Click X / Y / Z Axis to snap view"
        >
          <svg width="72" height="72" viewBox="-36 -36 72 72">
            {[
              { label: 'X', vx: Math.cos(gizmoAngles.yaw), vy: Math.sin(gizmoAngles.yaw) * Math.sin(gizmoAngles.pitch), color: '#ef4444', pos: [20, 4, 0] as [number, number, number] },
              { label: 'Z', vx: 0, vy: -Math.cos(gizmoAngles.pitch), color: '#3b82f6', pos: [0, 26, 0.1] as [number, number, number] },
              { label: 'Y', vx: -Math.sin(gizmoAngles.yaw), vy: Math.cos(gizmoAngles.yaw) * Math.sin(gizmoAngles.pitch), color: '#22c55e', pos: [0, 4, 22] as [number, number, number] },
            ].map((ax) => {
              const px = ax.vx * 22;
              const py = ax.vy * 22;
              return (
                <g key={ax.label} style={{ cursor: 'pointer' }} onClick={() => flyTo(ax.pos, [0, 2.2, 0], `${ax.label} Axis View`)}>
                  <line x1={0} y1={0} x2={px} y2={py} stroke={ax.color} strokeWidth={2} />
                  <circle cx={px} cy={py} r={8} fill={ax.color} />
                  <text x={px} y={py + 3} textAnchor="middle" fill="#fff" fontSize={8.5} fontWeight={700}>{ax.label}</text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Projected 3D BIM Element Icon Pins (hidden cleanly in Camera Mode for unobstructed framing) */}
        {showBimPins &&
          !cameraMode &&
          projectedPins.map((pin) => {
            if (!pin.visible) return null;
            const el = WEB_VILLA_BIM_ELEMENTS.find((b) => b.id === pin.id);
            if (!el) return null;
            const isSel = selectedBimId === el.id;
            return (
              <button
                key={el.id}
                type="button"
                onClick={() => {
                  const next = isSel ? null : el.id;
                  setSelectedBimId(next);
                  rigRef.current?.highlightBimElement(next);
                }}
                title={`${el.ifcClass}: ${el.label} (${el.dimensions})`}
                className={`absolute z-10 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold shadow-md backdrop-blur-xs transition ${
                  isSel
                    ? 'border-[#0EA5E9] bg-[#0EA5E9] text-white scale-110'
                    : 'border-white/70 bg-[#1C1B18]/80 text-white hover:bg-[#8C7758]'
                }`}
                style={{ left: pin.x, top: pin.y }}
              >
                <Box className="h-2.5 w-2.5" />
                {isSel && <span>{el.ifcClass.replace(/^Ifc/, '')}</span>}
              </button>
            );
          })}

        {/* Selected BIM Element Specification Card */}
        {selectedBim && (
          <div className="absolute top-14 left-1/2 z-20 -translate-x-1/2 rounded-lg border border-[#0EA5E9] bg-white/96 px-3.5 py-2 text-[#1C1B18] shadow-lg backdrop-blur-sm">
            <div className="flex items-center gap-2 text-[10px] font-bold text-[#0284C7]">
              <span>{selectedBim.ifcClass}</span>
              <span>•</span>
              <span>LEVEL {selectedBim.level}</span>
              <span>•</span>
              <span>{selectedBim.dimensions}</span>
            </div>
            <div className="text-xs font-semibold">{selectedBim.label}</div>
            <div className="text-[10px] text-[#6F6A5F]">{selectedBim.bimType}</div>
          </div>
        )}

        {/* Left Floating Card: LEVEL, DOLLHOUSE, CROSS-SECTION SLIDER & JUMP INTO (horizontally resizable) */}
        <ResizablePanel
          storageKey="inspector-left"
          defaultWidth={232}
          minWidth={200}
          maxWidth={460}
          handleSide="right"
          className="absolute top-4 left-4 bottom-14 z-10 overflow-y-auto rounded-lg border border-[#DED7C8] bg-white/95 p-3.5 text-[#1C1B18] shadow-md backdrop-blur-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">DOLLHOUSE &amp; STOREYS</span>
            <button
              type="button"
              onClick={() => {
                const next = !dollhouseOn;
                setDollhouseOn(next);
                if (next) flyTo([15.5, 16.5, 18.5], [0, 1.8, 0.2], 'Dollhouse Cutaway');
              }}
              className={`rounded border px-2 py-0.5 text-[9.5px] font-bold transition ${
                dollhouseOn
                  ? 'border-[#8C7758] bg-[#8C7758] text-white'
                  : 'border-[#DED7C8] bg-[#FAF8F3] text-[#5A554B] hover:border-[#8C7758]'
              }`}
            >
              {dollhouseOn ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="mt-2 space-y-1">
            {[
              { id: 'ground', label: 'GROUND FLOOR (L1)', on: showGround, toggle: () => setShowGround((v) => !v) },
              { id: 'first', label: 'FIRST FLOOR (L2)', on: showFirst, toggle: () => setShowFirst((v) => !v) },
              { id: 'roof', label: 'ROOF & PARAPET (L3)', on: showRoof && !dollhouseOn, toggle: () => { if (dollhouseOn) setDollhouseOn(false); setShowRoof((v) => !v); } },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                data-testid={`web-storey-${st.id}`}
                onClick={st.toggle}
                className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-[10.5px] font-medium tracking-wider transition ${
                  st.on
                    ? 'bg-[#EDE6D8] text-[#1C1B18] ring-1 ring-[#8C7758]/40'
                    : 'bg-[#FAF8F3] text-[#9A9386] line-through hover:bg-[#F6F3EC]'
                }`}
              >
                <span>{st.label}</span>
                {st.on ? <Eye className="h-3.5 w-3.5 text-[#8C7758]" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            ))}
          </div>

          {/* Interactive Cross-Section Slider */}
          <div className="mt-3 border-t border-[#EDE8DC] pt-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold tracking-[0.14em] text-[#6F6A5F]">
                <Scissors className="h-3 w-3 text-[#8C7758]" />
                CROSS-SECTION
              </span>
              {sectionAxis !== 'off' && (
                <button
                  type="button"
                  onClick={() => setSectionFlip((f) => !f)}
                  className="rounded border border-[#8C7758] px-1.5 py-0.5 text-[9px] font-semibold text-[#8C7758] hover:bg-[#8C7758] hover:text-white"
                >
                  FLIP
                </button>
              )}
            </div>
            <div className="mt-1.5 grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'off', label: 'OFF' },
                  { id: 'x', label: 'X' },
                  { id: 'z', label: 'Z' },
                  { id: 'y', label: 'Y' },
                ] as { id: SectionSliceAxis; label: string }[]
              ).map((ax) => (
                <button
                  key={ax.id}
                  type="button"
                  data-testid={`web-section-${ax.id}`}
                  onClick={() => {
                    setSectionAxis(ax.id);
                    setSectionPos(ax.id === 'y' ? 3.2 : 0);
                  }}
                  className={`rounded border py-1 text-[10px] font-semibold transition ${
                    sectionAxis === ax.id
                      ? 'border-[#8C7758] bg-[#8C7758] text-white'
                      : 'border-[#DED7C8] bg-[#FAF8F3] text-[#5A554B] hover:border-[#8C7758]'
                  }`}
                >
                  {ax.label}
                </button>
              ))}
            </div>
            {sectionAxis !== 'off' && (
              <div className="mt-2">
                <div className="flex justify-between font-mono-tech text-[10px] text-[#5A554B]">
                  <span>SLICE ({sectionAxis.toUpperCase()})</span>
                  <strong className="text-[#8C7758]">{sectionPos.toFixed(1)} m</strong>
                </div>
                <input
                  type="range"
                  data-testid="web-section-slider"
                  min={sectionAxis === 'y' ? -0.3 : -11.5}
                  max={sectionAxis === 'y' ? 7.6 : 11.5}
                  step={0.1}
                  value={sectionPos}
                  onChange={(e) => setSectionPos(Number(e.target.value))}
                  className="mt-1 w-full accent-[#8C7758]"
                />
              </div>
            )}
          </div>

          {/* Sun & HDRI Rotation + Elevation + Exposure Controls */}
          <div className="mt-3 border-t border-[#EDE8DC] pt-3">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">SUN &amp; HDRI LIGHTING</div>
              <button
                type="button"
                onClick={() => setHdriRotateOn((v) => !v)}
                className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold transition ${
                  hdriRotateOn ? 'border-[#8C7758] bg-[#8C7758] text-white' : 'border-[#DED7C8] bg-[#FAF8F3] text-[#5A554B]'
                }`}
                title="Slow atmospheric rotation of the HDRI sky dome"
              >
                SKY DRIFT: {hdriRotateOn ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="mt-2 space-y-2 text-[10px] text-[#5A554B]">
              <label className="block">
                <div className="flex justify-between font-mono-tech">
                  <span>ROTATION</span>
                  <strong className="text-[#8C7758]">{sunAzimuthDeg}°</strong>
                </div>
                <input
                  type="range"
                  data-testid="web-sun-rotation-slider"
                  min={0}
                  max={360}
                  value={sunAzimuthDeg}
                  onChange={(e) => setSunAzimuthDeg(Number(e.target.value))}
                  className="mt-0.5 w-full accent-[#8C7758]"
                />
              </label>
              <label className="block">
                <div className="flex justify-between font-mono-tech">
                  <span>SUN HEIGHT</span>
                  <strong className="text-[#8C7758]">{sunElevationDeg}°</strong>
                </div>
                <input
                  type="range"
                  min={10}
                  max={78}
                  value={sunElevationDeg}
                  onChange={(e) => setSunElevationDeg(Number(e.target.value))}
                  className="mt-0.5 w-full accent-[#8C7758]"
                />
              </label>
              <label className="block">
                <div className="flex justify-between font-mono-tech">
                  <span>EXPOSURE</span>
                  <strong className="text-[#8C7758]">{hdriExposure.toFixed(2)}</strong>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1.15}
                  step={0.03}
                  value={hdriExposure}
                  onChange={(e) => setHdriExposure(Number(e.target.value))}
                  className="mt-0.5 w-full accent-[#8C7758]"
                />
              </label>
            </div>
          </div>

          {/* 1m x 1m Contoured Terrain, Plots & Atmospheric Haze Controls */}
          <div className="mt-3 border-t border-[#EDE8DC] pt-3">
            <div className="text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">TERRAIN &amp; ROADS 1M GRID</div>
            <div className="mt-1.5 grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'grid-textured', label: 'Grid+Mat' },
                  { id: 'grid-only', label: 'Grid Only' },
                  { id: 'texture-only', label: 'Mat Only' },
                ] as const
              ).map((tm) => (
                <button
                  key={tm.id}
                  type="button"
                  data-testid={`web-terrain-${tm.id}`}
                  onClick={() => setTerrainMode(tm.id)}
                  className={`rounded border px-1 py-1 text-[9.5px] font-semibold transition ${
                    terrainMode === tm.id
                      ? 'border-[#8C7758] bg-[#8C7758] text-white'
                      : 'border-[#DED7C8] bg-[#FAF8F3] text-[#5A554B] hover:border-[#8C7758]'
                  }`}
                >
                  {tm.label}
                </button>
              ))}
            </div>
            {/* Adjacent Demarcated Plots & Environmental Haze / Fog */}
            <div className="mt-2 grid grid-cols-2 gap-1">
              <button
                type="button"
                data-testid="web-plots-toggle"
                onClick={() => setShowAdjacentPlots((v) => !v)}
                className={`rounded border px-1.5 py-1 text-[9.5px] font-semibold transition ${
                  showAdjacentPlots
                    ? 'border-[#8C7758] bg-[#8C7758] text-white'
                    : 'border-[#DED7C8] bg-[#FAF8F3] text-[#5A554B] hover:border-[#8C7758]'
                }`}
              >
                PLOTS: {showAdjacentPlots ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                data-testid="web-fog-toggle"
                onClick={() => setFogEnabled((v) => !v)}
                className={`rounded border px-1.5 py-1 text-[9.5px] font-semibold transition ${
                  fogEnabled
                    ? 'border-[#8C7758] bg-[#8C7758] text-white'
                    : 'border-[#DED7C8] bg-[#FAF8F3] text-[#5A554B] hover:border-[#8C7758]'
                }`}
              >
                HAZE: {fogEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            {fogEnabled && (
              <label className="mt-1.5 block text-[10px] text-[#5A554B]">
                <div className="flex justify-between font-mono-tech">
                  <span>HAZE STRENGTH</span>
                  <strong className="text-[#8C7758]">{Math.round((fogStrength / 0.028) * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.001}
                  max={0.028}
                  step={0.0005}
                  value={fogStrength}
                  onChange={(e) => setFogStrength(Number(e.target.value))}
                  className="mt-0.5 w-full accent-[#8C7758]"
                />
              </label>
            )}
          </div>

          {/* Outer Land Environment Presets (AAA Billboard Trees & Ortho Shrubs + Smart Camera Anti-Clip!) */}
          <div className="mt-3 border-t border-[#EDE8DC] pt-3">
            <div className="text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">OUTER LAND ENVIRONMENT</div>
            <div className="mt-1.5 grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'estate-parkland', label: 'Estate Parkland' },
                  { id: 'mediterranean-grove', label: 'Med Grove' },
                  { id: 'golf-fairway', label: 'Golf Fairway' },
                  { id: 'clean-studio', label: 'Clean Lot' },
                ] as const
              ).map((envOpt) => (
                <button
                  key={envOpt.id}
                  type="button"
                  data-testid={`web-outer-env-${envOpt.id}`}
                  onClick={() => setOuterEnv(envOpt.id)}
                  className={`rounded border px-1.5 py-1 text-[9.5px] font-semibold transition ${
                    outerEnv === envOpt.id
                      ? 'border-[#8C7758] bg-[#8C7758] text-white'
                      : 'border-[#DED7C8] bg-[#FAF8F3] text-[#5A554B] hover:border-[#8C7758]'
                  }`}
                >
                  {envOpt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 border-t border-[#EDE8DC] pt-3 text-[10px] font-semibold tracking-[0.18em] text-[#6F6A5F]">
            ORTHO &amp; ISO VIEWS
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1">
            {[
              { label: 'South Pool', pos: [0, 4.2, 23.5] as [number, number, number], tgt: [0, 2.8, 0.2] as [number, number, number] },
              { label: 'North Garage', pos: [0, 4.0, -23.5] as [number, number, number], tgt: [0, 2.8, -1.0] as [number, number, number] },
              { label: 'West Stone', pos: [-23, 4.0, 0.2] as [number, number, number], tgt: [0, 2.8, 0] as [number, number, number] },
              { label: 'East Cedar', pos: [23, 4.0, 0.2] as [number, number, number], tgt: [0, 2.8, 0] as [number, number, number] },
              { label: 'Top Plan', pos: [0, 28, 0.8] as [number, number, number], tgt: [0, 0, 0.2] as [number, number, number] },
              { label: 'Iso Courtyard', pos: [16.5, 13.5, 19.0] as [number, number, number], tgt: [0, 2.4, 0.5] as [number, number, number] },
            ].map((v) => (
              <button
                key={v.label}
                type="button"
                onClick={() => flyTo(v.pos, v.tgt, v.label)}
                className={`rounded border px-1.5 py-1 text-[10px] font-medium transition ${
                  activeJumpRoom === v.label
                    ? 'border-[#8C7758] bg-[#EDE6D8] text-[#1C1B18]'
                    : 'border-[#E5DFD2] bg-[#FAF8F3] text-[#4B473E] hover:border-[#8C7758]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div className="mt-3 border-t border-[#EDE8DC] pt-3 text-[10px] font-semibold tracking-[0.18em] text-[#6F6A5F]">
            JUMP INTO
          </div>
          <div className="mt-1.5 space-y-1">
            {[
              { name: 'Central Courtyard', room: manifest.rooms.find((r) => r.id === 'central-courtyard') },
              { name: 'Master Suite', room: manifest.rooms.find((r) => r.id === 'master-suite') },
              { name: 'Kitchen & Living', room: manifest.rooms.find((r) => r.id === 'living-dining') },
              { name: 'Pool Terrace', room: manifest.rooms.find((r) => r.id === 'pool-terrace') },
            ].map((item) => (
              <button
                key={item.name}
                onClick={() => {
                  if (item.room) flyTo(item.room.cameraPosition, item.room.cameraTarget, item.name);
                }}
                className={`block w-full rounded px-2 py-1 text-left text-xs transition ${
                  activeJumpRoom === item.name
                    ? 'font-semibold text-[#8C7758]'
                    : 'text-[#4B473E] hover:bg-[#F6F3EC]'
                }`}
              >
                {item.name}
              </button>
            ))}
          </div>
        </ResizablePanel>

        {/* Right Floating Sidebar: MATERIAL MOODBOARD (horizontally resizable & adaptive) */}
        <ResizablePanel
          storageKey="inspector-right"
          defaultWidth={288}
          minWidth={230}
          maxWidth={520}
          handleSide="left"
          className="absolute top-4 right-4 bottom-4 z-10 hidden flex-col rounded-xl border border-[#DED7C8] bg-white/95 p-4 text-[#1C1B18] shadow-lg backdrop-blur-md md:flex"
        >
          <div className="flex items-center justify-between">
            <span className="rounded border border-[#DED7C8] bg-[#FAF8F3] px-2 py-0.5 text-[9px] font-semibold tracking-widest text-[#6E5C42]">
              DRAG & DROP MODE: ON
            </span>
            <button
              onClick={() => flyTo([17, 13.5, 22], [0, 2, 1.5], 'Overview')}
              title="Reset 3D Camera"
              className="rounded border border-[#DED7C8] p-1 text-[#5A554B] hover:border-[#8C7758]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <h3 className="mt-2.5 text-sm font-semibold tracking-[0.14em] text-[#1C1B18]">MATERIAL MOODBOARD</h3>
          <p className="text-[11px] text-[#6F6A5F]">Drag onto exact 3D surface, or pick target below &amp; click</p>

          {/* Explicit Target Surface Zone Picker so click-to-apply NEVER hits the wrong section! */}
          <div className="mt-2 flex flex-wrap gap-1">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'stone-piers', label: 'Stone' },
                { id: 'timber-soffit', label: 'Timber' },
                { id: 'facade-plaster', label: 'Plaster' },
                { id: 'terrace', label: 'Terrace' },
                { id: 'metal-frames', label: 'Metal' },
              ] as const
            ).map((tz) => (
              <button
                key={tz.id}
                type="button"
                onClick={() => setTargetZoneOverride(tz.id)}
                className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold transition ${
                  targetZoneOverride === tz.id
                    ? 'border-[#8C7758] bg-[#8C7758] text-white'
                    : 'border-[#DED7C8] bg-[#FAF8F3] text-[#5A554B] hover:border-[#8C7758]'
                }`}
              >
                {tz.label}
              </button>
            ))}
          </div>

          {/* Category Tabs */}
          <div className="mt-3 grid grid-cols-4 border-b border-[#EDE8DC] text-[10px] font-semibold tracking-wider">
            {(['STONE', 'TIMBER', 'METALS', 'FINISHES'] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setMoodboardCategory(cat)}
                className={`border-b-2 pb-1.5 text-center transition ${
                  moodboardCategory === cat
                    ? 'border-[#8C7758] text-[#1C1B18]'
                    : 'border-transparent text-[#6F6A5F] hover:text-[#1C1B18]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* 2-Column Tactile Swatches */}
          <div className="mt-3 grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-0.5">
            {filteredSwatches.map((sw) => {
              const isSelected = selectedSwatch?.id === sw.id;
              return (
                <div
                  key={sw.id}
                  draggable
                  onDragStart={() => {
                    setDraggedSwatch(sw);
                    setSelectedSwatch(sw);
                  }}
                  onDragEnd={() => {
                    setDraggedSwatch(null);
                    setHoverZone(null);
                  }}
                  onClick={() => {
                    setSelectedSwatch(sw);
                    const targetZ = targetZoneOverride !== 'auto' ? targetZoneOverride : sw.defaultZoneId;
                    applySwatchToZone(sw, targetZ);
                  }}
                  className={`group cursor-grab rounded-lg border p-1.5 transition active:cursor-grabbing ${
                    isSelected
                      ? 'border-[#8C7758] bg-[#FAF6EE] ring-1 ring-[#8C7758]/40'
                      : 'border-[#E5DFD2] bg-white hover:border-[#8C7758]/60'
                  }`}
                >
                  <div
                    className="h-14 w-full rounded border border-black/10"
                    style={{
                      background: `linear-gradient(135deg, ${sw.hex} 0%, ${sw.secondaryHex} 100%)`,
                    }}
                  />
                  <div className="mt-1.5 flex items-center justify-between gap-1">
                    <span className="line-clamp-2 text-[10px] leading-tight font-medium text-[#1C1B18]">{sw.name}</span>
                    <GripVertical className="h-3 w-3 flex-shrink-0 text-[#9B9488] group-hover:text-[#8C7758]" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Material Zone Assignment Footer */}
          <div className="mt-3 border-t border-[#EDE8DC] pt-2.5 text-[10px]">
            <div className="font-semibold tracking-wider text-[#6F6A5F]">ACTIVE SURFACE FINISHES</div>
            <div className="mt-1 space-y-0.5 text-[#4B473E]">
              <div>Terrace: <strong className="text-[#1C1B18]">{zoneMaterials.terrace.name}</strong></div>
              <div>Soffits: <strong className="text-[#1C1B18]">{zoneMaterials['timber-soffit'].name}</strong></div>
              <div>Walls: <strong className="text-[#1C1B18]">{zoneMaterials['stone-piers'].name}</strong></div>
            </div>
          </div>
        </ResizablePanel>

        {/* Camera Shutter Flash */}
        {shutterFlash && (
          <div className="pointer-events-none absolute inset-0 z-40 bg-white opacity-75 transition-opacity duration-150" />
        )}

        {/* Camera Mode Architectural Viewfinder Frame + Rule-of-Thirds Overlay */}
        {cameraMode && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-10">
            <div
              className="relative max-h-[82%] max-w-[78%] border-2 border-white/90 shadow-[0_0_0_9999px_rgba(12,16,24,0.42)]"
              style={{
                aspectRatio: aspectRatio.replace(':', ' / '),
                height: aspectRatio === '9:16' || aspectRatio === '1:1' ? '78%' : undefined,
                width: aspectRatio === '16:9' || aspectRatio === '4:3' ? '68%' : undefined,
              }}
            >
              {showRuleOfThirds && (
                <>
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
                </>
              )}
              <div className="absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-white">
                REC FRAME • {focalLengthMm}mm • {aspectRatio} • H {cameraHeightM.toFixed(1)}m
              </div>
            </div>
          </div>
        )}

        {/* Camera Mode Bottom Controls Bar + Saved Camera Roll Filmstrip */}
        {cameraMode && (
          <div className="absolute bottom-3 left-1/2 z-30 flex max-w-[95%] -translate-x-1/2 flex-col items-center gap-2">
            {savedShots.length > 0 && (
              <div className="flex max-w-full items-center gap-1.5 overflow-x-auto rounded-xl border border-[#38BDF8]/45 bg-[#0F1624]/92 px-2.5 py-1.5 shadow-xl backdrop-blur-md">
                <span className="whitespace-nowrap pr-1 text-[9.5px] font-bold tracking-wider text-[#38BDF8]">
                  CAMERA ROLL ({savedShots.length})
                </span>
                {savedShots.map((shot) => (
                  <div
                    key={shot.id}
                    onClick={() => {
                      flyTo(shot.cameraPosition, shot.cameraTarget, shot.label);
                      setFocalLengthMm(shot.focalLengthMm);
                      setAspectRatio(shot.aspectRatio);
                      setCameraHeightM(shot.cameraHeightM);
                    }}
                    className="group relative flex-shrink-0 cursor-pointer overflow-hidden rounded border border-white/25 hover:border-[#38BDF8]"
                  >
                    <img src={shot.beautyDataUrl} alt={shot.label} className="h-10 w-16 object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-black/75 px-1 text-[8px] font-mono-tech text-white">
                      {shot.focalLengthMm}mm
                    </span>
                    {onRemoveSavedShot && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveSavedShot(shot.id);
                        }}
                        className="absolute top-0.5 right-0.5 rounded bg-black/70 p-0.5 text-red-400 opacity-0 transition group-hover:opacity-100"
                        title="Remove saved shot"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Compact Video Move Playback Timeline (Start → End Keyframes + Scrubbable Playhead + Duration) */}
            {(videoStart || videoEnd) && (
              <div
                data-testid="web-video-timeline"
                className="flex w-full max-w-3xl flex-wrap items-center gap-2.5 rounded-xl border border-[#38BDF8]/55 bg-[#0B1220]/94 px-3 py-2 text-[10px] text-white shadow-xl backdrop-blur-md"
              >
                {/* Start Angle Thumb */}
                <button
                  type="button"
                  onClick={() => (videoStart ? jumpToVideoKeyframe(videoStart, 'start') : captureVideoKeyframe('start'))}
                  title={videoStart ? 'Jump to START angle (move camera & click Set Start to tweak)' : 'Click to lock START angle'}
                  className={`group relative flex h-9 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded border text-[9px] font-bold transition ${
                    videoStart ? 'border-emerald-400/80 hover:ring-1 hover:ring-emerald-300' : 'border-dashed border-white/30 bg-white/5 text-white/60 hover:border-white/60'
                  }`}
                >
                  {videoStart ? (
                    <>
                      <img src={videoStart.beautyDataUrl} alt="Video Start" className="h-full w-full object-cover" />
                      <span className="absolute inset-x-0 bottom-0 bg-emerald-950/85 px-1 text-[8px] font-mono-tech text-emerald-300">
                        START
                      </span>
                    </>
                  ) : (
                    <span>+ START</span>
                  )}
                </button>

                {/* Play / Pause Live 3D Camera Move Preview */}
                <button
                  type="button"
                  data-testid="web-preview-camera-move-btn"
                  disabled={!videoStart || !videoEnd}
                  onClick={() => {
                    if (!videoStart || !videoEnd) return;
                    if (videoPreviewPlaying) {
                      setVideoPreviewPlaying(false);
                    } else {
                      if (videoPreviewProgress >= 0.995) setVideoPreviewProgress(0);
                      setVideoPreviewPlaying(true);
                    }
                  }}
                  title={videoStart && videoEnd ? 'Preview 3D camera move from Start → End' : 'Set both Start & End angles to preview camera move'}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition ${
                    videoStart && videoEnd
                      ? videoPreviewPlaying
                        ? 'bg-amber-500 text-black hover:bg-amber-400'
                        : 'bg-emerald-500 text-black hover:bg-emerald-400'
                      : 'cursor-not-allowed bg-white/10 text-white/40'
                  }`}
                >
                  {videoPreviewPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  <span>{videoPreviewPlaying ? 'Pause' : 'Preview'}</span>
                </button>

                {/* Scrubbable Playback Timeline Track */}
                <div className="flex min-w-[160px] flex-1 flex-col gap-1">
                  <div className="flex items-center justify-between font-mono-tech text-[9px] text-[#94A3B8]">
                    <span className="text-emerald-300">0.0s</span>
                    <span className="font-bold text-white">
                      {(videoPreviewProgress * videoDurationSec).toFixed(1)}s / {videoDurationSec.toFixed(1)}s
                    </span>
                    <span className="text-sky-300">{videoDurationSec.toFixed(1)}s</span>
                  </div>
                  <div className="relative flex items-center">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-[#38BDF8] to-sky-400"
                        style={{ width: `${Math.round(videoPreviewProgress * 100)}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1000}
                      value={Math.round(videoPreviewProgress * 1000)}
                      disabled={!videoStart || !videoEnd}
                      onChange={(e) => {
                        const t = Number(e.target.value) / 1000;
                        setVideoPreviewPlaying(false);
                        setVideoPreviewProgress(t);
                        if (videoStart && videoEnd) applyInterpolatedVideoPose(t, videoStart, videoEnd);
                      }}
                      aria-label="Scrub 3D camera move timeline"
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                {/* Duration Selector Pills */}
                <div className="flex items-center gap-0.5 rounded-lg border border-white/15 bg-white/5 p-0.5">
                  {[3, 5, 8, 10].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setVideoDurationSec(sec)}
                      className={`rounded px-1.5 py-0.5 font-mono-tech text-[9.5px] font-bold transition ${
                        videoDurationSec === sec ? 'bg-[#0284C7] text-white' : 'text-white/70 hover:bg-white/10'
                      }`}
                      title={`Set video duration to ${sec} seconds`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>

                {/* End Angle Thumb */}
                <button
                  type="button"
                  onClick={() => (videoEnd ? jumpToVideoKeyframe(videoEnd, 'end') : captureVideoKeyframe('end'))}
                  title={videoEnd ? 'Jump to END angle (move camera & click Set End to tweak)' : 'Click to lock END angle'}
                  className={`group relative flex h-9 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded border text-[9px] font-bold transition ${
                    videoEnd ? 'border-sky-400/80 hover:ring-1 hover:ring-sky-300' : 'border-dashed border-white/30 bg-white/5 text-white/60 hover:border-white/60'
                  }`}
                >
                  {videoEnd ? (
                    <>
                      <img src={videoEnd.beautyDataUrl} alt="Video End" className="h-full w-full object-cover" />
                      <span className="absolute inset-x-0 bottom-0 bg-sky-950/85 px-1 text-[8px] font-mono-tech text-sky-300">
                        END
                      </span>
                    </>
                  ) : (
                    <span>+ END</span>
                  )}
                </button>

                {/* Swap & Clear Keyframes */}
                {videoStart && videoEnd && (
                  <button
                    type="button"
                    onClick={() => {
                      setVideoPreviewPlaying(false);
                      const prevStart = videoStart;
                      setVideoStart(videoEnd);
                      setVideoEnd(prevStart);
                      setToastMsg('Swapped Video START & END angles.');
                      window.setTimeout(() => setToastMsg(null), 2000);
                    }}
                    className="rounded border border-white/15 bg-white/10 p-1 text-white/80 hover:bg-white/20"
                    title="Swap Start and End angles"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setVideoPreviewPlaying(false);
                    setVideoStart(null);
                    setVideoEnd(null);
                    setVideoPreviewProgress(0);
                  }}
                  className="rounded border border-white/15 bg-white/10 p-1 text-red-300 hover:bg-red-500/20"
                  title="Clear video keyframes"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            <div
              data-testid="web-camera-hud"
              className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#38BDF8]/70 bg-[#111722]/94 px-3.5 py-2.5 text-[10.5px] text-white shadow-2xl backdrop-blur-md"
            >
              <div className="flex items-center gap-1">
                <span className="text-[9.5px] font-bold text-[#94A3B8]">LENS:</span>
                {[18, 24, 35, 50, 85].map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => setFocalLengthMm(mm)}
                    className={`rounded px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold ${
                      focalLengthMm === mm ? 'bg-[#0284C7] text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    {mm}mm
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[9.5px] font-bold text-[#94A3B8]">FRAME:</span>
                {(['16:9', '4:3', '1:1', '9:16'] as const).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAspectRatio(ar)}
                    className={`rounded px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold ${
                      aspectRatio === ar ? 'bg-[#8C7758] text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                {[
                  { label: 'Eye', y: 1.7 },
                  { label: 'Hero', y: 3.8 },
                  { label: 'Drone', y: 12.5 },
                ].map((hp) => (
                  <button
                    key={hp.label}
                    type="button"
                    onClick={() => {
                      setCameraHeightM(hp.y);
                      if (cameraRef.current && controlsRef.current) {
                        cameraRef.current.position.y = hp.y;
                        controlsRef.current.update();
                      }
                    }}
                    className="rounded bg-white/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-white/85 hover:bg-white/20"
                  >
                    {hp.label}
                  </button>
                ))}
                <input
                  type="range"
                  min={1.4}
                  max={20}
                  step={0.2}
                  value={cameraHeightM}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    setCameraHeightM(y);
                    if (cameraRef.current && controlsRef.current) {
                      cameraRef.current.position.y = y;
                      controlsRef.current.update();
                    }
                  }}
                  className="w-16 accent-[#38BDF8]"
                  title={`Camera Height ${cameraHeightM.toFixed(1)}m`}
                />
              </div>

              <button
                type="button"
                onClick={() => setShowRuleOfThirds((v) => !v)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold ${
                  showRuleOfThirds ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60'
                }`}
                title="Toggle Rule-of-Thirds Grid"
              >
                <Grid3x3 className="h-3 w-3" /> Grid
              </button>

              <button
                type="button"
                data-testid="web-save-shot-btn"
                onClick={handleSaveShotOnly}
                className="inline-flex items-center gap-1 rounded-lg border border-[#38BDF8]/70 bg-[#0C2742] px-2.5 py-1.5 text-[10px] font-bold text-[#E0F2FE] hover:bg-[#103457]"
              >
                <Camera className="h-3 w-3" /> Snap Shot
              </button>

              <button
                type="button"
                data-testid="web-send-still-to-ai"
                onClick={() => handleSendToAiRenderStudio('still', false)}
                title="Send current framed shot to AI Render Studio (you choose style, lighting & resolution before generating)"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#8C7758] px-3 py-1.5 text-[10.5px] font-bold tracking-wider text-white shadow-md hover:bg-[#a68d68]"
              >
                <Sparkles className="h-3.5 w-3.5" /> SEND TO AI IMAGE →
              </button>

              <button
                type="button"
                data-testid="web-set-video-start-btn"
                onClick={() => captureVideoKeyframe('start')}
                title="Lock or update the Video START camera angle"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition ${
                  videoStart ? 'border-emerald-400 bg-emerald-950/70 text-emerald-200' : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {videoStart ? '✓ Start Set' : '+ Set Start'}
              </button>

              <button
                type="button"
                data-testid="web-set-video-end-btn"
                onClick={() => captureVideoKeyframe('end')}
                title="Lock or update the Video END camera angle"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition ${
                  videoEnd ? 'border-[#38BDF8] bg-[#0C2742] text-[#7DD3FC]' : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {videoEnd ? '✓ End Set' : '+ Set End'}
              </button>

              <button
                type="button"
                data-testid="web-send-video-to-ai"
                onClick={() => handleSendToAiRenderStudio('video', false)}
                title="Send Start & End camera path to AI Video Studio (you choose video settings before generating)"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] px-3 py-1.5 text-[10.5px] font-bold tracking-wider text-white shadow-md hover:bg-[#0369A1]"
              >
                <Film className="h-3.5 w-3.5" /> SEND TO AI VIDEO →
              </button>
            </div>
          </div>
        )}

        {/* Bottom-left Compass, Live FPS Badge & Hint + Bottom-right Zoom */}
        {!cameraMode && (
          <div className="pointer-events-none absolute bottom-3 left-4 flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-[11px] text-[#5A554B] shadow-sm backdrop-blur-sm">
            <Compass className="h-4 w-4 text-[#8C7758]" />
            <span>Drag to rotate • Scroll to zoom • Click Camera Mode to frame &amp; AI render • 16.2m × 16.0m Locked</span>
            <span
              data-testid="web-fps-badge"
              className={`rounded-full border px-2 py-0.5 font-mono-tech text-[10px] font-bold ${
                fpsDisplay >= 45
                  ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700'
                  : 'border-amber-500/40 bg-amber-50 text-amber-700'
              }`}
            >
              {fpsDisplay} FPS
            </span>
          </div>
        )}

        <div className="absolute bottom-3 right-80 z-10 hidden items-center gap-1 rounded border border-[#DED7C8] bg-white/95 p-1 text-[#1C1B18] md:flex">
          <button
            onClick={() => {
              const c = cameraRef.current;
              if (c) c.position.multiplyScalar(0.85);
            }}
            className="rounded p-1 hover:bg-[#EDE8DC]"
            title="Zoom In"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => {
              const c = cameraRef.current;
              if (c) c.position.multiplyScalar(1.15);
            }}
            className="rounded p-1 hover:bg-[#EDE8DC]"
            title="Zoom Out"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => flyTo([17, 13.5, 22], [0, 2, 1.5], 'Overview')}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] hover:bg-[#EDE8DC]"
          >
            <Maximize2 className="h-3 w-3" />
            <span>RESET</span>
          </button>
        </div>
      </div>
    </section>
  );
};
