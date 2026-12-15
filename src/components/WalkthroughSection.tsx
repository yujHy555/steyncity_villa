import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Camera, Eye, Gamepad2, Compass, Pause, Play, RotateCcw, RotateCw, ShieldCheck, Sparkles, Video, Volume2, VolumeX, Maximize2, MapPin } from 'lucide-react';
import {
  buildCourtyardVillaScene,
  type OuterEnvironmentPreset,
  type SceneLoadProgress,
  type ZoneMaterialsState,
} from '../three/CourtyardVillaScene';
import { generateShowcaseVideo } from '../services/showcaseAiService';
import { ambientAudio } from '../services/ambientAudioEngine';
import { furnitureLayoutStore } from '../services/furnitureLayoutStore';
import { SatelliteMinimap } from './SatelliteMinimap';
import type { ArchPlanShowcaseManifest, Captured3DCameraShot } from '../types/showcase';

interface Props {
  manifest: ArchPlanShowcaseManifest;
  zoneMaterials: ZoneMaterialsState;
  isActive?: boolean;
  geminiKey: string;
  falKey: string;
  onSendCameraShotToAiStudio?: (shot: Captured3DCameraShot, autoRender?: boolean) => void;
}

type WalkthroughMode = 'video' | 'panorama' | 'game';
type FootstepSurface = 'tile' | 'grass' | 'wood' | 'garage' | 'asphalt';

interface GameRoomPreset {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  floor: 1 | 2;
  openDoors?: boolean;
}

const GAME_ROOM_PRESETS: GameRoomPreset[] = [
  { id: 'poolside', label: 'Poolside', x: 0.4, y: 0.14, z: 10.6, yawRad: 0, floor: 1 },
  { id: 'courtyard', label: 'Courtyard Dining', x: 0.2, y: 0.14, z: 5.1, yawRad: 0, floor: 1 },
  { id: 'atrium', label: 'Central Atrium', x: 0.1, y: 0.14, z: 0.6, yawRad: 0, floor: 1, openDoors: true },
  { id: 'garage', label: 'Double Garage', x: -5.18, y: 0.14, z: -4.4, yawRad: Math.PI, floor: 1, openDoors: true },
  { id: 'west-lounge', label: 'West Lounge', x: -4.8, y: 0.14, z: 0.5, yawRad: Math.PI, floor: 1, openDoors: true },
  { id: 'east-living', label: 'East Living', x: 4.9, y: 0.14, z: 0.4, yawRad: Math.PI, floor: 1, openDoors: true },
  { id: 'master-l2', label: 'Master Suite (L2)', x: -4.8, y: 3.46, z: 1.1, yawRad: Math.PI, floor: 2 },
  { id: 'east-l2', label: 'East Suite (L2)', x: 4.8, y: 3.46, z: 1.1, yawRad: Math.PI, floor: 2 },
  { id: 'north-street', label: 'North Arrival', x: -1.6, y: 0.14, z: -10.2, yawRad: Math.PI, floor: 1 },
];

export const WalkthroughSection: React.FC<Props> = ({
  manifest,
  zoneMaterials,
  isActive = true,
  geminiKey,
  falKey,
  onSendCameraShotToAiStudio,
}) => {
  const [mode, setMode] = useState<WalkthroughMode>('video');
  // Sunlight / Daylight is the crisp default across Walkthrough & Game Mode!
  const [lighting, setLighting] = useState<'daylight' | 'overcast' | 'dusk'>('daylight');
  const [gameLoadProgress, setGameLoadProgress] = useState<SceneLoadProgress>({ loaded: 0, total: 1, percent: 8, label: 'Loading Game World...', done: false });

  // === Mode 1: Cinematic AI Video + 3D Object Detection Overlay ===
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(2.2);
  const [show3dDetections, setShow3dDetections] = useState(true);
  const [aiVideoUrl, setAiVideoUrl] = useState<string | null>(manifest.walkthrough.videoUrl);
  const [aiVideoStatus, setAiVideoStatus] = useState<string | null>(null);
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  const duration = manifest.walkthrough.durationSec;

  useEffect(() => {
    if (!isPlaying || aiVideoUrl) return;
    const id = window.setInterval(() => {
      setCurrentTime((t) => (t + 0.1 >= duration ? 0 : Number((t + 0.1).toFixed(1))));
    }, 100);
    return () => window.clearInterval(id);
  }, [isPlaying, aiVideoUrl, duration]);

  const activeTrack =
    manifest.walkthrough.detectionTracks.reduce((best, item) =>
      Math.abs(item.timeSec - currentTime) < Math.abs(best.timeSec - currentTime) ? item : best,
    manifest.walkthrough.detectionTracks[0]);

  const handleGenerateWalkthroughVideo = async () => {
    setGeneratingVideo(true);
    setAiVideoStatus('Extracting 3D keyframe trajectory & generating AI architectural drone flythrough...');
    try {
      const poster = lighting === 'dusk' ? manifest.walkthrough.posterDuskUrl : manifest.walkthrough.posterDayUrl;
      const res = await generateShowcaseVideo({
        prompt: `${manifest.property.title}, ${lighting} lighting, travertine pool terrace, dual cantilevered timber suites`,
        lighting,
        startImageUrl: poster,
        provider: falKey ? 'fal' : 'demo',
        geminiKey,
        falKey,
      });
      if (res.videoUrl) {
        setAiVideoUrl(res.videoUrl);
        setAiVideoStatus('Live Fal.ai 3D-tracked architectural video ready.');
        setIsPlaying(true);
      } else {
        setAiVideoStatus(res.note ?? '3D-tracked cinematic sweep playback started.');
        setIsPlaying(true);
      }
    } catch (e) {
      setAiVideoStatus(e instanceof Error ? e.message : 'Video generation notice');
    } finally {
      setGeneratingVideo(false);
    }
  };

  // === Mode 2: 360° Click-to-Zone Panorama Tour ===
  const [panoZoneId, setPanoZoneId] = useState<string>(manifest.panoramas[0]?.id ?? 'pano-poolside');
  const [yawDeg, setYawDeg] = useState(0);
  const [pitchDeg, setPitchDeg] = useState(0);
  const panoDragRef = useRef<{ x: number; y: number } | null>(null);
  const activePano = manifest.panoramas.find((p) => p.id === panoZoneId) ?? manifest.panoramas[0];

  // === Mode 3: 1st / 3rd Person Interactive Browser Game Explorer (Gamepad + LMB Look + Auto-Stairs + Room Jumps + Surface Footsteps + Minimap + FPS) ===
  const gameMountRef = useRef<HTMLDivElement | null>(null);
  const [perspective, setPerspective] = useState<'first' | 'third'>('first');
  const [playerCoords, setPlayerCoords] = useState({
    x: 0.4,
    y: 0.14,
    z: 10.6,
    yawDeg: 0,
    floor: 1 as 1 | 2,
    zone: 'Poolside Terrace',
    surface: 'grass' as FootstepSurface,
  });
  const [gameFps, setGameFps] = useState(60);
  const [gamepadName, setGamepadName] = useState<string | null>(null);
  const [showControlsHud, setShowControlsHud] = useState(true);
  const [doorsOpenGame, setDoorsOpenGame] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<string>('poolside');
  const [gameOuterEnv, setGameOuterEnv] = useState<OuterEnvironmentPreset>('mediterranean-grove');
  const [gameFogEnabled, setGameFogEnabled] = useState(false);
  const [gameFogStrength, setGameFogStrength] = useState(0.0085);
  const [gameShowPlots, setGameShowPlots] = useState(true);
  const [shutterFlash, setShutterFlash] = useState(false);
  const perspectiveRef = useRef(perspective);
  perspectiveRef.current = perspective;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const rigGameRef = useRef<ReturnType<typeof buildCourtyardVillaScene> | null>(null);
  const gameSceneRef = useRef<THREE.Scene | null>(null);
  const gameCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const gameRendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const pendingTeleportRef = useRef<GameRoomPreset | null>(null);

  const captureGameSnapshotToAi = (autoRender = false) => {
    const renderer = gameRendererRef.current;
    const scene = gameSceneRef.current;
    const cam = gameCameraRef.current;
    if (!renderer || !scene || !cam || !onSendCameraShotToAiStudio) return;
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);

    renderer.render(scene, cam);
    const beautyDataUrl = renderer.domElement.toDataURL('image/jpeg', 0.94);

    const prevBg = scene.background;
    const normalMat = new THREE.MeshNormalMaterial();
    scene.overrideMaterial = normalMat;
    scene.background = new THREE.Color('#141418');
    renderer.render(scene, cam);
    const normalDataUrl = renderer.domElement.toDataURL('image/png');
    scene.overrideMaterial = null;
    scene.background = prevBg;
    normalMat.dispose();
    renderer.render(scene, cam);

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const target = cam.position.clone().addScaledVector(forward, 10);
    const matSummary = `Terrace: ${zoneMaterials.terrace.name}; Stone: ${zoneMaterials['stone-piers'].name}; Timber: ${zoneMaterials['timber-soffit'].name}; Facade: ${zoneMaterials['facade-plaster'].name}`;
    onSendCameraShotToAiStudio(
      {
        id: `game-shot-${Date.now()}`,
        mode: 'still',
        beautyDataUrl,
        normalDataUrl,
        focalLengthMm: 24,
        aspectRatio: '16:9',
        cameraHeightM: Number(cam.position.y.toFixed(1)),
        cameraPosition: [cam.position.x, cam.position.y, cam.position.z],
        cameraTarget: [target.x, target.y, target.z],
        lighting,
        materialSummary: matSummary,
        label: `Game Snap (${playerCoords.zone})`,
      },
      autoRender,
    );
  };

  const jumpToGameRoom = (preset: GameRoomPreset) => {
    setActiveRoomId(preset.id);
    pendingTeleportRef.current = preset;
    if (preset.openDoors) {
      setDoorsOpenGame(true);
      rigGameRef.current?.setAllDoors(true);
    }
  };

  useEffect(() => {
    const onConnect = (e: GamepadEvent) => setGamepadName(e.gamepad.id.slice(0, 28));
    const onDisconnect = () => setGamepadName(null);
    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
    const existing = navigator.getGamepads?.()?.find((g) => g && g.connected);
    if (existing) setGamepadName(existing.id.slice(0, 28));
    return () => {
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, []);

  useEffect(() => {
    if (mode !== 'game' || manifest.walkthrough.gameUrl) return;
    const container = gameMountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      62,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.15,
      1500,
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.35));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.78;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    setGameLoadProgress({ loaded: 0, total: 1, percent: 8, label: 'Loading HDRI, PBR & Foliage...', done: false });
    const rig = buildCourtyardVillaScene(scene, zoneMaterials, renderer, (p) => {
      setGameLoadProgress(p);
      if (p.done) {
        try {
          renderer.compile(scene, camera);
        } catch {
          // ignore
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
    rigGameRef.current = rig;
    gameSceneRef.current = scene;
    gameCameraRef.current = camera;
    gameRendererRef.current = renderer;
    rig.setCutaway('roof');
    rig.setOuterEnvironment(gameOuterEnv);
    rig.setLighting(lighting);
    rig.setFogSettings({ enabled: gameFogEnabled, strength: gameFogStrength });
    rig.setAdjacentPlotSettings({ visible: gameShowPlots });
    ambientAudio.setTimeOfDay(lighting === 'dusk' ? 'dusk' : 'daylight');
    renderer.shadowMap.needsUpdate = true;

    const keys = new Set<string>();
    const playerPos = new THREE.Vector3(0.4, 0.14, 10.6);
    let playerYaw = 0;
    let playerPitch = 0.02;
    let currentFloor: 1 | 2 = 1;
    let lmbDragging = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let doorsState = false;
    const prevPadBtns: boolean[] = [];
    const clickRaycaster = new THREE.Raycaster();
    const clickNdc = new THREE.Vector2();

    // Zero-Dependency Procedural Web Audio Surface-Aware Footstep Synthesizer (tile / grass / wood / garage / asphalt!)
    let audioCtx: AudioContext | null = null;
    let noiseBuf: AudioBuffer | null = null;
    let stepTimer = 0.16;
    let stepFootIdx = 0;

    const ensureAudio = (): AudioContext | null => {
      if (!soundEnabledRef.current) return null;
      if (!audioCtx && typeof window !== 'undefined') {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          try {
            audioCtx = new Ctx();
            const lenSamples = Math.floor(audioCtx.sampleRate * 0.22);
            noiseBuf = audioCtx.createBuffer(1, lenSamples, audioCtx.sampleRate);
            const data = noiseBuf.getChannelData(0);
            for (let i = 0; i < lenSamples; i++) data[i] = Math.random() * 2 - 1;
          } catch {
            audioCtx = null;
          }
        }
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    };

    const detectFootstepSurface = (wx: number, wz: number, floor: 1 | 2, onStairs: boolean): FootstepSurface => {
      if (onStairs || floor === 2) return 'wood';
      // Double Garage interior concrete/epoxy bay
      if (wx >= -7.95 && wx <= -2.42 && wz >= -5.85 && wz <= -0.58) return 'garage';
      // North Street, West Avenue & Concrete Pavements
      if ((wz <= -10.55 && wz >= -19.65) || (wx <= -12.75 && wx >= -21.85 && wz <= -17.9)) return 'asphalt';
      // Interior house slab, travertine courtyard terrace, pool surround, driveway & stepping stones
      const inHouseSlab = Math.abs(wx) <= 8.2 && wz >= -5.9 && wz <= 3.75;
      const onTerraceOrPool = wx >= -3.1 && wx <= 7.8 && wz >= 1.7 && wz <= 9.15;
      const onDriveway = wx >= -8.3 && wx <= -2.0 && wz >= -10.8 && wz <= -5.8;
      const onEntryWalk = Math.abs(wx - 1.0) <= 1.25 && wz >= -10.8 && wz <= -4.8;
      if (inHouseSlab || onTerraceOrPool || onDriveway || onEntryWalk) return 'tile';
      return 'grass';
    };

    const playFootstep = (surface: FootstepSurface, isSprinting: boolean) => {
      const ctx = ensureAudio();
      if (!ctx || !noiseBuf) return;
      const t = ctx.currentTime;
      const pitchVar = (stepFootIdx % 2 === 0 ? 1.0 : 0.92) + (Math.random() - 0.5) * 0.08;
      stepFootIdx++;
      const vol = (isSprinting ? 1.22 : 0.92) * (perspectiveRef.current === 'third' ? 0.95 : 1.0);

      const triggerNoise = (freq: number, q: number, dur: number, gainPeak: number, filterType: BiquadFilterType, delay = 0) => {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const filt = ctx.createBiquadFilter();
        filt.type = filterType;
        filt.frequency.setValueAtTime(freq * pitchVar, t + delay);
        filt.Q.setValueAtTime(q, t + delay);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + delay);
        g.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak * vol), t + delay + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
        src.connect(filt).connect(g).connect(ctx.destination);
        src.start(t + delay);
        src.stop(t + delay + dur + 0.02);
      };

      const triggerThump = (startHz: number, endHz: number, dur: number, gainPeak: number, delay = 0) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(startHz * pitchVar, t + delay);
        osc.frequency.exponentialRampToValueAtTime(Math.max(35, endHz * pitchVar), t + delay + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + delay);
        g.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak * vol), t + delay + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
        osc.connect(g).connect(ctx.destination);
        osc.start(t + delay);
        osc.stop(t + delay + dur + 0.02);
      };

      if (surface === 'tile') {
        // Crisp travertine stone click + tight ceramic tap
        triggerNoise(2150, 2.4, 0.042, 0.16, 'bandpass');
        triggerThump(260, 95, 0.048, 0.11);
      } else if (surface === 'grass') {
        // Soft natural manicured lawn & soil brush rustle
        triggerNoise(640, 0.85, 0.115, 0.13, 'lowpass');
        triggerNoise(1850, 1.1, 0.085, 0.045, 'bandpass', 0.012);
      } else if (surface === 'wood') {
        // Warm resonant hollow floating oak stair / timber suite footfall
        triggerThump(175, 68, 0.095, 0.21);
        triggerNoise(820, 1.8, 0.052, 0.095, 'bandpass');
      } else if (surface === 'garage') {
        // Hard sealed concrete garage heel tap + subtle indoor garage slapback echo!
        triggerNoise(1380, 1.9, 0.05, 0.17, 'bandpass');
        triggerThump(210, 82, 0.055, 0.12);
        triggerNoise(1180, 1.6, 0.065, 0.058, 'bandpass', 0.062);
      } else {
        // Gritty asphalt street / broom-finish concrete sidewalk scuff
        triggerNoise(1280, 1.25, 0.072, 0.15, 'bandpass');
        triggerThump(150, 62, 0.052, 0.085);
      }
    };

    const getGroundSurfaceY = (wx: number, wz: number): number => {
      if (Math.abs(wx) < 11.4 && wz > -10.8 && wz < 11.5) return 0.14;
      if (wz <= -10.2 && wz >= -20.2) return 0.03;
      if (wx <= -12.1 && wx >= -22.5 && wz <= -10.2) return 0.03;
      const dxLot = Math.max(0, Math.abs(wx) - 12.2);
      const dzLot = Math.max(0, wz < -22.4 ? -22.4 - wz : wz > 12.2 ? wz - 12.2 : 0);
      const dxWestRoad = wz < -18.0 ? Math.max(0, Math.min(Math.abs(wx + 10.4), Math.abs(wx + 24.4))) : 99;
      const blend = Math.min(1, Math.min(Math.hypot(dxLot, dzLot), dxWestRoad) / 18);
      const hillY = (Math.sin(wx * 0.055) * Math.cos(wz * 0.05) * 1.45 + Math.sin(wx * 0.095 + wz * 0.075) * 0.55 + 0.35) * blend * blend;
      return -0.025 + hillY;
    };

    const toggleDoors = () => {
      doorsState = !doorsState;
      setDoorsOpenGame(doorsState);
      rig.setAllDoors(doorsState);
      renderer.shadowMap.needsUpdate = true;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keys.add(k);
      if (k === 'v') setPerspective((p) => (p === 'first' ? 'third' : 'first'));
      if (k === 'e') toggleDoors();
      if (k === 'h') setShowControlsHud((v) => !v);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      lmbDragging = true;
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!lmbDragging) return;
      lmbDragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      renderer.domElement.style.cursor = 'grab';
      // Click-to-toggle any door directly in Game Mode (when not dragging to look!)
      if (Math.hypot(e.clientX - downX, e.clientY - downY) <= 5) {
        const rect = renderer.domElement.getBoundingClientRect();
        clickNdc.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1,
        );
        clickRaycaster.setFromCamera(clickNdc, camera);
        const hits = clickRaycaster.intersectObjects(rig.doorHitTargets, false);
        const doorId = hits[0]?.object?.userData?.doorId as string | undefined;
        if (doorId) {
          rig.toggleDoorById(doorId);
          renderer.shadowMap.needsUpdate = true;
        }
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (document.pointerLockElement === renderer.domElement) {
        playerYaw -= e.movementX * 0.0024;
        playerPitch = Math.max(-0.82, Math.min(0.75, playerPitch - e.movementY * 0.0022));
        return;
      }
      if (!lmbDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      playerYaw -= dx * 0.0048;
      playerPitch = Math.max(-0.82, Math.min(0.75, playerPitch - dy * 0.0038));
    };

    renderer.domElement.style.cursor = 'grab';
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const resizeObs = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    });
    resizeObs.observe(container);

    let rafId = 0;
    let prevTime = performance.now();
    let tickCount = 0;
    let fpsFrames = 0;
    let fpsStart = performance.now();
    let currentPr = Math.min(window.devicePixelRatio, 1.35);
    let pendingPr = currentPr;
    const maxPr = Math.min(window.devicePixelRatio, 1.35);

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      if (document.hidden || !isActiveRef.current) return;
      if (pendingPr !== currentPr) {
        currentPr = pendingPr;
        renderer.setPixelRatio(currentPr);
      }
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      // Apply pending one-click Room / Location teleport cleanly inside the live loop
      if (pendingTeleportRef.current) {
        const tp = pendingTeleportRef.current;
        pendingTeleportRef.current = null;
        playerPos.set(tp.x, tp.y, tp.z);
        playerYaw = tp.yawRad;
        playerPitch = 0.02;
        currentFloor = tp.floor;
        if (tp.openDoors && !doorsState) {
          doorsState = true;
          setDoorsOpenGame(true);
          rig.setAllDoors(true);
          renderer.shadowMap.needsUpdate = true;
        }
      }

      // Read Keyboard + Gamepad input cleanly
      let moveFwd = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      let moveRight = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      let sprinting = keys.has('shift');

      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((g) => g && g.connected);
      if (pad) {
        const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : (Math.abs(v) - 0.16) / 0.84 * Math.sign(v));
        const lx = dz(pad.axes[0] ?? 0);
        const ly = dz(pad.axes[1] ?? 0);
        const rx = dz(pad.axes[2] ?? 0);
        const ry = dz(pad.axes[3] ?? 0);
        moveRight += lx;
        moveFwd += -ly;
        playerYaw -= rx * dt * 2.15;
        playerPitch = Math.max(-0.82, Math.min(0.75, playerPitch - ry * dt * 1.55));
        if ((pad.buttons[7]?.value ?? 0) > 0.35 || pad.buttons[10]?.pressed) sprinting = true;
        // Edge-triggered gamepad actions: A = Doors, Y = Day/Dusk, RB = 1st/3rd Person
        const btnA = Boolean(pad.buttons[0]?.pressed);
        const btnY = Boolean(pad.buttons[3]?.pressed);
        const btnRB = Boolean(pad.buttons[5]?.pressed);
        if (btnA && !prevPadBtns[0]) toggleDoors();
        if (btnY && !prevPadBtns[3]) setLighting((l) => (l === 'daylight' ? 'overcast' : l === 'overcast' ? 'dusk' : 'daylight'));
        if (btnRB && !prevPadBtns[5]) setPerspective((p) => (p === 'first' ? 'third' : 'first'));
        prevPadBtns[0] = btnA;
        prevPadBtns[3] = btnY;
        prevPadBtns[5] = btnRB;
      }

      const len = Math.hypot(moveFwd, moveRight);
      if (len > 1) {
        moveFwd /= len;
        moveRight /= len;
      }

      const baseSpeed = (sprinting ? 8.2 : 4.6) * dt;
      const fwdX = -Math.sin(playerYaw);
      const fwdZ = -Math.cos(playerYaw);
      const rightX = Math.cos(playerYaw);
      const rightZ = -Math.sin(playerYaw);

      // Circle-vs-AABB Architectural Wall & Dynamic Door Collision Solver (smooth AAA sliding along walls!)
      const isDoorOpen = (id: string) => (rig.doors.find((d) => d.id === id)?.progress ?? 0) > 0.45;
      const resolveCollisions = (px: number, pz: number, fl: 1 | 2): [number, number] => {
        const r = 0.36;
        const boxes: [number, number, number, number][] =
          fl === 1
            ? [
                [-11.42, -11.12, -10.65, 11.65],
                [11.12, 11.42, -10.65, 11.65],
                [-11.42, -1.85, 11.35, 11.68],
                [1.85, 11.42, 11.35, 11.68],
                [-11.2, -9.0, -5.75, -5.45],
                [9.0, 11.2, -5.75, -5.45],
                [-8.3, -7.9, -5.95, 3.82],
                [-8.32, -7.8, -6.58, -6.1],
                [-7.95, -7.56, -5.96, -5.64],
                [-5.4, -5.06, -5.96, -5.64],
                [-2.9, -2.38, -5.96, -5.64],
                [-7.95, -2.45, -0.72, -0.52],
                [-8.1, -6.08, 3.4, 3.8],
                [-2.9, -2.2, 1.55, 3.78],
                [-3.08, -2.06, 1.08, 2.36],
                [-6.12, -5.08, 3.46, 3.74],
                [-3.88, -2.86, 3.46, 3.74],
                [7.9, 8.3, -5.95, 3.82],
                [6.28, 7.92, -5.96, -5.56],
                [2.42, 3.26, -5.96, -5.56],
                [3.26, 6.28, -5.88, -5.64],
                [6.08, 8.1, 3.4, 3.8],
                [2.26, 2.7, 1.62, 3.72],
                [2.58, 3.52, 3.46, 3.74],
                [5.18, 6.12, 3.46, 3.74],
                [-2.3, -0.22, -5.08, -4.62],
                [-2.64, -2.18, -5.0, -4.7],
                [-0.22, 0.42, -5.0, -4.7],
                [1.62, 2.42, -5.0, -4.7],
                [-2.38, -0.82, 1.66, 1.96],
                [0.82, 2.38, 1.66, 1.96],
                [0.52, 6.88, 5.96, 8.64],
              ]
            : [
                [-7.55, -7.18, -6.12, 4.55],
                [7.18, 7.55, -6.12, 4.55],
                [-7.55, -2.28, 4.18, 4.52],
                [2.28, 7.55, 4.18, 4.52],
                [-2.38, 2.38, 1.68, 2.02],
                [-7.55, -2.28, -6.12, -5.82],
                [2.28, 7.55, -6.12, -5.82],
                [-2.38, 2.38, -5.06, -4.72],
                [-7.18, -5.58, -4.74, -4.50],
                [-4.18, -2.58, -4.74, -4.50],
                [2.58, 4.18, -4.74, -4.50],
                [5.58, 7.18, -4.74, -4.50],
                [-7.18, -5.58, 2.81, 3.05],
                [-4.18, -2.58, 2.81, 3.05],
                [2.58, 4.18, 2.81, 3.05],
                [5.58, 7.18, 2.81, 3.05],
              ];
        if (fl === 1) {
          if (!isDoorOpen('door-garage-west')) boxes.push([-7.56, -5.4, -5.94, -5.66]);
          if (!isDoorOpen('door-garage-east')) boxes.push([-5.06, -2.9, -5.94, -5.66]);
          if (!isDoorOpen('door-entry-pivot')) boxes.push([0.42, 1.62, -5.0, -4.7]);
          if (!isDoorOpen('door-atrium-courtyard-slider')) boxes.push([-0.82, 0.82, 1.68, 1.94]);
          if (!isDoorOpen('door-west-lounge-slider')) boxes.push([-5.08, -3.88, 3.48, 3.72]);
          if (!isDoorOpen('door-east-lounge-slider')) boxes.push([3.52, 5.18, 3.48, 3.72]);
        } else {
          if (!isDoorOpen('door-ff-west-north-balcony')) boxes.push([-5.58, -4.18, -4.74, -4.50]);
          if (!isDoorOpen('door-ff-east-north-balcony')) boxes.push([4.18, 5.58, -4.74, -4.50]);
          if (!isDoorOpen('door-ff-west-balcony')) boxes.push([-5.58, -4.18, 2.81, 3.05]);
          if (!isDoorOpen('door-ff-east-balcony')) boxes.push([4.18, 5.58, 2.81, 3.05]);
        }
        let x = px;
        let z = pz;
        for (let iter = 0; iter < 2; iter++) {
          for (const [minX, maxX, minZ, maxZ] of boxes) {
            const cx = Math.max(minX, Math.min(x, maxX));
            const cz = Math.max(minZ, Math.min(z, maxZ));
            const dx = x - cx;
            const dz = z - cz;
            const dSq = dx * dx + dz * dz;
            if (dSq < r * r) {
              if (dSq > 1e-6) {
                const d = Math.sqrt(dSq);
                x += (dx / d) * (r - d);
                z += (dz / d) * (r - d);
              } else {
                const penL = Math.abs(x - minX);
                const penR = Math.abs(maxX - x);
                const penT = Math.abs(z - minZ);
                const penB = Math.abs(maxZ - z);
                const m = Math.min(penL, penR, penT, penB);
                if (m === penL) x = minX - r;
                else if (m === penR) x = maxX + r;
                else if (m === penT) z = minZ - r;
                else z = maxZ + r;
              }
            }
          }
        }
        return [Math.max(-36, Math.min(36, x)), Math.max(-32, Math.min(32, z))];
      };

      const nextX = playerPos.x + (fwdX * moveFwd + rightX * moveRight) * baseSpeed;
      const nextZ = playerPos.z + (fwdZ * moveFwd + rightZ * moveRight) * baseSpeed;
      const [colX, colZ] = resolveCollisions(nextX, nextZ, currentFloor);
      playerPos.x = colX;
      playerPos.z = colZ;

      // Automatic Stair Climbing & Multi-Storey Floor Elevation (Floating Atrium Staircase: x in [-2.05..-0.45], z in [-4.25..-0.55])
      const onStairs = playerPos.x >= -2.08 && playerPos.x <= -0.42 && playerPos.z >= -4.25 && playerPos.z <= -0.55;
      const inUpperFootprint = Math.abs(playerPos.x) <= 7.45 && playerPos.z >= -6.05 && playerPos.z <= 4.45;
      let targetFloorY = getGroundSurfaceY(playerPos.x, playerPos.z);

      if (onStairs) {
        // Smooth linear stair elevation from Ground (z=-0.65 -> y=0.14m) up to First Floor Bridge (z=-4.05 -> y=3.46m)
        const tStair = Math.max(0, Math.min(1, (-0.65 - playerPos.z) / 3.4));
        targetFloorY = 0.14 + tStair * 3.32;
        currentFloor = tStair > 0.55 ? 2 : 1;
      } else if (currentFloor === 2 && inUpperFootprint) {
        targetFloorY = 3.46;
      } else {
        currentFloor = 1;
      }

      // Smooth spring-damped vertical step interpolation
      playerPos.y += (targetFloorY - playerPos.y) * Math.min(1, dt * 11.5);

      // Surface-Aware Walking & Sprinting Footstep Audio (active in BOTH 3rd-person & 1st-person Game Mode!)
      const activeSurface = detectFootstepSurface(playerPos.x, playerPos.z, currentFloor, onStairs);
      if (len > 0.12 && soundEnabledRef.current) {
        stepTimer -= dt;
        if (stepTimer <= 0) {
          playFootstep(activeSurface, sprinting);
          stepTimer = sprinting ? 0.29 : 0.46;
        }
      } else {
        stepTimer = Math.min(stepTimer, 0.12);
      }

      const lookCos = Math.cos(playerPitch);
      const lookDirX = fwdX * lookCos;
      const lookDirY = Math.sin(playerPitch);
      const lookDirZ = fwdZ * lookCos;

      if (perspectiveRef.current === 'first') {
        const eyeY = playerPos.y + 1.66;
        camera.position.set(playerPos.x, eyeY, playerPos.z);
        camera.lookAt(playerPos.x + lookDirX * 10, eyeY + lookDirY * 10, playerPos.z + lookDirZ * 10);
      } else {
        // Sleek unobstructed 3rd-person architectural follow camera (no blocky capsule avatar; clean glowing reticle!)
        const camX = playerPos.x - fwdX * 4.4;
        const camZ = playerPos.z - fwdZ * 4.4;
        const minCamY = getGroundSurfaceY(camX, camZ) + 0.85;
        const camY = Math.max(minCamY, playerPos.y + 2.45 - lookDirY * 1.4);
        camera.position.set(camX, camY, camZ);
        camera.lookAt(playerPos.x + lookDirX * 6, playerPos.y + 1.55 + lookDirY * 4, playerPos.z + lookDirZ * 6);
      }

      // Update animated pool water, proximity auto-doors (player OR camera), sun lens flare, birds & billboards!
      rig.tick(dt, camera, playerPos);
      renderer.render(scene, camera);

      fpsFrames++;
      if (now - fpsStart >= 500) {
        const measured = Math.min(240, Math.max(1, Math.round((fpsFrames * 1000) / (now - fpsStart))));
        setGameFps(measured);
        if (measured < 52 && currentPr > 0.82) {
          pendingPr = Math.max(0.8, Number((currentPr - 0.12).toFixed(2)));
        } else if (measured >= 78 && currentPr < maxPr) {
          pendingPr = Math.min(maxPr, Number((currentPr + 0.08).toFixed(2)));
        }
        fpsFrames = 0;
        fpsStart = now;
      }

      tickCount++;
      if (tickCount % 6 === 0) {
        const z = playerPos.z;
        const inGarage = playerPos.x >= -7.95 && playerPos.x <= -2.42 && z >= -5.85 && z <= -0.58;
        const zone =
          onStairs
            ? 'Atrium Floating Stairs'
            : currentFloor === 2
              ? playerPos.x < -2.3
                ? 'Upper Master Suite (L2)'
                : playerPos.x > 2.3
                  ? 'Upper East Suite (L2)'
                  : 'Upper Atrium Bridge (L2)'
              : inGarage
                ? 'Illuminated Double Garage'
                : z > 6.0
                  ? 'Poolside Lawn & Deck'
                  : z > 1.8
                    ? 'Courtyard Dining & Pool'
                    : z > -4.8
                      ? playerPos.x < -2.4
                        ? 'West Lounge'
                        : playerPos.x > 2.4
                          ? 'East Living & Kitchen'
                          : 'Central Atrium'
                      : z > -11.5
                        ? 'North Arrival Forecourt'
                        : 'Estate Avenue & Parkland';
        setPlayerCoords({
          x: Number(playerPos.x.toFixed(1)),
          y: Number(playerPos.y.toFixed(2)),
          z: Number(playerPos.z.toFixed(1)),
          yawDeg: Math.round(((-playerYaw * 180) / Math.PI) % 360),
          floor: currentFloor,
          zone,
          surface: activeSurface,
        });
      }
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      unsubFurniture();
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
      rigGameRef.current = null;
      gameSceneRef.current = null;
      gameCameraRef.current = null;
      gameRendererRef.current = null;
      rig.dispose();
      renderer.dispose();
    };
  }, [mode, manifest.walkthrough.gameUrl]);

  // Live-update Lighting, Outer Environment, Materials, Fog & Adjacent Plots WITHOUT ever resetting player position!
  useEffect(() => {
    rigGameRef.current?.setLighting(lighting);
    ambientAudio.setTimeOfDay(lighting === 'dusk' ? 'dusk' : 'daylight');
  }, [lighting]);

  useEffect(() => {
    rigGameRef.current?.setOuterEnvironment(gameOuterEnv);
  }, [gameOuterEnv]);

  useEffect(() => {
    if (!rigGameRef.current) return;
    (['terrace', 'stone-piers', 'timber-soffit', 'facade-plaster', 'metal-frames'] as const).forEach((z) => {
      rigGameRef.current?.applyMaterialSwatch(z, zoneMaterials[z]);
    });
  }, [zoneMaterials]);

  useEffect(() => {
    rigGameRef.current?.setFogSettings({ enabled: gameFogEnabled, strength: gameFogStrength });
  }, [gameFogEnabled, gameFogStrength]);

  useEffect(() => {
    rigGameRef.current?.setAdjacentPlotSettings({ visible: gameShowPlots });
  }, [gameShowPlots]);

  const progressPct = Math.min(100, Math.round((currentTime / duration) * 100));

  return (
    <section className="relative flex h-full w-full flex-shrink-0 flex-col justify-between overflow-hidden bg-[#141310] text-white select-none">
      {/* Top Bar matching mockup _1674f252.jpg */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#141310]/85 px-6 py-3.5 backdrop-blur-md">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-[#E5DEC9]">05 / CINEMATIC WALKTHROUGH & TOUR</p>
          <p className="text-[11px] text-white/65">
            {manifest.property.title} • {manifest.brand.estateName} &nbsp;|&nbsp; 3D Detection & Interactive Spatial Modes
          </p>
        </div>

        {/* 3 Walkthrough Mode Pills */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/15 bg-black/40 p-1">
          <button
            onClick={() => setMode('video')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
              mode === 'video' ? 'bg-[#8C7758] text-white' : 'text-white/75 hover:text-white'
            }`}
          >
            <Video className="h-3.5 w-3.5" />
            <span>AI VIDEO & 3D DETECTION</span>
          </button>
          <button
            onClick={() => setMode('panorama')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
              mode === 'panorama' ? 'bg-[#8C7758] text-white' : 'text-white/75 hover:text-white'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            <span>PANORAMIC 360° TOUR</span>
          </button>
          <button
            onClick={() => setMode('game')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
              mode === 'game' ? 'bg-[#8C7758] text-white' : 'text-white/75 hover:text-white'
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>1ST / 3RD PERSON GAME</span>
          </button>
        </div>

        <div className="flex items-center gap-1 rounded border border-white/20 bg-white/10 p-0.5">
          {(['daylight', 'overcast', 'dusk'] as const).map((m) => (
            <button
              key={m}
              onClick={() => {
                setLighting(m);
                ambientAudio.setTimeOfDay(m === 'dusk' ? 'dusk' : 'daylight');
              }}
              className={`rounded px-2.5 py-1 text-[10.5px] font-medium tracking-wider transition ${
                lighting === m ? 'bg-[#8C7758] text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              {m === 'daylight' ? 'DAYTIME' : m === 'overcast' ? 'OVERCAST' : 'EVENING'}
            </button>
          ))}
        </div>
      </div>

      {/* Mode 1: Cinema Video Player + Live 3D Object Detection Bounding Boxes */}
      {mode === 'video' && (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {aiVideoUrl ? (
            <video
              ref={videoElRef}
              src={aiVideoUrl}
              className="h-full w-full object-cover"
              controls
              autoPlay
              loop
            />
          ) : (
            <div className="relative h-full w-full overflow-hidden">
              <img
                src={lighting === 'dusk' ? manifest.walkthrough.posterDuskUrl : manifest.walkthrough.posterDayUrl}
                alt="Walkthrough Frame"
                className="h-full w-full object-cover transition-transform duration-300"
                style={{
                  transform: `scale(${1 + Math.sin(currentTime * 0.35) * 0.06 + 0.04}) translate(${
                    (currentTime / duration - 0.5) * -2.8
                  }%, ${(currentTime / duration - 0.5) * 1.4}%)`,
                }}
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/35" />
            </div>
          )}

          {/* 3D Detection Overlay Boxes anchored to video timestamp */}
          {show3dDetections && activeTrack && (
            <div className="pointer-events-none absolute inset-0">
              {activeTrack.objects.map((obj) => (
                <div
                  key={obj.id}
                  className="absolute rounded border border-[#E5C585]/85 bg-[#8C7758]/10 transition-all duration-300"
                  style={{
                    left: `${obj.bboxNorm[0] * 100}%`,
                    top: `${obj.bboxNorm[1] * 100}%`,
                    width: `${obj.bboxNorm[2] * 100}%`,
                    height: `${obj.bboxNorm[3] * 100}%`,
                  }}
                >
                  <div className="inline-flex items-center gap-1.5 bg-[#1C1B18]/90 px-2 py-0.5 text-[10px] font-medium tracking-wider text-[#E5C585]">
                    <ShieldCheck className="h-3 w-3" />
                    <span>{obj.label}</span>
                    <span className="font-mono-tech text-white/70">{Math.round(obj.confidence * 100)}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Top-right Video AI & 3D Detection Controls */}
          <div className="absolute top-4 right-5 z-10 flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShow3dDetections((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-[11px] font-medium tracking-wider backdrop-blur-md transition ${
                show3dDetections
                  ? 'border-[#E5C585] bg-[#1C1B18]/80 text-[#E5C585]'
                  : 'border-white/25 bg-black/50 text-white/75'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>3D DETECTION TRACKING: {show3dDetections ? 'ON' : 'OFF'}</span>
            </button>
            <button
              onClick={handleGenerateWalkthroughVideo}
              disabled={generatingVideo}
              className="inline-flex items-center gap-1.5 rounded border border-[#D4B98E] bg-[#8C7758] px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-white shadow-md transition hover:bg-[#6E5C42] disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{generatingVideo ? 'GENERATING AI VIDEO...' : 'GENERATE AI VIDEO'}</span>
            </button>
          </div>

          {aiVideoStatus && (
            <div className="absolute top-16 right-5 z-10 max-w-sm rounded border border-white/20 bg-black/75 px-3 py-2 text-[11px] text-[#E5DEC9] backdrop-blur-md">
              {aiVideoStatus}
            </div>
          )}

          {/* Bottom Fullscreen Cinema Scrubber matching mockup _1674f252.jpg */}
          <div className="absolute inset-x-0 bottom-0 z-10 px-6 pb-5 pt-10">
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                setCurrentTime(Number((ratio * duration).toFixed(1)));
              }}
              className="group relative h-1.5 w-full cursor-pointer rounded-full bg-white/25"
            >
              <div className="h-full rounded-full bg-[#C7AD84]" style={{ width: `${progressPct}%` }} />
              <div
                className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#C7AD84] bg-white shadow"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsPlaying((p) => !p)}
                  className="rounded-full bg-white/15 p-2 hover:bg-[#8C7758]"
                  aria-label="Play/Pause"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <button
                  onClick={() => setCurrentTime((t) => Math.max(0, t - 2))}
                  className="rounded p-1.5 text-white/80 hover:bg-white/10"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setCurrentTime((t) => Math.min(duration, t + 2))}
                  className="rounded p-1.5 text-white/80 hover:bg-white/10"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
                <span className="font-mono-tech text-white/85">
                  0:{Math.floor(currentTime).toString().padStart(2, '0')} / {manifest.walkthrough.durationLabel}
                </span>
                {activeTrack && (
                  <span className="hidden font-mono-tech text-[11px] text-[#C7AD84] md:inline">
                    CAM [{activeTrack.cameraPos.join(', ')}] • {activeTrack.objects.length} 3D ANCHORS LOCKED
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-white/85">
                <Volume2 className="h-4 w-4" />
                <span className="rounded bg-[#C7AD84] px-1.5 py-0.5 text-[10px] font-bold text-[#141310]">HD</span>
                <span className="rounded border border-white/40 px-1.5 py-0.5 text-[10px]">3D DETECT</span>
                <Maximize2 className="h-4 w-4" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mode 2: 360° Click-to-Zone Panorama Tour */}
      {mode === 'panorama' && activePano && (
        <div
          onMouseDown={(e) => {
            panoDragRef.current = { x: e.clientX, y: e.clientY };
          }}
          onMouseUp={() => {
            panoDragRef.current = null;
          }}
          onMouseMove={(e) => {
            if (!panoDragRef.current) return;
            const dx = e.clientX - panoDragRef.current.x;
            const dy = e.clientY - panoDragRef.current.y;
            panoDragRef.current = { x: e.clientX, y: e.clientY };
            setYawDeg((y) => Math.max(-45, Math.min(45, y + dx * 0.12)));
            setPitchDeg((p) => Math.max(-18, Math.min(18, p + dy * 0.08)));
          }}
          className="relative min-h-0 flex-1 cursor-grab overflow-hidden active:cursor-grabbing"
        >
          <img
            src={lighting === 'dusk' ? activePano.duskImageUrl : activePano.imageUrl}
            alt={activePano.name}
            className="h-full w-full object-cover transition-transform duration-150"
            style={{
              transform: `scale(1.18) translate(${yawDeg * 0.35}%, ${pitchDeg * 0.3}%)`,
            }}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35" />

          {/* Clickable 3D Hotspot Portals */}
          {activePano.hotspots.map((hs) => {
            const targetZone = manifest.panoramas.find((p) => p.id === hs.targetZoneId);
            return (
              <button
                key={hs.targetZoneId}
                onClick={() => {
                  setPanoZoneId(hs.targetZoneId);
                  setYawDeg(0);
                  setPitchDeg(0);
                }}
                style={{
                  left: `${50 + hs.yawDeg + yawDeg * 0.5}%`,
                  top: `${54 - hs.pitchDeg + pitchDeg * 0.4}%`,
                }}
                className="group absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 rounded-full border border-[#D4B98E] bg-black/75 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-[#8C7758]"
              >
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#D4B98E] group-hover:bg-white" />
                <span>{hs.label}</span>
                {targetZone && <span className="text-[10px] text-white/60">→</span>}
              </button>
            );
          })}

          {/* Zone Selector Pills Bottom */}
          <div className="absolute inset-x-0 bottom-5 z-10 flex flex-wrap items-center justify-between gap-4 px-6">
            <div className="max-w-md rounded-lg border border-white/15 bg-black/65 p-3.5 backdrop-blur-md">
              <div className="text-[10px] font-semibold tracking-[0.18em] text-[#D4B98E]">{activePano.subtitle}</div>
              <div className="font-serif-display text-xl">{activePano.name}</div>
              <p className="mt-1 text-xs text-white/75">{activePano.description}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {manifest.panoramas.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setPanoZoneId(p.id);
                    setYawDeg(0);
                    setPitchDeg(0);
                  }}
                  className={`rounded border px-3 py-2 text-xs font-medium transition ${
                    p.id === activePano.id
                      ? 'border-[#D4B98E] bg-[#8C7758] text-white'
                      : 'border-white/25 bg-black/55 text-white/80 hover:border-white/50'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mode 3: External Vercel Game URL OR Built-in Interactive 1st/3rd Person 3D Explorer */}
      {mode === 'game' && (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {manifest.walkthrough.gameUrl ? (
            <iframe
              src={manifest.walkthrough.gameUrl}
              title="3D Architectural Browser Game"
              className="h-full w-full border-0"
              allow="fullscreen; pointer-lock"
            />
          ) : (
            <>
              <div ref={gameMountRef} className="h-full w-full" />
              {!gameLoadProgress.done && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#101215]/92 text-white backdrop-blur-sm">
                  <div className="w-72 rounded-xl border border-white/15 bg-black/60 p-5 text-center shadow-2xl">
                    <div className="text-[10px] font-semibold tracking-[0.22em] text-[#D2B990]">
                      LOADING 3D GAME WORLD
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#8C7758] to-[#E5CFA6] transition-all duration-200"
                        style={{ width: `${Math.max(8, gameLoadProgress.percent)}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between font-mono-tech text-[10px] text-white/75">
                      <span className="truncate pr-2">{gameLoadProgress.label}</span>
                      <span>{gameLoadProgress.percent}%</span>
                    </div>
                  </div>
                </div>
              )}
              {shutterFlash && (
                <div className="pointer-events-none absolute inset-0 z-40 bg-white opacity-75 transition-opacity duration-150" />
              )}

              {/* Thin Glowing White Center Crosshair Reticle (replaces 3rd-person capsule figure!) */}
              <div
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
                aria-hidden="true"
              >
                <svg
                  width="34"
                  height="34"
                  viewBox="0 0 34 34"
                  fill="none"
                  style={{ filter: 'drop-shadow(0 0 4px rgba(255,255,255,0.88))' }}
                >
                  <line x1="17" y1="3" x2="17" y2="12" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.92" />
                  <line x1="17" y1="22" x2="17" y2="31" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.92" />
                  <line x1="3" y1="17" x2="12" y2="17" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.92" />
                  <line x1="22" y1="17" x2="31" y2="17" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.92" />
                  <circle cx="17" cy="17" r="1.4" fill="#FFFFFF" opacity="0.95" />
                </svg>
              </div>

              {/* Top-Left Live Explorer Status + FPS + Gamepad Badge */}
              <div className="absolute top-4 left-5 z-20 rounded-lg border border-white/20 bg-black/70 px-3.5 py-2.5 text-xs backdrop-blur-md">
                <div className="flex items-center gap-2">
                  <span className="font-semibold tracking-wider text-[#D4B98E]">
                    ARCHITECTURAL EXPLORER ({perspective === 'first' ? '1ST PERSON' : '3RD PERSON'})
                  </span>
                  <span
                    data-testid="game-fps-badge"
                    className={`rounded border px-1.5 py-0.5 font-mono-tech text-[10px] font-bold ${
                      gameFps >= 45
                        ? 'border-emerald-400/50 bg-emerald-950/75 text-emerald-300'
                        : 'border-amber-400/50 bg-amber-950/75 text-amber-300'
                    }`}
                  >
                    {gameFps} FPS
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono-tech text-[9.5px] ${
                      gamepadName
                        ? 'border-sky-400/60 bg-sky-950/75 text-sky-300'
                        : 'border-white/20 bg-white/5 text-white/65'
                    }`}
                  >
                    <Gamepad2 className="h-3 w-3" />
                    {gamepadName ? 'PAD ON' : 'PAD READY'}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 font-mono-tech text-[10.5px] text-white/80">
                  <span>
                    {playerCoords.zone} &nbsp;•&nbsp; L{playerCoords.floor} ({playerCoords.x}m, {playerCoords.y}m, {playerCoords.z}m)
                  </span>
                  <span
                    data-testid="game-surface-badge"
                    className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[#E5DEC9]"
                  >
                    STEP: {playerCoords.surface}
                  </span>
                </div>
              </div>

              {/* Top-Center Floating Room & Location Quick-Jump Buttons */}
              <div
                data-testid="game-room-jumps"
                className="absolute top-[74px] left-5 z-20 flex max-w-[660px] flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-black/62 px-2 py-1.5 backdrop-blur-md"
              >
                <span className="inline-flex items-center gap-1 px-1.5 font-mono-tech text-[9px] tracking-[0.14em] text-[#D4B98E]">
                  <MapPin className="h-3 w-3" />
                  GO TO
                </span>
                {GAME_ROOM_PRESETS.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => jumpToGameRoom(room)}
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium tracking-wide transition ${
                      activeRoomId === room.id
                        ? 'border-[#D4B98E] bg-[#8C7758] text-white shadow-sm'
                        : 'border-white/20 bg-white/5 text-white/85 hover:border-[#D4B98E]/70 hover:bg-white/15'
                    }`}
                  >
                    {room.label}
                  </button>
                ))}
              </div>

              {/* Top-Right Action Pills */}
              <div className="absolute top-4 right-5 z-20 flex flex-wrap items-center gap-2">
                {onSendCameraShotToAiStudio && (
                  <button
                    type="button"
                    data-testid="web-game-snap-to-ai-btn"
                    onClick={() => captureGameSnapshotToAi(false)}
                    className="inline-flex items-center gap-1.5 rounded border border-[#E5C585] bg-[#8C7758] px-3 py-1.5 text-[11px] font-bold tracking-wider text-white shadow hover:bg-[#a68d68]"
                    title="Snap current Game View straight to AI Render Studio ready for photoreal rendering"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>SNAP → AI RENDER</span>
                  </button>
                )}
                <select
                  value={gameOuterEnv}
                  onChange={(e) => setGameOuterEnv(e.target.value as OuterEnvironmentPreset)}
                  className="rounded border border-white/25 bg-black/75 px-2 py-1.5 text-[10.5px] font-medium text-white outline-none"
                  title="Surrounding Land Foliage Density"
                >
                  <option value="mediterranean-grove">Med Grove (Lush)</option>
                  <option value="estate-parkland">Estate Parkland</option>
                  <option value="golf-fairway">Golf Fairway</option>
                  <option value="clean-studio">Clean Lot</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((s) => !s)}
                  className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-[11px] font-medium tracking-wider transition ${
                    soundEnabled
                      ? 'border-emerald-400/50 bg-emerald-950/65 text-emerald-200 hover:border-emerald-300'
                      : 'border-white/25 bg-black/65 text-white/65 hover:border-white/50'
                  }`}
                  title="Toggle surface-aware walking footstep sound effects"
                >
                  {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span>SFX {soundEnabled ? 'ON' : 'OFF'}</span>
                </button>
                <div className="flex items-center gap-1.5 rounded border border-white/25 bg-black/65 px-2.5 py-1 text-[10px] font-medium tracking-wider text-white">
                  <button
                    type="button"
                    onClick={() => setGameFogEnabled((v) => !v)}
                    className={`rounded px-1.5 py-0.5 font-semibold transition ${
                      gameFogEnabled ? 'bg-[#8C7758] text-white' : 'text-white/75 hover:text-white'
                    }`}
                  >
                    HAZE {gameFogEnabled ? 'ON' : 'OFF'}
                  </button>
                  {gameFogEnabled && (
                    <input
                      type="range"
                      min={0.001}
                      max={0.028}
                      step={0.0005}
                      value={gameFogStrength}
                      onChange={(e) => setGameFogStrength(Number(e.target.value))}
                      className="w-16 accent-[#D4B98E]"
                      title="Atmospheric Haze Strength"
                    />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setGameShowPlots((v) => !v)}
                  className={`rounded border px-2.5 py-1.5 text-[10.5px] font-medium tracking-wider transition ${
                    gameShowPlots
                      ? 'border-[#D4B98E] bg-[#8C7758]/80 text-white'
                      : 'border-white/25 bg-black/65 text-white/75 hover:border-[#D4B98E]'
                  }`}
                >
                  PLOTS: {gameShowPlots ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !doorsOpenGame;
                    setDoorsOpenGame(next);
                    rigGameRef.current?.setAllDoors(next);
                  }}
                  className="rounded border border-white/25 bg-black/65 px-3 py-1.5 text-[11px] font-medium tracking-wider text-white hover:border-[#D4B98E]"
                >
                  {doorsOpenGame ? 'CLOSE DOORS (E)' : 'OPEN DOORS (E)'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowControlsHud((v) => !v)}
                  className="rounded border border-white/25 bg-black/65 px-3 py-1.5 text-[11px] font-medium tracking-wider text-white hover:border-[#D4B98E]"
                >
                  {showControlsHud ? 'HIDE CONTROLS' : 'SHOW CONTROLS'}
                </button>
                <button
                  type="button"
                  onClick={() => setPerspective((p) => (p === 'first' ? 'third' : 'first'))}
                  className="inline-flex items-center gap-1.5 rounded border border-[#D4B98E] bg-[#8C7758] px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-white shadow"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{perspective === 'first' ? '3RD PERSON (V)' : '1ST PERSON (V)'}</span>
                </button>
              </div>

              {/* Bottom-Left: Architectural White-Line Outline Diagrams for Keyboard + Mouse & Gamepad */}
              {showControlsHud && (
                <div
                  data-testid="game-controls-diagram"
                  className="pointer-events-none absolute bottom-4 left-5 z-20 flex flex-wrap items-end gap-3 rounded-xl border border-white/20 bg-black/72 px-4 py-3 backdrop-blur-md"
                >
                  {/* Keyboard + Left-Mouse White Line Outline SVG */}
                  <div className="flex flex-col items-center gap-1">
                    <span className="font-mono-tech text-[9px] tracking-[0.18em] text-white/75">KEYBOARD &amp; LEFT MOUSE</span>
                    <svg width="176" height="78" viewBox="0 0 176 78" fill="none">
                      {/* Keyboard Outer Frame */}
                      <rect x="2" y="4" width="114" height="68" rx="6" stroke="#FFFFFF" strokeWidth="1.15" opacity="0.85" />
                      {/* W Key */}
                      <rect x="44" y="12" width="18" height="16" rx="3" stroke="#FFFFFF" strokeWidth="1.2" />
                      <text x="53" y="23" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontFamily="monospace">W</text>
                      {/* A S D Keys */}
                      <rect x="23" y="31" width="18" height="16" rx="3" stroke="#FFFFFF" strokeWidth="1.2" />
                      <text x="32" y="42" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontFamily="monospace">A</text>
                      <rect x="44" y="31" width="18" height="16" rx="3" stroke="#FFFFFF" strokeWidth="1.2" />
                      <text x="53" y="42" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontFamily="monospace">S</text>
                      <rect x="65" y="31" width="18" height="16" rx="3" stroke="#FFFFFF" strokeWidth="1.2" />
                      <text x="74" y="42" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontFamily="monospace">D</text>
                      {/* E (Doors) & V (View) */}
                      <rect x="65" y="12" width="18" height="16" rx="3" stroke="#FFFFFF" strokeWidth="1" opacity="0.8" />
                      <text x="74" y="23" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontFamily="monospace">E</text>
                      <rect x="89" y="31" width="18" height="16" rx="3" stroke="#FFFFFF" strokeWidth="1" opacity="0.8" />
                      <text x="98" y="42" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontFamily="monospace">V</text>
                      {/* SHIFT Sprint Key */}
                      <rect x="10" y="51" width="38" height="14" rx="3" stroke="#FFFFFF" strokeWidth="1" opacity="0.85" />
                      <text x="29" y="61" textAnchor="middle" fill="#FFFFFF" fontSize="7" fontFamily="monospace">SHIFT</text>
                      <text x="80" y="61" textAnchor="middle" fill="#D4B98E" fontSize="6.8" fontFamily="monospace">E:DOOR • V:CAM</text>

                      {/* Minimalist White Line Mouse Outline with Left Button Highlight */}
                      <rect x="128" y="10" width="36" height="52" rx="16" stroke="#FFFFFF" strokeWidth="1.2" opacity="0.92" />
                      <path d="M128 28 H164" stroke="#FFFFFF" strokeWidth="1" opacity="0.7" />
                      <path d="M146 10 V28" stroke="#FFFFFF" strokeWidth="1" opacity="0.7" />
                      {/* Highlighted Left Click Region */}
                      <path d="M130 27 V24 C130 15 137 11 145 11 V27 Z" fill="#FFFFFF" fillOpacity="0.32" />
                      <rect x="144" y="15" width="4" height="8" rx="2" stroke="#FFFFFF" strokeWidth="1" />
                      <text x="146" y="73" textAnchor="middle" fill="#FFFFFF" fontSize="6.8" fontFamily="monospace">LMB LOOK</text>
                    </svg>
                  </div>

                  <div className="h-16 w-px bg-white/15" />

                  {/* Gamepad Controller White Line Outline SVG */}
                  <div className="flex flex-col items-center gap-1">
                    <span className="font-mono-tech text-[9px] tracking-[0.18em] text-white/75">GAMEPAD CONTROLLER</span>
                    <svg width="142" height="78" viewBox="0 0 142 78" fill="none">
                      {/* Sleek Modern Gamepad Silhouette */}
                      <path
                        d="M36 16 H106 C118 16 126 24 129 38 L133 56 C134 64 127 70 120 68 C114 66 109 58 103 52 H39 C33 58 28 66 22 68 C15 70 8 64 9 56 L13 38 C16 24 24 16 36 16 Z"
                        stroke="#FFFFFF"
                        strokeWidth="1.25"
                        opacity="0.92"
                      />
                      {/* Shoulder Bumpers */}
                      <path d="M32 16 C34 10 46 10 50 16" stroke="#FFFFFF" strokeWidth="1.1" opacity="0.8" />
                      <path d="M92 16 C96 10 108 10 110 16" stroke="#FFFFFF" strokeWidth="1.1" opacity="0.8" />
                      {/* Left Thumbstick (Move) */}
                      <circle cx="38" cy="34" r="8" stroke="#FFFFFF" strokeWidth="1.2" />
                      <text x="38" y="36.5" textAnchor="middle" fill="#FFFFFF" fontSize="6.5" fontFamily="monospace">LS</text>
                      {/* Right Thumbstick (Look) */}
                      <circle cx="84" cy="42" r="8" stroke="#FFFFFF" strokeWidth="1.2" />
                      <text x="84" y="44.5" textAnchor="middle" fill="#FFFFFF" fontSize="6.5" fontFamily="monospace">RS</text>
                      {/* D-Pad */}
                      <path d="M53 40 H63 M58 35 V45" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
                      {/* ABXY Buttons */}
                      <circle cx="105" cy="26" r="3.2" stroke="#FFFFFF" strokeWidth="1.1" />
                      <circle cx="105" cy="39" r="3.2" stroke="#FFFFFF" strokeWidth="1.1" fill="#FFFFFF" fillOpacity="0.28" />
                      <circle cx="98" cy="32.5" r="3.2" stroke="#FFFFFF" strokeWidth="1.1" />
                      <circle cx="112" cy="32.5" r="3.2" stroke="#FFFFFF" strokeWidth="1.1" />
                      {/* Clean Labels */}
                      <text x="71" y="75" textAnchor="middle" fill="#D4B98E" fontSize="6.5" fontFamily="monospace">
                        LS:MOVE • RS:LOOK • RT:RUN • A:DOOR
                      </text>
                    </svg>
                  </div>
                </div>
              )}

              {/* Bottom-Right: Next-Gen Satellite-Style Navigational Game Minimap */}
              <div data-testid="game-live-minimap" className="pointer-events-none absolute right-5 bottom-4 z-20">
                <SatelliteMinimap
                  playerX={playerCoords.x}
                  playerZ={playerCoords.z}
                  yawDeg={playerCoords.yawDeg}
                  floor={playerCoords.floor}
                  zone={playerCoords.zone}
                  showPlots={gameShowPlots}
                  size={158}
                />
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
