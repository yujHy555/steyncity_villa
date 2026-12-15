import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { MaterialSwatch, MaterialZoneId } from '../types/showcase';
import { ambientAudio } from '../services/ambientAudioEngine';

const DEFAULT_WEB_HDRI_URL = '/assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr';
const EVENING_WEB_HDRI_URL = '/assets/hdri/industrial_sunset_puresky_2k.hdr';
const OVERCAST_WEB_HDRI_URL = '/assets/hdri/overcast_soil_puresky_2k.hdr';

export interface SceneLoadProgress {
  loaded: number;
  total: number;
  percent: number;
  label: string;
  done: boolean;
}

export interface EnvironmentLoopSettings {
  ringEnabled?: boolean;
  ringRadius?: number;
  ringDensity?: number;
  speciesScales?: [number, number, number, number];
  rockCount?: number;
  rockScale?: number;
}

export interface FogSettings {
  enabled?: boolean;
  strength?: number;
  color?: string;
  autoSyncSky?: boolean;
}

export interface AdjacentPlotSettings {
  visible?: boolean;
  opacity?: number;
  pulseSpeed?: number;
  dashScale?: number;
  color?: string;
}

// Module-level media cache so switching 3D View <-> Game Mode is instantaneous with zero re-downloads!
const sharedTexPromises = new Map<string, Promise<THREE.Texture>>();
const sharedHdriPromises = new Map<string, Promise<THREE.DataTexture>>();

function fetchSharedTexture(url: string): Promise<THREE.Texture> {
  let p = sharedTexPromises.get(url);
  if (!p) {
    p = new Promise<THREE.Texture>((resolve, reject) => {
      new THREE.TextureLoader().load(url, resolve, undefined, reject);
    });
    sharedTexPromises.set(url, p);
  }
  return p;
}

function fetchSharedHdri(url: string): Promise<THREE.DataTexture> {
  let p = sharedHdriPromises.get(url);
  if (!p) {
    p = new Promise<THREE.DataTexture>((resolve, reject) => {
      new RGBELoader().load(
        url,
        (tex) => {
          tex.mapping = THREE.EquirectangularReflectionMapping;
          resolve(tex);
        },
        undefined,
        reject,
      );
    });
    sharedHdriPromises.set(url, p);
  }
  return p;
}

export type CutawayMode = 'ground' | 'first' | 'roof' | 'cutaway';
export type SectionSliceAxis = 'off' | 'x' | 'y' | 'z';
export type TerrainDisplayMode = 'grid-textured' | 'grid-only' | 'texture-only';
export type OuterEnvironmentPreset = 'estate-parkland' | 'mediterranean-grove' | 'golf-fairway' | 'clean-studio';

export interface StoreyVisibilityState {
  ground: boolean;
  first: boolean;
  roof: boolean;
  dollhouse: boolean;
}

export interface SectionSliceState {
  axis: SectionSliceAxis;
  position: number;
  flip?: boolean;
}

export interface ZoneMaterialsState {
  terrace: MaterialSwatch;
  'stone-piers': MaterialSwatch;
  'timber-soffit': MaterialSwatch;
  'facade-plaster': MaterialSwatch;
  'metal-frames': MaterialSwatch;
}

export interface InteractiveDoorController {
  id: string;
  label: string;
  kind: 'hinged' | 'pivot' | 'sliding' | 'garage';
  isOpen: boolean;
  progress: number;
  target: number;
  manualLocked?: boolean;
  worldPos?: [number, number, number];
  autoRadius?: number;
  updateAnimation: (dt: number) => boolean;
}

export interface WebBimElementInfo {
  id: string;
  ifcClass: string;
  bimType: string;
  label: string;
  level: 1 | 2 | 3;
  zoneId: MaterialZoneId;
  dimensions: string;
  anchor: [number, number, number];
}

export const WEB_VILLA_BIM_ELEMENTS: WebBimElementInfo[] = [
  { id: 'wall-gf-west-stone', ifcClass: 'IfcWall', bimType: 'Dry-Stacked Limestone 340mm', label: 'West Wing Limestone Facade', level: 1, zoneId: 'stone-piers', dimensions: '9.4m × 3.1m × 340mm', anchor: [-8.1, 1.55, 0.4] },
  { id: 'wall-gf-east-stone', ifcClass: 'IfcWall', bimType: 'Dry-Stacked Limestone 340mm', label: 'East Wing Limestone Facade', level: 1, zoneId: 'stone-piers', dimensions: '9.4m × 3.1m × 340mm', anchor: [8.1, 1.55, 0.4] },
  { id: 'chimney-west-shaft', ifcClass: 'IfcChimney', bimType: 'Full-Height Limestone Stack', label: 'Courtyard Stone Chimney & Cap', level: 1, zoneId: 'stone-piers', dimensions: '1.15m × 7.35m × 1.35m', anchor: [-2.62, 6.8, -1.25] },
  { id: 'cw-atrium-south', ifcClass: 'IfcCurtainWall', bimType: '6-Bay Charcoal Aluminum Atrium', label: 'Double-Height Glass Atrium', level: 1, zoneId: 'metal-frames', dimensions: '4.88m × 6.2m (6 Bays)', anchor: [0.0, 3.1, 1.84] },
  { id: 'door-garage-west', ifcClass: 'IfcDoor', bimType: 'Motorized Slatted Cedar Garage', label: 'Double Slatted Cedar Garage', level: 1, zoneId: 'timber-soffit', dimensions: '2 × 2.26m × 2.30m', anchor: [-5.25, 1.35, -5.95] },
  { id: 'door-entry-pivot', ifcClass: 'IfcDoor', bimType: 'Architectural Cedar Pivot Door', label: 'North Arrival Pivot Door & Canopy', level: 1, zoneId: 'timber-soffit', dimensions: '1.24m × 2.75m', anchor: [1.02, 1.45, -4.95] },
  { id: 'box-ff-west-cantilever', ifcClass: 'IfcSlab', bimType: 'Cantilevered Concrete Frame Box', label: 'West Master Cantilever Box', level: 2, zoneId: 'facade-plaster', dimensions: '5.05m × 3.1m × 360mm', anchor: [-4.88, 4.75, 4.45] },
  { id: 'box-ff-east-cantilever', ifcClass: 'IfcSlab', bimType: 'Cantilevered Concrete Frame Box', label: 'East Suite Cantilever Box', level: 2, zoneId: 'facade-plaster', dimensions: '5.05m × 3.1m × 360mm', anchor: [4.88, 4.75, 4.45] },
  { id: 'wall-ff-east-cedar', ifcClass: 'IfcWall', bimType: 'Vertical Cedar Slats 280mm', label: 'Upper Cedar Cladding & Soffits', level: 2, zoneId: 'timber-soffit', dimensions: '10.4m × 2.4m × 280mm', anchor: [7.25, 4.65, -0.5] },
  { id: 'rail-ff-west-south', ifcClass: 'IfcRailing', bimType: 'Frameless Glass Balustrade', label: 'Tempered Glass Balcony Railings', level: 2, zoneId: 'metal-frames', dimensions: '4.3m × 1.05m', anchor: [-4.88, 3.9, 4.32] },
  { id: 'roof-main-parapet', ifcClass: 'IfcRoof', bimType: 'Flat Concrete Roof + 2 Skylights', label: 'Parapet Roof & Dual Skylights', level: 3, zoneId: 'facade-plaster', dimensions: '14.8m × 10.45m (+6.20m)', anchor: [4.5, 6.55, -1.2] },
  { id: 'slab-gf-terrace', ifcClass: 'IfcSlab', bimType: 'Honed Travertine Terrace & Pool', label: 'Travertine Deck & Stepped Pool', level: 1, zoneId: 'terrace', dimensions: '16.2m × 16.0m / Pool 6.4m × 2.7m', anchor: [3.7, 0.25, 6.25] },
];

export interface CourtyardVillaRig {
  root: THREE.Group;
  groundGroup: THREE.Group;
  firstGroup: THREE.Group;
  roofGroup: THREE.Group;
  furnitureGroup: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  interiorGlowLights: THREE.PointLight[];
  poolLight: THREE.PointLight;
  doors: InteractiveDoorController[];
  doorHitTargets: THREE.Object3D[];
  bimHitTargets: THREE.Object3D[];
  setCutaway: (mode: CutawayMode) => void;
  setStoreyVisibility: (vis: StoreyVisibilityState) => void;
  setSectionSlice: (slice: SectionSliceState) => void;
  setTerrainDisplayMode: (mode: TerrainDisplayMode) => void;
  setOuterEnvironment: (preset: OuterEnvironmentPreset, customTreeCount?: number | null) => void;
  setOuterTreeCount: (count: number | null) => void;
  setEnvironmentLoopSettings: (opts: EnvironmentLoopSettings) => void;
  setFogSettings: (opts: FogSettings) => void;
  setAdjacentPlotSettings: (opts: AdjacentPlotSettings) => void;
  setLighting: (mode: 'daylight' | 'overcast' | 'dusk') => void;
  setFurnitureLayout: (items: Array<{ id: string; x: number; z: number; rotY: number }>) => void;
  setSunRotation: (azimuthDeg: number, elevationDeg?: number, exposure?: number) => void;
  setHdriRotation: (enabled: boolean, speedRadPerSec?: number) => void;
  setBirdFlockSettings: (opts: { enabled?: boolean; count?: number; speed?: number; altitude?: number }) => void;
  setShadowQuality: (size: 0 | 512 | 1024 | 2048 | 4096) => void;
  setShadowSettings: (opts: { contrast?: number; softness?: number; mapSize?: 0 | 512 | 1024 | 2048 | 4096 }) => void;
  setSunFlareSettings: (opts: { enabled?: boolean; intensity?: number; size?: number }) => void;
  applyMaterialSwatch: (zone: MaterialZoneId, swatch: MaterialSwatch) => void;
  pickZoneAt: (raycaster: THREE.Raycaster) => MaterialZoneId | null;
  highlightZone: (zone: MaterialZoneId | null) => void;
  highlightBimElement: (bimId: string | null) => void;
  toggleDoorById: (id: string) => InteractiveDoorController | null;
  setAllDoors: (open: boolean) => void;
  orientBillboards: (camera: THREE.Camera) => void;
  tick: (dt: number, camera?: THREE.Camera, actorPos?: THREE.Vector3) => boolean;
  dispose: () => void;
}

interface LoadedPbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

function loadOrthoPbrSet(
  loadTrackedTex: (url: string, label: string, configure: (t: THREE.Texture) => void) => THREE.Texture,
  folder: string,
): LoadedPbrSet {
  const prep = (file: string, isColor: boolean) =>
    loadTrackedTex(`/assets/textures/${folder}/${file}`, `Loading ${folder.replace('villa-', '')} PBR...`, (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    });
  return {
    map: prep('Color.jpg', true),
    normalMap: prep('Normal.jpg', false),
    roughnessMap: prep('Roughness.jpg', false),
  };
}

function makeBoxGeoWorldUV(w: number, h: number, d: number, tileW = 2.4, tileH = 2.4): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    let u = 0;
    let v = 0;
    if (ny > 0.7) {
      u = (x + w * 0.5) / tileW;
      v = (z + d * 0.5) / tileH;
    } else if (nx > 0.7) {
      u = (z + d * 0.5) / tileW;
      v = (y + h * 0.5) / tileH;
    } else {
      u = (x + w * 0.5) / tileW;
      v = (y + h * 0.5) / tileH;
    }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Builds the 1:1 Synchronized 2-Storey, 4-Bedroom Courtyard Villa (`16.2m × 16.0m`, `6.2m` roof
 * + `7.35m` limestone chimney) — geometrically and visually identical to `archplan-desktop`'s
 * FloorTo3D Studio BIM Villa and the 10 orthographic & isometric architectural sheets.
 */
export function buildCourtyardVillaScene(
  scene: THREE.Scene,
  _initialMaterials: ZoneMaterialsState,
  renderer?: THREE.WebGLRenderer,
  onLoadProgress?: (progress: SceneLoadProgress) => void,
): CourtyardVillaRig {
  const disposablesGeo: THREE.BufferGeometry[] = [];
  const disposablesMat: THREE.Material[] = [];
  const disposablesTex: THREE.Texture[] = [];
  let isDisposed = false;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposablesGeo.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposablesMat.push(m);
    return m;
  };

  // Unified Preloader Progress Tracker (tracks ALL PBR maps, foliage sprites & HDRI sky!)
  let mediaTotal = 0;
  let mediaLoaded = 0;
  let mediaFinished = false;
  let sceneBuildComplete = false;
  let lastProgressLabel = 'Initializing 3D Scene...';
  const emitProgress = (label?: string) => {
    if (isDisposed || !onLoadProgress) return;
    if (label) lastProgressLabel = label;
    const total = Math.max(1, mediaTotal);
    const loaded = Math.min(mediaLoaded, total);
    const allLoaded = sceneBuildComplete && loaded >= total;
    const pct = allLoaded ? 100 : Math.min(96, Math.round((loaded / total) * 94));
    if (allLoaded && !mediaFinished) {
      mediaFinished = true;
      requestShadowUpdate();
      // Give 1 animation frame for GPU texture uploads before clearing preloader!
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          if (!isDisposed) {
            requestShadowUpdate();
            onLoadProgress({ loaded: total, total, percent: 100, label: 'Ready', done: true });
          }
        });
      } else {
        onLoadProgress({ loaded: total, total, percent: 100, label: 'Ready', done: true });
      }
      return;
    }
    if (!mediaFinished) {
      onLoadProgress({ loaded, total, percent: pct, label: lastProgressLabel, done: false });
    }
  };

  const loadTrackedTex = (url: string, label: string, configure: (t: THREE.Texture) => void): THREE.Texture => {
    mediaTotal++;
    const tex = new THREE.Texture();
    configure(tex);
    disposablesTex.push(tex);
    fetchSharedTexture(url)
      .then((srcTex) => {
        if (isDisposed) return;
        tex.image = srcTex.image;
        tex.needsUpdate = true;
        mediaLoaded++;
        emitProgress(label);
      })
      .catch(() => {
        if (isDisposed) return;
        mediaLoaded++;
        emitProgress(label);
      });
    return tex;
  };

  const stonePbr = loadOrthoPbrSet(loadTrackedTex, 'villa-limestone');
  const cedarPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-cedar-slats');
  const concretePbr = loadOrthoPbrSet(loadTrackedTex, 'villa-concrete');
  const travertinePbr = loadOrthoPbrSet(loadTrackedTex, 'villa-travertine');
  const charcoalPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-charcoal-metal');
  const poolPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-pool-water');
  const lawnPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-lawn');
  const sidewalkPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-sidewalk');
  const solarPanelPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-solar-panel');
  const rockPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-rock');
  const soilPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-soil');
  const asphaltPbr = loadOrthoPbrSet(loadTrackedTex, 'villa-asphalt');

  const root = new THREE.Group();
  root.name = 'CourtyardVilla16x16SyncedBIM';
  scene.add(root);

  const siteGroup = new THREE.Group();
  const groundGroup = new THREE.Group();
  const firstGroup = new THREE.Group();
  const roofGroup = new THREE.Group();
  const furnitureGroup = new THREE.Group();
  root.add(siteGroup, groundGroup, firstGroup, roofGroup, furnitureGroup);

  const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0x8e8676, 0.22);
  hemiLight.position.set(0, 26, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff2db, 2.65);
  sunLight.position.set(18, 22, 16);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 68;
  const sb = 18.5;
  sunLight.shadow.camera.left = -sb;
  sunLight.shadow.camera.right = sb;
  sunLight.shadow.camera.top = sb;
  sunLight.shadow.camera.bottom = -sb;
  sunLight.shadow.bias = -0.00028;
  sunLight.shadow.normalBias = 0.036;
  sunLight.shadow.radius = 2.4;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.1);
  fillLight.position.set(-18, 12, -14);
  scene.add(fillLight);

  // 1 Centered Architectural Ceiling Light per Interior Room (Stronger baseline + cosy golden glow in Evening mode!)
  const ROOM_LIGHT_CENTERS: Array<[number, number, number]> = [
    [-4.85, 2.75, 0.4],   // Ground West Living Lounge
    [0.0, 5.45, -1.2],    // Central Double-Height Atrium
    [4.85, 2.75, -3.2],   // Ground East Kitchen / Scullery
    [4.85, 2.75, 1.1],    // Ground East Family Pavilion
    [-5.15, 2.65, -3.2],  // Ground Double Garage
    [-4.85, 5.82, 0.0],   // First Floor West Master Suite
    [4.85, 5.82, 0.9],    // First Floor East Bedroom 2
    [4.85, 5.82, -3.1],   // First Floor East Bedroom 3
  ];
  const interiorGlowLights: THREE.PointLight[] = [];
  for (const [lx, ly, lz] of ROOM_LIGHT_CENTERS) {
    const pt = new THREE.PointLight(0xffc985, 2.1, 12.5, 1.45);
    pt.position.set(lx, ly, lz);
    root.add(pt);
    interiorGlowLights.push(pt);
  }

  // 3 Symmetrical Underwater Recessed Pool LED Lights — strictly OFF (0.0) in Daylight, illuminated symmetrically in Evening Mode!
  const poolLights: THREE.PointLight[] = [-1.75, 0, 1.75].map((offX) => {
    const pl = new THREE.PointLight(0x6ae8ff, 0.0, 7.5, 1.6);
    pl.position.set(3.7 + offX, -0.05, 7.3 - 1.0);
    root.add(pl);
    return pl;
  });
  const poolLight = poolLights[1];
  let poolLedMatRef: THREE.MeshStandardMaterial | null = null;

  // Real Kloofendal 2K HDRI Sky Dome & PMREM Full-Environment IBL (Frame-0 instant sky -> seamless Kloofendal 2K swap, ZERO dark flash!)
  const pmremGen = renderer ? new THREE.PMREMGenerator(renderer) : null;
  pmremGen?.compileEquirectangularShader();

  const createInstantSkyTex = (): THREE.Texture | null => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, '#4c7cc4');
    grad.addColorStop(0.32, '#8cb7e8');
    grad.addColorStop(0.5, '#dbe8f5');
    grad.addColorStop(0.54, '#aeb8a4');
    grad.addColorStop(1.0, '#727c68');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(255, 252, 244, 0.55)';
    for (const [cx, cy, rx, ry] of [[60, 44, 34, 9], [148, 36, 42, 11], [210, 48, 28, 8], [105, 52, 24, 6]]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const sunGlow = ctx.createRadialGradient(178, 34, 2, 178, 34, 28);
    sunGlow.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
    sunGlow.addColorStop(1, 'rgba(255, 252, 232, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, 256, 128);
    const tex = new THREE.CanvasTexture(cv);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    disposablesTex.push(tex);
    return tex;
  };

  let dayHdriBgTex: THREE.Texture | null = createInstantSkyTex();
  let dayHdriEnvRT: THREE.WebGLRenderTarget | null =
    dayHdriBgTex && pmremGen ? pmremGen.fromEquirectangular(dayHdriBgTex) : null;
  let eveningHdriBgTex: THREE.Texture | null = null;
  let eveningHdriEnvRT: THREE.WebGLRenderTarget | null = null;
  let eveningHdriRequested = false;
  let overcastHdriBgTex: THREE.Texture | null = null;
  let overcastHdriEnvRT: THREE.WebGLRenderTarget | null = null;
  let overcastHdriRequested = false;

  let webSunAzimuthDeg = 140;
  let webSunElevationDeg = 48;
  let webHdriExposure = 0.56;
  let webLightingMode: 'daylight' | 'overcast' | 'dusk' = 'daylight';
  let shadowContrast = 1.28;
  let hdriAutoRotate = true;
  let hdriRotationSpeed = 0.014;
  let hdriDriftRad = 0;
  let lastShadowSunAzRad = Number.NaN;
  let manualAllDoorsOpen = false;
  let soffitLedMatRef: THREE.MeshStandardMaterial | null = null;
  let foliageMatsRef: THREE.MeshStandardMaterial[] | null = null;

  // Measured exact brightest solar hotspot (u, elevDeg) inside Kloofendal 48d & Industrial Sunset 2K HDRIs!
  const DAY_HDRI_SUN = { u: 0.5947, elevDeg: 47.8 };
  const EVENING_HDRI_SUN = { u: 0.6006, elevDeg: 5.5 };
  const getActiveHdriSun = () => (webLightingMode === 'dusk' && Boolean(eveningHdriBgTex) ? EVENING_HDRI_SUN : DAY_HDRI_SUN);
  const computeHdriRotYForAzimuth = (targetAzRad: number) => {
    const phi0 = (getActiveHdriSun().u - 0.5) * Math.PI * 2;
    const worldAz0 = Math.atan2(-Math.cos(phi0), Math.sin(phi0));
    return worldAz0 - targetAzRad;
  };

  const requestShadowUpdate = () => {
    if (renderer) renderer.shadowMap.needsUpdate = true;
  };

  let fogEnabled = false;
  let fogStrength = 0.0085;
  let fogAutoSyncSky = true;
  let fogCustomColor = '#d4dde6';
  const syncSceneFog = () => {
    if (!fogEnabled || fogStrength <= 0.0001) {
      scene.fog = null;
      return;
    }
    const autoCol = webLightingMode === 'dusk' ? '#2c2536' : webLightingMode === 'overcast' ? '#c8d0d9' : '#d8e3ee';
    const colHex = fogAutoSyncSky ? autoCol : fogCustomColor;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(colHex);
      scene.fog.density = fogStrength;
    } else {
      scene.fog = new THREE.FogExp2(colHex, fogStrength);
    }
  };

  const _sunRight = new THREE.Vector3();
  const _sunUp = new THREE.Vector3();
  const _sunForward = new THREE.Vector3();
  const _worldUp = new THREE.Vector3(0, 1, 0);
  const syncSunPositionToHdri = () => {
    const dusk = webLightingMode === 'dusk';
    const azRad = (webSunAzimuthDeg * Math.PI) / 180 + hdriDriftRad;
    const elDeg = dusk ? Math.min(15, Math.max(9, webSunElevationDeg * 0.42)) : webSunElevationDeg;
    const elRad = (Math.max(8, Math.min(80, elDeg)) * Math.PI) / 180;
    const radius = 32;
    const sx0 = Math.sin(azRad) * Math.cos(elRad) * radius;
    const sy0 = Math.sin(elRad) * radius;
    const sz0 = Math.cos(azRad) * Math.cos(elRad) * radius;
    // Shadow-map texel stabilization: snap light-space anchor to exact shadow texel increments (eliminates shadow edge flickering!)
    _sunForward.set(-sx0, -sy0, -sz0).normalize();
    _sunRight.crossVectors(_sunForward, _worldUp).normalize();
    _sunUp.crossVectors(_sunRight, _sunForward).normalize();
    const mapRes = Math.max(512, sunLight.shadow.mapSize.width || 2048);
    const texelSize = (sb * 2) / mapRes;
    const baseTx = 0;
    const baseTy = 0.5;
    const baseTz = 0;
    const projR = Math.round((baseTx * _sunRight.x + baseTy * _sunRight.y + baseTz * _sunRight.z) / texelSize) * texelSize;
    const projU = Math.round((baseTx * _sunUp.x + baseTy * _sunUp.y + baseTz * _sunUp.z) / texelSize) * texelSize;
    const projF = baseTx * _sunForward.x + baseTy * _sunForward.y + baseTz * _sunForward.z;
    const snapX = _sunRight.x * projR + _sunUp.x * projU + _sunForward.x * projF;
    const snapY = _sunRight.y * projR + _sunUp.y * projU + _sunForward.y * projF;
    const snapZ = _sunRight.z * projR + _sunUp.z * projU + _sunForward.z * projF;

    sunLight.target.position.set(snapX, snapY, snapZ);
    sunLight.position.set(snapX + sx0, snapY + sy0, snapZ + sz0);
    sunLight.target.updateMatrixWorld();
    sunLight.updateMatrixWorld();
    return azRad;
  };

  const ensureEveningHdriLoaded = () => {
    if (eveningHdriRequested) return;
    eveningHdriRequested = true;
    fetchSharedHdri(EVENING_WEB_HDRI_URL)
      .then((srcTex) => {
        if (isDisposed) return;
        const tex = srcTex.clone();
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.needsUpdate = true;
        eveningHdriBgTex = tex;
        disposablesTex.push(tex);
        eveningHdriEnvRT = pmremGen ? pmremGen.fromEquirectangular(tex) : null;
        if (webLightingMode === 'dusk') applyBalancedLighting();
      })
      .catch(() => {
        // fallback cleanly to day HDRI dimmed if evening HDRI unavailable
      });
  };

  const ensureOvercastHdriLoaded = () => {
    if (overcastHdriRequested) return;
    overcastHdriRequested = true;
    fetchSharedHdri(OVERCAST_WEB_HDRI_URL)
      .then((srcTex) => {
        if (isDisposed) return;
        const tex = srcTex.clone();
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.needsUpdate = true;
        overcastHdriBgTex = tex;
        disposablesTex.push(tex);
        overcastHdriEnvRT = pmremGen ? pmremGen.fromEquirectangular(tex) : null;
        if (webLightingMode === 'overcast') applyBalancedLighting();
      })
      .catch(() => {});
  };

  const applyBalancedLighting = () => {
    const dusk = webLightingMode === 'dusk';
    const overcast = webLightingMode === 'overcast';
    if (dusk) ensureEveningHdriLoaded();
    if (overcast) ensureOvercastHdriLoaded();
    const azRad = syncSunPositionToHdri();
    lastShadowSunAzRad = azRad;
    const elDeg = dusk ? Math.min(15, Math.max(9, webSunElevationDeg * 0.42)) : webSunElevationDeg;
    // Pronounced architectural sunlight contrast balanced against HDRI IBL (soft diffused light in Overcast!)
    const cMul = Math.max(0.5, Math.min(1.85, shadowContrast));
    sunLight.intensity = overcast ? 1.05 : (dusk ? 2.25 : 3.25) * (0.72 + cMul * 0.28);
    sunLight.color.set(overcast ? '#e8eff7' : dusk ? '#ff8e47' : elDeg < 24 ? '#ffd096' : '#fff2db');
    sunLight.shadow.radius = overcast ? 4.8 : 2.5;
    hemiLight.intensity = overcast ? 0.36 : (dusk ? 0.11 : 0.14) / Math.max(0.65, cMul * 0.85);
    hemiLight.color.set(overcast ? '#dce4ee' : dusk ? '#4a3f66' : '#f2f7ff');
    fillLight.intensity = overcast ? 0.14 : dusk ? 0.04 : 0.05;
    for (const pt of interiorGlowLights) {
      pt.color.set(dusk ? '#ffb566' : overcast ? '#ffe1b5' : '#ffd59c');
      pt.intensity = dusk ? 5.8 : overcast ? 2.9 : 2.1;
    }
    if (soffitLedMatRef) soffitLedMatRef.emissiveIntensity = dusk ? 5.8 : overcast ? 3.8 : 3.4;
    syncSceneFog();
    if (foliageMatsRef) {
      const fEmit = dusk ? 0.14 : overcast ? 0.26 : 0.34;
      for (const fm of foliageMatsRef) fm.emissiveIntensity = fEmit;
    }
    // Symmetrical underwater pool lights ONLY illuminate in Evening mode (zero bright dot in pool during daylight/overcast!)
    for (const pl of poolLights) pl.intensity = dusk ? 2.25 : 0.0;
    if (poolLedMatRef) poolLedMatRef.emissiveIntensity = dusk ? 4.4 : 0.0;

    const useEveningTex = dusk && Boolean(eveningHdriBgTex);
    const useOvercastTex = overcast && Boolean(overcastHdriBgTex);
    const activeBg = useEveningTex ? eveningHdriBgTex : useOvercastTex ? overcastHdriBgTex : dayHdriBgTex;
    const activeEnv = useEveningTex
      ? (eveningHdriEnvRT?.texture ?? eveningHdriBgTex)
      : useOvercastTex
        ? (overcastHdriEnvRT?.texture ?? overcastHdriBgTex)
        : (dayHdriEnvRT?.texture ?? dayHdriBgTex);
    if (activeEnv && activeBg) {
      const rotY = computeHdriRotYForAzimuth(azRad);
      scene.environment = activeEnv;
      scene.background = activeBg;
      scene.environmentRotation.set(0, rotY, 0);
      scene.backgroundRotation.set(0, rotY, 0);
      const iblScale = Math.max(0.32, 0.56 / Math.max(0.7, cMul * 0.82));
      scene.environmentIntensity = overcast
        ? Math.max(0.55, webHdriExposure * 1.15)
        : dusk
          ? useEveningTex
            ? Math.max(0.24, webHdriExposure * iblScale)
            : Math.max(0.14, webHdriExposure * 0.34)
          : Math.max(0.2, webHdriExposure * iblScale);
      scene.backgroundIntensity = overcast
        ? Math.min(1.2, webHdriExposure * 1.45)
        : dusk
          ? useEveningTex
            ? Math.max(0.58, webHdriExposure * 1.15)
            : Math.max(0.22, webHdriExposure * 0.55)
          : Math.min(1.25, webHdriExposure * 1.52);
      scene.backgroundBlurriness = 0.012;
    } else {
      scene.background = new THREE.Color(overcast ? '#c5ced8' : dusk ? '#182030' : '#d8e4f0');
    }
  };

  applyBalancedLighting();

  mediaTotal++;
  fetchSharedHdri(DEFAULT_WEB_HDRI_URL)
    .then((srcTex) => {
      if (isDisposed) return;
      const tex = srcTex.clone();
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.needsUpdate = true;
      if (dayHdriBgTex) dayHdriBgTex.dispose();
      if (dayHdriEnvRT) dayHdriEnvRT.dispose();
      dayHdriBgTex = tex;
      disposablesTex.push(tex);
      dayHdriEnvRT = pmremGen ? pmremGen.fromEquirectangular(tex) : null;
      applyBalancedLighting();
      mediaLoaded++;
      emitProgress('HDRI Sky Dome Ready');
    })
    .catch(() => {
      if (isDisposed) return;
      mediaLoaded++;
      emitProgress('Sky Ready');
    });

  const createDryStackedLimestonePbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 1024;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    if (!cCtx || !bCtx || !rCtx) return null;

    cCtx.fillStyle = '#7c7060';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(42,42,42)';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(245,245,245)';
    rCtx.fillRect(0, 0, size, size);

    let seed = 3137;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    const stoneTones = [
      '#e7dfd0', '#ddd1bc', '#d4c5ae', '#cbb99e', '#ece4d6', '#cfc0a9',
      '#dfd3bf', '#c3b299', '#d8cab4', '#e3d9c7', '#c8b89f', '#d2c3ac',
    ];
    const rowHeights = [60, 74, 54, 68, 78, 56, 70, 62, 76, 58, 72, 66, 62, 74, 58, 36];
    let curY = 0;
    for (let r = 0; r < rowHeights.length && curY < size; r++) {
      const rh = Math.min(rowHeights[r], size - curY);
      let curX = -Math.round(((r * 97) % 210));
      while (curX < size) {
        const bw = Math.round(110 + rnd() * 190);
        const col = stoneTones[Math.floor(rnd() * stoneTones.length)];
        const bHeight = Math.round(145 + rnd() * 88);
        const rVal = Math.round(188 + rnd() * 48);
        const splitChance = rnd();

        const drawBlock = (ox: number) => {
          const x = curX + ox + 2;
          const y = curY + 2;
          const w = bw - 4;
          const h = rh - 4;
          if (x + w < 0 || x > size || w < 8 || h < 8) return;
          cCtx.fillStyle = col;
          cCtx.fillRect(x, y, w, h);

          const grad = cCtx.createLinearGradient(x, y, x, y + h);
          grad.addColorStop(0, 'rgba(255,252,246,0.34)');
          grad.addColorStop(0.14, 'rgba(255,250,242,0.06)');
          grad.addColorStop(0.82, 'rgba(78,66,52,0.08)');
          grad.addColorStop(1, 'rgba(58,48,36,0.36)');
          cCtx.fillStyle = grad;
          cCtx.fillRect(x, y, w, h);

          for (let v = 0; v < 7; v++) {
            const vy = y + 4 + rnd() * Math.max(4, h - 8);
            const vw = w * (0.35 + rnd() * 0.62);
            const vx = x + rnd() * Math.max(1, w - vw);
            cCtx.fillStyle = rnd() > 0.45 ? 'rgba(116,101,82,0.22)' : 'rgba(255,252,245,0.24)';
            cCtx.fillRect(vx, vy, vw, 1.2 + rnd() * 2.4);
          }
          if (splitChance > 0.62 && w > 80) {
            const ridgeY = y + h * (0.32 + rnd() * 0.36);
            cCtx.fillStyle = 'rgba(72,60,46,0.16)';
            cCtx.fillRect(x + 3, ridgeY, w - 6, 2.2);
            bCtx.fillStyle = `rgb(${Math.max(90, bHeight - 36)},${Math.max(90, bHeight - 36)},${Math.max(90, bHeight - 36)})`;
            bCtx.fillRect(x + 2, ridgeY, w - 4, 4);
          }

          bCtx.fillStyle = `rgb(${bHeight},${bHeight},${bHeight})`;
          bCtx.fillRect(x, y, w, h);
          bCtx.strokeStyle = 'rgb(74,74,74)';
          bCtx.lineWidth = 2.6;
          bCtx.strokeRect(x + 1, y + 1, w - 2, h - 2);

          rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
          rCtx.fillRect(x, y, w, h);
        };

        drawBlock(0);
        if (curX < 0) drawBlock(size);
        if (curX + bw > size) drawBlock(-size);
        curX += bw;
      }
      curY += rh;
    }

    for (let i = 0; i < 11000; i++) {
      const px = rnd() * size;
      const py = rnd() * size;
      cCtx.fillStyle = rnd() > 0.48 ? 'rgba(98,86,70,0.19)' : 'rgba(255,253,248,0.18)';
      cCtx.fillRect(px, py, 1.3, 1.3);
      if (i % 3 === 0) {
        const bv = rnd() > 0.5 ? 210 : 120;
        bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
        bCtx.fillRect(px, py, 1.5, 1.5);
      }
    }

    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 16;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false), roughnessMap: setup(rCv, false) };
  };

  const createVerticalCedarSlatsPbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 1024;
    const slats = 16;
    const slatW = size / slats;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    if (!cCtx || !bCtx || !rCtx) return null;

    let seed = 6791;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    const slatTones = ['#ab7445', '#9d673b', '#b57e4f', '#956137', '#a67042', '#b07a4b'];
    for (let s = 0; s < slats; s++) {
      const x0 = s * slatW;
      cCtx.fillStyle = slatTones[(s + Math.floor(rnd() * 3)) % slatTones.length];
      cCtx.fillRect(x0, 0, slatW, size);
      bCtx.fillStyle = 'rgb(180,180,180)';
      bCtx.fillRect(x0, 0, slatW, size);
      const rv = Math.round(146 + rnd() * 36);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x0, 0, slatW, size);

      for (let g = 0; g < 32; g++) {
        const gx = x0 + 3 + rnd() * (slatW - 6);
        const gw = 1.0 + rnd() * 2.8;
        cCtx.fillStyle = rnd() > 0.45 ? 'rgba(92,52,24,0.22)' : 'rgba(226,178,124,0.16)';
        cCtx.fillRect(gx, 0, gw, size);
        bCtx.fillStyle = rnd() > 0.5 ? 'rgb(156,156,156)' : 'rgb(198,198,198)';
        bCtx.fillRect(gx, 0, gw * 0.8, size);
      }
      cCtx.fillStyle = 'rgba(246,208,162,0.18)';
      cCtx.fillRect(x0 + 3, 0, 2.5, size);
      cCtx.fillStyle = '#4c2d16';
      cCtx.fillRect(x0, 0, 3.5, size);
      bCtx.fillStyle = 'rgb(34,34,34)';
      bCtx.fillRect(x0, 0, 4, size);
      rCtx.fillStyle = 'rgb(240,240,240)';
      rCtx.fillRect(x0, 0, 4, size);
    }

    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false), roughnessMap: setup(rCv, false) };
  };

  const createHonedConcretePbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 512;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    if (!cCtx || !bCtx || !rCtx) return null;

    cCtx.fillStyle = '#e4dfd6';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(138,138,138)';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(210,210,210)';
    rCtx.fillRect(0, 0, size, size);

    let seed = 2111;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 48; i++) {
      const cx = rnd() * size;
      const cy = rnd() * size;
      const rad = 32 + rnd() * 92;
      const lighter = rnd() > 0.5;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          if (cx + ox + rad < 0 || cx + ox - rad > size || cy + oy + rad < 0 || cy + oy - rad > size) continue;
          const g = cCtx.createRadialGradient(cx + ox, cy + oy, 3, cx + ox, cy + oy, rad);
          g.addColorStop(0, lighter ? 'rgba(250,247,242,0.16)' : 'rgba(176,170,158,0.14)');
          g.addColorStop(1, 'rgba(228,223,214,0)');
          cCtx.fillStyle = g;
          cCtx.fillRect(cx + ox - rad, cy + oy - rad, rad * 2, rad * 2);
        }
      }
    }
    for (let i = 0; i < 3600; i++) {
      const px = rnd() * size;
      const py = rnd() * size;
      cCtx.fillStyle = rnd() > 0.5 ? 'rgba(154,148,138,0.14)' : 'rgba(252,250,246,0.14)';
      cCtx.fillRect(px, py, 1.3, 1.3);
      if (i % 3 === 0) {
        const bv = Math.round(124 + rnd() * 28);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(px, py, 1.5, 1.5);
      }
    }
    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false), roughnessMap: setup(rCv, false) };
  };

  const dryStackedStonePbr = createDryStackedLimestonePbr();
  const verticalCedarPbr = createVerticalCedarSlatsPbr();
  const honedConcretePbr = createHonedConcretePbr();

  // Upgraded High-Definition Architectural PBR Materials — Real 1024px Dry-Stacked Limestone/Sandstone PBR!
  const limestoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: stonePbr.map,
      normalMap: stonePbr.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: stonePbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  void dryStackedStonePbr;

  const cedarMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      map: cedarPbr.map,
      normalMap: cedarPbr.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: cedarPbr.roughnessMap,
      roughness: 0.48,
      metalness: 0.04,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
      envMapIntensity: 1.05,
    }),
  );
  void verticalCedarPbr;

  // Smooth Matte Architectural Concrete with Subtle Grazing Sheen & Micro-Mottling (matched to reference render!)
  const concreteMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f7f5f0'),
      map: concretePbr.map,
      normalMap: concretePbr.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: concretePbr.roughnessMap,
      roughness: 0.72,
      metalness: 0.02,
      clearcoat: 0.14,
      clearcoatRoughness: 0.56,
      envMapIntensity: 1.05,
    }),
  );
  void honedConcretePbr;

  /** Generates a seamless 1024x1024 large-format square architectural concrete/travertine paver tile PBR set. */
  const createSquareTilePaverPbr = (): {
    map: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  } | null => {
    if (typeof document === 'undefined') return null;
    const size = 1024;
    const tiles = 2;
    const step = size / tiles;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    if (!cCtx || !bCtx || !rCtx) return null;

    let seed = 6217;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    const tileShades = ['#e2d9cb', '#d9d0c1', '#e5ddd0', '#ddd4c5'];
    for (let ty = 0; ty < tiles; ty++) {
      for (let tx = 0; tx < tiles; tx++) {
        const x0 = tx * step;
        const y0 = ty * step;
        cCtx.fillStyle = tileShades[(ty * tiles + tx) % tileShades.length];
        cCtx.fillRect(x0, y0, step, step);

        const baseR = Math.round(166 + ((ty * 2 + tx) % 4) * 9);
        rCtx.fillStyle = `rgb(${baseR},${baseR},${baseR})`;
        rCtx.fillRect(x0, y0, step, step);

        bCtx.fillStyle = 'rgb(165,165,165)';
        bCtx.fillRect(x0, y0, step, step);

        for (let m = 0; m < 18; m++) {
          const cx = x0 + 36 + rnd() * (step - 72);
          const cy = y0 + 36 + rnd() * (step - 72);
          const rad = 32 + rnd() * 96;
          const lighter = rnd() > 0.45;
          const g = cCtx.createRadialGradient(cx, cy, 4, cx, cy, rad);
          g.addColorStop(0, lighter ? 'rgba(248,243,234,0.16)' : 'rgba(156,145,129,0.14)');
          g.addColorStop(1, 'rgba(220,212,198,0)');
          cCtx.fillStyle = g;
          cCtx.fillRect(x0, y0, step, step);
        }

        for (let v = 0; v < 46; v++) {
          const vx = x0 + 6 + rnd() * (step - 12);
          const vy = y0 + 6 + rnd() * (step - 12);
          const vw = 28 + rnd() * 140;
          const vh = 1.2 + rnd() * 2.6;
          cCtx.fillStyle = rnd() > 0.5 ? 'rgba(162,150,134,0.18)' : 'rgba(248,244,236,0.16)';
          cCtx.fillRect(vx, vy, Math.min(vw, x0 + step - 6 - vx), vh);
          bCtx.fillStyle = rnd() > 0.5 ? 'rgb(138,138,138)' : 'rgb(184,184,184)';
          bCtx.fillRect(vx, vy, Math.min(vw * 0.7, x0 + step - 6 - vx), vh * 0.7);
        }
        for (let p = 0; p < 1600; p++) {
          const px = x0 + 5 + rnd() * (step - 10);
          const py = y0 + 5 + rnd() * (step - 10);
          const ps = 0.9 + rnd() * 2.1;
          cCtx.fillStyle = rnd() > 0.5 ? 'rgba(146,136,122,0.22)' : 'rgba(250,246,238,0.2)';
          cCtx.fillRect(px, py, ps, ps);
          if (p % 3 === 0) {
            const rv = Math.round(148 + rnd() * 68);
            rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
            rCtx.fillRect(px, py, ps * 1.4, ps * 1.4);
          }
        }

        cCtx.strokeStyle = 'rgba(255, 251, 245, 0.35)';
        cCtx.lineWidth = 3;
        cCtx.strokeRect(x0 + 5, y0 + 5, step - 10, step - 10);
        bCtx.strokeStyle = 'rgb(206,206,206)';
        bCtx.lineWidth = 3;
        bCtx.strokeRect(x0 + 5, y0 + 5, step - 10, step - 10);
      }
    }

    const drawGrout = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      for (let i = 0; i <= tiles; i++) {
        const pos = i * step;
        ctx.beginPath();
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, pos);
        ctx.lineTo(size, pos);
        ctx.stroke();
      }
    };
    drawGrout(cCtx, '#8c8376', 7);
    drawGrout(cCtx, '#736b60', 3.5);
    drawGrout(bCtx, 'rgb(34,34,34)', 7);
    drawGrout(rCtx, 'rgb(245,245,245)', 7);

    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      disposablesTex.push(t);
      return t;
    };
    return {
      map: setup(cCv, true),
      bumpMap: setup(bCv, false),
      roughnessMap: setup(rCv, false),
    };
  };

  const squarePaverPbr = createSquareTilePaverPbr();

  const travertineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      ...(squarePaverPbr
        ? {
            map: squarePaverPbr.map,
            bumpMap: squarePaverPbr.bumpMap,
            bumpScale: 0.032,
            roughnessMap: squarePaverPbr.roughnessMap,
          }
        : {
            map: travertinePbr.map,
            normalMap: travertinePbr.normalMap,
            normalScale: new THREE.Vector2(0.5, 0.5),
            roughnessMap: travertinePbr.roughnessMap,
          }),
      roughness: 0.84,
      metalness: 0.03,
    }),
  );

  // Reflective Interior Porcelain Tiles: Darker Charcoal-Slate for ALL Bedrooms, Polished White Marble-Porcelain for Living/Atrium/Kitchen!
  const bedroomTileMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#474c54'),
      ...(squarePaverPbr ? { map: squarePaverPbr.map, bumpMap: squarePaverPbr.bumpMap, bumpScale: 0.012 } : {}),
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.88,
      clearcoatRoughness: 0.09,
      reflectivity: 0.95,
      envMapIntensity: 1.75,
    }),
  );

  const interiorWhiteTileMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#fbfaf7'),
      ...(squarePaverPbr ? { map: squarePaverPbr.map, bumpMap: squarePaverPbr.bumpMap, bumpScale: 0.01 } : {}),
      roughness: 0.12,
      metalness: 0.05,
      clearcoat: 0.92,
      clearcoatRoughness: 0.07,
      reflectivity: 0.98,
      envMapIntensity: 1.85,
    }),
  );

  /** Generates a seamless 512x512 brushed / matte powder-coated black architectural metal roughness & micro-grain bump map. */
  const createBrushedMetalPbr = (): { roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 512;
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    if (!rCtx || !bCtx) return null;

    rCtx.fillStyle = 'rgb(108,108,108)';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);

    let seed = 4099;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    for (let i = 0; i < 42; i++) {
      const cx = rnd() * size;
      const cy = rnd() * size;
      const rw = 44 + rnd() * 140;
      const rh = 12 + rnd() * 34;
      const val = Math.round(78 + rnd() * 68);
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          if (cx + ox + rw < 0 || cx + ox - rw > size || cy + oy + rh < 0 || cy + oy - rh > size) continue;
          const g = rCtx.createRadialGradient(cx + ox, cy + oy, 2, cx + ox, cy + oy, rw);
          g.addColorStop(0, `rgba(${val},${val},${val},0.22)`);
          g.addColorStop(1, `rgba(${val},${val},${val},0)`);
          rCtx.fillStyle = g;
          rCtx.fillRect(cx + ox - rw, cy + oy - rh, rw * 2, rh * 2);
        }
      }
    }

    for (let i = 0; i < 1800; i++) {
      const y = rnd() * size;
      const x = rnd() * size;
      const len = 24 + rnd() * 110;
      const rVal = Math.round(70 + rnd() * 88);
      const bVal = Math.round(104 + rnd() * 48);
      rCtx.fillStyle = `rgba(${rVal},${rVal},${rVal},0.34)`;
      bCtx.fillStyle = `rgba(${bVal},${bVal},${bVal},0.28)`;
      rCtx.fillRect(x, y, len, 1.2);
      bCtx.fillRect(x, y, len, 1.0);
      if (x + len > size) {
        rCtx.fillRect(x - size, y, len, 1.2);
        bCtx.fillRect(x - size, y, len, 1.0);
      }
    }

    for (let i = 0; i < 4500; i++) {
      const px = rnd() * size;
      const py = rnd() * size;
      const v = rnd() > 0.5 ? 148 : 82;
      rCtx.fillStyle = `rgba(${v},${v},${v},0.24)`;
      rCtx.fillRect(px, py, 1.6, 1.6);
      const bv = rnd() > 0.5 ? 156 : 100;
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
      bCtx.fillRect(px, py, 1.4, 1.4);
    }

    const setup = (cv: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      disposablesTex.push(t);
      return t;
    };
    return { roughnessMap: setup(rCv), bumpMap: setup(bCv) };
  };

  /** Generates a seamless 1024x1024 ultra-crisp lush manicured estate grass PBR set matching the ortho references. */
  const createEstateGrassPbr = (): {
    map: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  } | null => {
    if (typeof document === 'undefined') return null;
    const size = 1024;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    if (!cCtx || !bCtx || !rCtx) return null;

    cCtx.fillStyle = '#5a7836';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(116,116,116)';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(226,226,226)';
    rCtx.fillRect(0, 0, size, size);

    for (let s = 0; s < 4; s++) {
      const sx0 = s * (size / 4);
      cCtx.fillStyle = s % 2 === 0 ? 'rgba(144, 174, 88, 0.09)' : 'rgba(48, 72, 26, 0.08)';
      cCtx.fillRect(sx0, 0, size / 4, size);
      rCtx.fillStyle = s % 2 === 0 ? 'rgba(208,208,208,0.18)' : 'rgba(244,244,244,0.18)';
      rCtx.fillRect(sx0, 0, size / 4, size);
    }

    let seed = 9187;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    const patchColors = [
      'rgba(136, 166, 78, 0.22)',
      'rgba(74, 106, 42, 0.22)',
      'rgba(108, 140, 62, 0.19)',
      'rgba(58, 84, 32, 0.18)',
      'rgba(154, 176, 94, 0.14)',
    ];
    for (let i = 0; i < 110; i++) {
      const cx = rnd() * size;
      const cy = rnd() * size;
      const rad = 38 + rnd() * 115;
      const col = patchColors[Math.floor(rnd() * patchColors.length)];
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          if (cx + ox + rad < 0 || cx + ox - rad > size || cy + oy + rad < 0 || cy + oy - rad > size) continue;
          const g = cCtx.createRadialGradient(cx + ox, cy + oy, 4, cx + ox, cy + oy, rad);
          g.addColorStop(0, col);
          g.addColorStop(1, 'rgba(90,120,54,0)');
          cCtx.fillStyle = g;
          cCtx.beginPath();
          cCtx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
          cCtx.fill();
        }
      }
    }

    for (let i = 0; i < 12000; i++) {
      const px = rnd() * size;
      const py = rnd() * size;
      const r = 1.0 + rnd() * 2.2;
      cCtx.fillStyle = rnd() > 0.35 ? 'rgba(44, 62, 24, 0.36)' : 'rgba(84, 72, 46, 0.22)';
      cCtx.fillRect(px, py, r, r);
      bCtx.fillStyle = 'rgb(74,74,74)';
      bCtx.fillRect(px, py, r, r);
    }

    const bladePalette = [
      '#3c5522',
      '#486429',
      '#547332',
      '#61823b',
      '#6f9145',
      '#7ea050',
      '#8ead5b',
      '#9ab668',
    ];
    for (let i = 0; i < 36000; i++) {
      const bx = rnd() * size;
      const by = rnd() * size;
      const ang = (rnd() - 0.5) * Math.PI * 2;
      const len = 3.5 + rnd() * 7.8;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      const w = 0.75 + rnd() * 1.15;
      const col = bladePalette[Math.floor(rnd() * bladePalette.length)];
      const bv = Math.round(108 + rnd() * 136);
      const rv = Math.round(192 + rnd() * 56);

      const drawStroke = (ox: number, oy: number) => {
        cCtx.strokeStyle = col;
        cCtx.lineWidth = w;
        cCtx.beginPath();
        cCtx.moveTo(bx + ox, by + oy);
        cCtx.lineTo(bx + ox + dx, by + oy + dy);
        cCtx.stroke();

        if (i % 2 === 0) {
          bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
          bCtx.lineWidth = w;
          bCtx.beginPath();
          bCtx.moveTo(bx + ox, by + oy);
          bCtx.lineTo(bx + ox + dx, by + oy + dy);
          bCtx.stroke();
        }
        if (i % 4 === 0) {
          rCtx.strokeStyle = `rgb(${rv},${rv},${rv})`;
          rCtx.lineWidth = w;
          rCtx.beginPath();
          rCtx.moveTo(bx + ox, by + oy);
          rCtx.lineTo(bx + ox + dx, by + oy + dy);
          rCtx.stroke();
        }
      };

      drawStroke(0, 0);
      if (bx < 14) drawStroke(size, 0);
      else if (bx > size - 14) drawStroke(-size, 0);
      if (by < 14) drawStroke(0, size);
      else if (by > size - 14) drawStroke(0, -size);
    }

    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      disposablesTex.push(t);
      return t;
    };
    return {
      map: setup(cCv, true),
      bumpMap: setup(bCv, false),
      roughnessMap: setup(rCv, false),
    };
  };

  const brushedMetalPbr = createBrushedMetalPbr();
  const estateGrassPbr = createEstateGrassPbr();

  const charcoalMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#424750'),
      ...(brushedMetalPbr
        ? {
            roughnessMap: brushedMetalPbr.roughnessMap,
            bumpMap: brushedMetalPbr.bumpMap,
            bumpScale: 0.009,
          }
        : {
            map: charcoalPbr.map,
            normalMap: charcoalPbr.normalMap,
            normalScale: new THREE.Vector2(0.42, 0.42),
            roughnessMap: charcoalPbr.roughnessMap,
          }),
      roughness: 0.92,
      metalness: 0.64,
      clearcoat: 0.34,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.85,
    }),
  );

  // Ultra-lightweight 256x256 procedural architectural glass micro-roughness texture (subtle realistic streaks & micro-imperfections, 0 extra draw calls!)
  const createGlassRoughnessTex = (): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = 'rgb(11,11,11)';
    ctx.fillRect(0, 0, 256, 256);
    let gs = 7919;
    const gRnd = () => {
      gs = (gs * 16807) % 2147483647;
      return gs / 2147483647;
    };
    // Subtle vertical architectural wiping/weathering micro-streaks + soft smudges
    for (let i = 0; i < 140; i++) {
      const x = gRnd() * 256;
      const y = gRnd() * 256;
      const w = 1 + gRnd() * 4;
      const h = 18 + gRnd() * 72;
      const v = Math.round(14 + gRnd() * 20);
      ctx.fillStyle = `rgba(${v},${v},${v},0.32)`;
      ctx.fillRect(x, y, w, h);
    }
    for (let i = 0; i < 45; i++) {
      const x = gRnd() * 256;
      const y = gRnd() * 256;
      const r = 10 + gRnd() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.round(18 + gRnd() * 18);
      g.addColorStop(0, `rgba(${v},${v},${v},0.28)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    disposablesTex.push(t);
    return t;
  };
  const glassRoughnessTex = createGlassRoughnessTex();

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#90aec0'),
      roughness: glassRoughnessTex ? 1.0 : 0.03,
      ...(glassRoughnessTex ? { roughnessMap: glassRoughnessTex } : {}),
      metalness: 0.54,
      transparent: true,
      opacity: 0.44,
      ior: 1.52,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.035,
      ...(glassRoughnessTex ? { clearcoatRoughnessMap: glassRoughnessTex } : {}),
      envMapIntensity: 2.85,
      side: THREE.DoubleSide,
    }),
  );

  // Dedicated Matte/Satin Black Anodized Architectural Metal PBR for Balcony Railings & Balustrades
  const balconyRailMetalMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#16181c'),
      ...(brushedMetalPbr
        ? {
            roughnessMap: brushedMetalPbr.roughnessMap,
            bumpMap: brushedMetalPbr.bumpMap,
            bumpScale: 0.011,
          }
        : {
            map: charcoalPbr.map,
            normalMap: charcoalPbr.normalMap,
            normalScale: new THREE.Vector2(0.45, 0.45),
            roughnessMap: charcoalPbr.roughnessMap,
          }),
      roughness: 0.48,
      metalness: 0.84,
      clearcoat: 0.32,
      clearcoatRoughness: 0.26,
      envMapIntensity: 1.95,
    }),
  );

  // Acid-Etched Frosted Architectural Safety Glass Micro-Grain PBR (256x256 sandblasted satin translucency!)
  const createFrostedGlassPbr = (): { roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 256;
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    if (!rCtx || !bCtx) return null;
    const rImg = rCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    let fs = 9187;
    const fRnd = () => {
      fs = (fs * 16807) % 2147483647;
      return fs / 2147483647;
    };
    for (let i = 0; i < size * size; i++) {
      const n = fRnd();
      const rv = Math.round(136 + n * 48); // frosted roughness 0.53..0.72
      const bv = Math.round(112 + n * 32); // fine etched micro-sparkle
      const idx = i * 4;
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
    rCtx.putImageData(rImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    const setup = (cv: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(6, 3);
      disposablesTex.push(t);
      return t;
    };
    return { roughnessMap: setup(rCv), bumpMap: setup(bCv) };
  };
  const frostedGlassPbr = createFrostedGlassPbr();

  const balconyGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#dfe8ee'),
      roughness: frostedGlassPbr ? 1.0 : 0.62,
      ...(frostedGlassPbr
        ? {
            roughnessMap: frostedGlassPbr.roughnessMap,
            bumpMap: frostedGlassPbr.bumpMap,
            bumpScale: 0.004,
          }
        : {}),
      metalness: 0.05,
      transparent: true,
      opacity: 0.64,
      ior: 1.52,
      reflectivity: 0.85,
      clearcoat: 0.42,
      clearcoatRoughness: 0.34,
      envMapIntensity: 1.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const poolWaterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#9ce0ee'),
      map: poolPbr.map,
      normalMap: poolPbr.normalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughness: 0.06,
      metalness: 0.08,
      transparent: true,
      opacity: 0.84,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      envMapIntensity: 2.1,
    }),
  );

  const lawnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      ...(estateGrassPbr
        ? {
            map: estateGrassPbr.map,
            bumpMap: estateGrassPbr.bumpMap,
            bumpScale: 0.052,
            roughnessMap: estateGrassPbr.roughnessMap,
          }
        : {
            map: lawnPbr.map,
            normalMap: lawnPbr.normalMap,
            normalScale: new THREE.Vector2(0.55, 0.55),
            roughnessMap: lawnPbr.roughnessMap,
          }),
      roughness: 0.94,
      metalness: 0.0,
    }),
  );

  const createWovenFabricPbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 512;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    if (!cCtx || !bCtx) return null;
    cCtx.fillStyle = '#e5ddd0';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      cCtx.fillStyle = y % 8 === 0 ? 'rgba(175,164,146,0.22)' : 'rgba(255,252,245,0.22)';
      cCtx.fillRect(0, y, size, 2);
      bCtx.fillStyle = y % 8 === 0 ? 'rgb(154,154,154)' : 'rgb(106,106,106)';
      bCtx.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 4) {
      cCtx.fillStyle = x % 8 === 0 ? 'rgba(168,156,138,0.20)' : 'rgba(252,248,240,0.18)';
      cCtx.fillRect(x, 0, 2, size);
      bCtx.fillStyle = x % 8 === 0 ? 'rgb(160,160,160)' : 'rgb(102,102,102)';
      bCtx.fillRect(x, 0, 2, size);
    }
    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(3, 3);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false) };
  };

  const createWoodGrainPbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 512;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    if (!cCtx || !bCtx) return null;
    cCtx.fillStyle = '#b48554';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);
    let seed = 5531;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 420; i++) {
      const y = rnd() * size;
      const h = 1 + rnd() * 3.5;
      const dark = rnd() > 0.48;
      cCtx.fillStyle = dark ? 'rgba(118, 76, 38, 0.24)' : 'rgba(218, 178, 128, 0.18)';
      cCtx.fillRect(0, y, size, h);
      bCtx.fillStyle = dark ? 'rgb(104,104,104)' : 'rgb(154,154,154)';
      bCtx.fillRect(0, y, size, h * 0.8);
    }
    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false) };
  };

  const fabricPbr = createWovenFabricPbr();
  const woodGrainPbr = createWoodGrainPbr();

  const interiorWallMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ede4d5', roughness: 0.86 }));
  const warmFabricMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f2ece1',
      ...(fabricPbr ? { map: fabricPbr.map, bumpMap: fabricPbr.bumpMap, bumpScale: 0.015 } : {}),
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const accentPillowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#b89f82',
      ...(fabricPbr ? { map: fabricPbr.map, bumpMap: fabricPbr.bumpMap, bumpScale: 0.016 } : {}),
      roughness: 0.9,
    }),
  );
  const ceramicPotMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#dcd5c9',
      ...(fabricPbr ? { bumpMap: fabricPbr.bumpMap, bumpScale: 0.008 } : {}),
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cda868',
      roughness: 0.28,
      metalness: 0.84,
    }),
  );
  const createPleatedCurtainPbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 512;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    if (!cCtx || !bCtx) return null;
    // Soft vertical sheer-linen drapery folds (6 sinusoidal pleats + fine organic linen weave — 0 extra triangles!)
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pleat = Math.sin(u * Math.PI * 12) * 0.5 + 0.5;
      const micro = Math.sin(u * Math.PI * 24 + 0.6) * 0.14;
      const shade = Math.max(0, Math.min(1, pleat * 0.85 + micro + 0.08));
      const r = Math.round(202 + shade * 50);
      const g = Math.round(196 + shade * 49);
      const b = Math.round(186 + shade * 47);
      cCtx.fillStyle = `rgb(${r},${g},${b})`;
      cCtx.fillRect(x, 0, 1, size);
      const bv = Math.round(35 + shade * 210);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, 0, 1, size);
    }
    // Delicate horizontal sheer linen cross-weave threads
    for (let y = 0; y < size; y += 3) {
      cCtx.fillStyle = y % 6 === 0 ? 'rgba(255,253,248,0.16)' : 'rgba(155,148,136,0.10)';
      cCtx.fillRect(0, y, size, 1);
    }
    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false) };
  };
  const pleatedCurtainPbr = createPleatedCurtainPbr();
  const curtainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f8f4ed',
      ...(pleatedCurtainPbr ? { map: pleatedCurtainPbr.map, bumpMap: pleatedCurtainPbr.bumpMap, bumpScale: 0.048 } : {}),
      roughness: 0.92,
      metalness: 0.0,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    }),
  );
  const warmOakMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#c29362',
      ...(woodGrainPbr ? { map: woodGrainPbr.map, bumpMap: woodGrainPbr.bumpMap, bumpScale: 0.014 } : {}),
      roughness: 0.56,
      metalness: 0.04,
    }),
  );
  const soilPlinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: soilPbr.map,
      normalMap: soilPbr.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: soilPbr.roughnessMap,
      roughness: 0.94,
      metalness: 0.01,
    }),
  );
  const poolBasinMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2b6f82', roughness: 0.45 }));
  const createGarageDoorWoodPbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 1024;
    const panels = 5;
    const panelH = size / panels;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    if (!cCtx || !bCtx || !rCtx) return null;

    let seed = 8841;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    const panelTones = ['#6b4226', '#75492b', '#633c22', '#7d4f30', '#6d4428'];
    for (let p = 0; p < panels; p++) {
      const y0 = Math.round(p * panelH);
      const ph = Math.ceil(panelH);
      cCtx.fillStyle = panelTones[p % panelTones.length];
      cCtx.fillRect(0, y0, size, ph);
      bCtx.fillStyle = 'rgb(184,184,184)';
      bCtx.fillRect(0, y0, size, ph);
      const rv = Math.round(132 + rnd() * 28);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y0, size, ph);

      for (let g = 0; g < 68; g++) {
        const gy = y0 + 5 + rnd() * (ph - 10);
        const gh = 1.0 + rnd() * 2.8;
        cCtx.fillStyle = rnd() > 0.45 ? 'rgba(42,22,10,0.28)' : 'rgba(182,126,78,0.16)';
        cCtx.fillRect(0, gy, size, gh);
        bCtx.fillStyle = rnd() > 0.5 ? 'rgb(162,162,162)' : 'rgb(202,202,202)';
        bCtx.fillRect(0, gy, size, gh * 0.75);
      }
      cCtx.fillStyle = 'rgba(224,172,122,0.18)';
      cCtx.fillRect(0, y0 + 4, size, 3);
      cCtx.fillStyle = '#2d1a0d';
      cCtx.fillRect(0, y0, size, 4.5);
      bCtx.fillStyle = 'rgb(30,30,30)';
      bCtx.fillRect(0, y0, size, 5);
      rCtx.fillStyle = 'rgb(235,235,235)';
      rCtx.fillRect(0, y0, size, 5);
    }

    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 16;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false), roughnessMap: setup(rCv, false) };
  };
  const garageDoorWoodPbr = createGarageDoorWoodPbr();
  const garageDoorWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      ...(garageDoorWoodPbr
        ? {
            map: garageDoorWoodPbr.map,
            bumpMap: garageDoorWoodPbr.bumpMap,
            bumpScale: 0.022,
            roughnessMap: garageDoorWoodPbr.roughnessMap,
          }
        : { color: '#6b4226' }),
      roughness: 0.54,
      metalness: 0.06,
      envMapIntensity: 0.95,
    }),
  );

  const soffitLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff9e8',
      emissive: '#ffdc96',
      emissiveIntensity: 3.8,
      roughness: 0.12,
      metalness: 0.0,
      toneMapped: false,
    }),
  );
  soffitLedMatRef = soffitLedMat;

  const zoneMatMap: Record<MaterialZoneId, THREE.MeshStandardMaterial> = {
    terrace: travertineMat,
    'stone-piers': limestoneMat,
    'timber-soffit': cedarMat,
    'facade-plaster': concreteMat,
    'metal-frames': charcoalMat,
  };

  const zoneMeshes = new Map<MaterialZoneId, THREE.Mesh[]>();
  const bimMeshGroups = new Map<string, THREE.Mesh[]>();
  const bimHitTargets: THREE.Object3D[] = [];
  const doors: InteractiveDoorController[] = [];
  const doorHitTargets: THREE.Object3D[] = [];

  const H = 3.1;
  const tileScaleFor = (mat: THREE.Material): [number, number] => {
    if (mat === limestoneMat) return [2.4, 1.9];
    if (mat === cedarMat) return [1.9, 2.8];
    if (mat === garageDoorWoodMat) return [2.06, 2.26];
    if (mat === concreteMat) return [2.8, 2.8];
    if (mat === travertineMat || mat === bedroomTileMat) return [1.25, 1.25];
    if (mat === interiorWhiteTileMat) return [0.95, 0.95];
    if (mat === charcoalMat) return [1.6, 1.6];
    if (mat === lawnMat) return [4.6, 4.6];
    if (mat === curtainMat) return [0.42, 2.8];
    if (mat === poolWaterMat) return [3.2, 2.4];
    return [2.0, 2.0];
  };

  const zoneForMat = (mat: THREE.Material): MaterialZoneId | undefined => {
    if (mat === travertineMat) return 'terrace';
    if (mat === limestoneMat) return 'stone-piers';
    if (mat === cedarMat || mat === garageDoorWoodMat) return 'timber-soffit';
    if (mat === concreteMat) return 'facade-plaster';
    if (mat === charcoalMat || mat === balconyRailMetalMat) return 'metal-frames';
    return undefined;
  };

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    opts?: { bimId?: string; castShadow?: boolean },
  ) => {
    const [tw, th] = tileScaleFor(mat);
    const geo = trackGeo(makeBoxGeoWorldUV(w, h, d, tw, th));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = opts?.castShadow ?? (mat !== glassMat && mat !== balconyGlassMat && mat !== poolWaterMat);
    mesh.receiveShadow = true;
    const zId = zoneForMat(mat);
    if (zId) {
      mesh.userData.zoneId = zId;
      const arr = zoneMeshes.get(zId) ?? [];
      arr.push(mesh);
      zoneMeshes.set(zId, arr);
    }
    if (opts?.bimId) {
      mesh.userData.bimId = opts.bimId;
      bimHitTargets.push(mesh);
      const arr = bimMeshGroups.get(opts.bimId) ?? [];
      arr.push(mesh);
      bimMeshGroups.set(opts.bimId, arr);
    }
    parent.add(mesh);
    return mesh;
  };

  const addGlazedBay = (
    parent: THREE.Object3D,
    opts: {
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      bays: number;
      axis?: 'x' | 'z';
      bimId?: string;
      doorId?: string;
      doorLabel?: string;
      slidingCenter?: boolean;
      curtains?: boolean;
    },
  ) => {
    const { x, y, z, w, h, bays, axis = 'x', bimId, doorId, doorLabel, slidingCenter, curtains } = opts;
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    if (axis === 'z') grp.rotation.y = Math.PI / 2;
    parent.add(grp);

    const frameT = 0.065;
    const frameD = 0.095;
    addBox(grp, w, frameT, frameD, 0, h - frameT / 2, 0, charcoalMat, { bimId });
    addBox(grp, w, frameT, frameD, 0, frameT / 2, 0, charcoalMat, { bimId });
    addBox(grp, frameT, h, frameD, -w / 2 + frameT / 2, h / 2, 0, charcoalMat, { bimId });
    addBox(grp, frameT, h, frameD, w / 2 - frameT / 2, h / 2, 0, charcoalMat, { bimId });

    const bayW = w / bays;
    for (let i = 1; i < bays; i++) {
      addBox(grp, 0.048, h, frameD * 0.85, -w / 2 + i * bayW, h / 2, 0, charcoalMat, { bimId });
    }

    if (slidingCenter && doorId) {
      for (let i = 0; i < bays; i++) {
        const cx = -w / 2 + (i + 0.5) * bayW;
        const isCenter = i === Math.floor(bays / 2) || (bays >= 4 && i === Math.floor(bays / 2) - 1);
        if (!isCenter) addBox(grp, bayW - 0.05, h - 0.12, 0.022, cx, h / 2, 0, glassMat, { bimId, castShadow: false });
      }
      const sliderPivot = new THREE.Group();
      const slideSpan = bays >= 4 ? bayW * 2 : bayW;
      const slideCenterX = bays >= 4 ? 0 : -w / 2 + (Math.floor(bays / 2) + 0.5) * bayW;
      sliderPivot.position.set(slideCenterX, 0, 0.025);
      grp.add(sliderPivot);

      const pane = addBox(sliderPivot, slideSpan - 0.06, h - 0.14, 0.026, 0, h / 2, 0, glassMat, { bimId, castShadow: false });
      addBox(sliderPivot, slideSpan - 0.04, 0.045, 0.055, 0, h - 0.07, 0, charcoalMat, { bimId });
      addBox(sliderPivot, slideSpan - 0.04, 0.045, 0.055, 0, 0.07, 0, charcoalMat, { bimId });
      addBox(sliderPivot, 0.045, h - 0.12, 0.055, -slideSpan / 2 + 0.03, h / 2, 0, charcoalMat, { bimId });
      addBox(sliderPivot, 0.045, h - 0.12, 0.055, slideSpan / 2 - 0.03, h / 2, 0, charcoalMat, { bimId });
      addBox(sliderPivot, 0.025, 0.55, 0.08, 0.06, 1.1, 0.04, charcoalMat, { bimId });

      pane.userData.doorId = doorId;
      pane.userData.doorLabel = doorLabel ?? 'Sliding Glass Door';
      doorHitTargets.push(pane);

      const baseX = slideCenterX;
      const ctrl: InteractiveDoorController = {
        id: doorId,
        label: doorLabel ?? 'Sliding Glass Door',
        kind: 'sliding',
        isOpen: false,
        progress: 0,
        target: 0,
        worldPos: [x, y + 1.0, z],
        autoRadius: 3.1,
        updateAnimation(dt) {
          const diff = ctrl.target - ctrl.progress;
          if (Math.abs(diff) < 0.002) {
            ctrl.progress = ctrl.target;
            sliderPivot.position.x = baseX + ctrl.progress * bayW * 0.82;
            return false;
          }
          ctrl.progress += diff * Math.min(1, dt * 6.5);
          sliderPivot.position.x = baseX + ctrl.progress * bayW * 0.82;
          return true;
        },
      };
      doors.push(ctrl);
    } else {
      addBox(grp, w - 0.08, h - 0.12, 0.022, 0, h / 2, 0, glassMat, { bimId, castShadow: false });
    }

    if (curtains) {
      const curtainZ = z < 0 ? 0.18 : -0.18;
      const drapeW = Math.max(0.42, Math.min(0.62, w * 0.18));
      addBox(grp, drapeW, h - 0.12, 0.06, -w / 2 + drapeW / 2 + 0.06, h / 2, curtainZ, curtainMat, { castShadow: false });
      addBox(grp, drapeW, h - 0.12, 0.06, w / 2 - drapeW / 2 - 0.06, h / 2, curtainZ, curtainMat, { castShadow: false });
    }
  };

  const createLeafSprayTexture = (tintShift: 'mid' | 'sun' | 'deep'): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(72, 56, 40, 0.72)';
    ctx.lineWidth = 2.2;
    let seed = tintShift === 'sun' ? 419 : tintShift === 'deep' ? 887 : 173;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let b = 0; b < 7; b++) {
      const ang = (b / 7) * Math.PI * 2 + rnd() * 0.4;
      const len = 58 + rnd() * 44;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.quadraticCurveTo(
        128 + Math.cos(ang + 0.25) * len * 0.5,
        128 + Math.sin(ang + 0.25) * len * 0.5,
        128 + Math.cos(ang) * len,
        128 + Math.sin(ang) * len,
      );
      ctx.stroke();
    }

    const paletteSet =
      tintShift === 'sun'
        ? ['#7e9a4e', '#69853f', '#577333', '#8ca45a', '#48622a']
        : tintShift === 'deep'
          ? ['#395324', '#46632d', '#2e451d', '#547036', '#3d5827']
          : ['#567435', '#688442', '#425e29', '#75904c', '#4b682f'];

    for (let i = 0; i < 155; i++) {
      const rDist = Math.pow(rnd(), 0.62) * 102;
      const theta = rnd() * Math.PI * 2;
      const lx = 128 + Math.cos(theta) * rDist;
      const ly = 128 + Math.sin(theta) * rDist;
      const lw = 7 + rnd() * 11;
      const lh = 4 + rnd() * 5.5;
      const rot = theta + (rnd() - 0.5) * 1.4;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = paletteSet[Math.floor(rnd() * paletteSet.length)];
      ctx.beginPath();
      ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    disposablesTex.push(tex);
    return tex;
  };

  const leafTexMid = createLeafSprayTexture('mid');
  const leafTexSun = createLeafSprayTexture('sun');
  const leafTexDeep = createLeafSprayTexture('deep');

  const leafCardMats = [leafTexMid, leafTexSun, leafTexDeep].map((tex, idx) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: idx === 1 ? '#ffffff' : idx === 2 ? '#e2ebd8' : '#f4f8ee',
        ...(tex ? { map: tex, alphaTest: 0.42 } : {}),
        roughness: 0.84,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    ),
  );
  const sharedLeafCardGeo = trackGeo(new THREE.PlaneGeometry(1, 1));

  // Triple-A Camera-Facing Photographic Billboard Tree Assets (matched 1:1 to ortho references, defringed RGBA!)
  const loadBillboardTreeTex = (filename: string): THREE.Texture =>
    loadTrackedTex(`/assets/textures/courtyard-villa/${filename}`, 'Loading Foliage Assets...', (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
    });
  const treeTexTall = loadBillboardTreeTex('tree-estate-tall.png');
  const treeTexWide = loadBillboardTreeTex('tree-estate-wide.png');
  const treeTexOlive = loadBillboardTreeTex('tree-estate-olive.png');
  const treeTexOak = loadBillboardTreeTex('tree-estate-oak.png');
  const shrubTexCluster = loadBillboardTreeTex('shrub-estate-cluster.png');
  const groundCoverTex = loadBillboardTreeTex('groundcover-estate.png');
  const veldGrassTex = loadBillboardTreeTex('veldgrass-estate.png');
  const palmTexPotted = loadBillboardTreeTex('potted-palm-plant.png');
  void leafCardMats;
  void sharedLeafCardGeo;

  const createTreeShadowDiscTex = (): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(20, 30, 14, 0.42)');
    g.addColorStop(0.55, 'rgba(24, 34, 16, 0.24)');
    g.addColorStop(1, 'rgba(24, 34, 16, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv);
    disposablesTex.push(t);
    return t;
  };
  const treeShadowTex = createTreeShadowDiscTex();
  const treeShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      ...(treeShadowTex ? { map: treeShadowTex } : { color: '#1b2612' }),
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    }),
  );

  const BAYER_DITHER_FRAG = `
if (vBillboardFade < 0.999) {
  if (vBillboardFade <= 0.002) discard;
  vec2 p4 = mod(floor(gl_FragCoord.xy), 4.0);
  int idx = int(p4.y) * 4 + int(p4.x);
  float thresh = 0.0;
  if (idx == 0) thresh = 0.0625; else if (idx == 1) thresh = 0.5625; else if (idx == 2) thresh = 0.1875; else if (idx == 3) thresh = 0.6875;
  else if (idx == 4) thresh = 0.8125; else if (idx == 5) thresh = 0.3125; else if (idx == 6) thresh = 0.9375; else if (idx == 7) thresh = 0.4375;
  else if (idx == 8) thresh = 0.2500; else if (idx == 9) thresh = 0.7500; else if (idx == 10) thresh = 0.1250; else if (idx == 11) thresh = 0.6250;
  else if (idx == 12) thresh = 1.0000; else if (idx == 13) thresh = 0.5000; else if (idx == 14) thresh = 0.8750; else thresh = 0.3750;
  if (vBillboardFade < thresh) discard;
}`;

  // Zero-FPS-cost Ground-Base Blending Fragment Snippet (contact AO root darkening + warm earth tint blend at bottom 22% of every foliage billboard!)
  const GROUND_BASE_BLEND_FRAG = `
float bbBaseGrad = smoothstep(0.0, 0.22, vBaseY);
vec3 bbGroundTone = vec3(0.35, 0.32, 0.22);
diffuseColor.rgb = mix(bbGroundTone, diffuseColor.rgb, mix(0.48, 1.0, bbBaseGrad));
diffuseColor.rgb *= mix(0.68, 1.0, bbBaseGrad);`;

  const applyBillboardFoliageShader = (
    mat: THREE.MeshStandardMaterial,
    opts: { instanced: boolean; ditherFade: boolean; nearDist?: number; farDist?: number },
  ) => {
    const nearD = (opts.nearDist ?? 2.0).toFixed(2);
    const farD = (opts.farDist ?? 6.5).toFixed(2);
    const cacheKey = `bb2-${opts.instanced ? 'inst' : 'mesh'}-${opts.ditherFade ? `fade-${nearD}-${farD}` : 'solid'}`;
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      if (opts.instanced) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nvarying float vBillboardFade;\nvarying float vBaseY;`)
          .replace(
            '#include <beginnormal_vertex>',
            `vBaseY = uv.y;
#ifdef USE_INSTANCING
vec3 bbCenter = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
vec3 bbToCam = cameraPosition - bbCenter;
bbToCam.y = 0.0;
float bbDist = length(bbToCam);
vec3 bbFwd = bbDist > 0.0001 ? bbToCam / bbDist : vec3(0.0, 0.0, 1.0);
vec3 bbRight = vec3(bbFwd.z, 0.0, -bbFwd.x);
float bbW = length(instanceMatrix[0].xyz);
float bbH = length(instanceMatrix[1].xyz);
vec3 bbWorldPos = bbCenter + bbRight * (position.x * bbW) + vec3(0.0, position.y * bbH, 0.0);
vBillboardFade = ${opts.ditherFade ? `smoothstep(${nearD}, ${farD}, bbDist)` : '1.0'};
#else
vBillboardFade = 1.0;
#endif
#include <beginnormal_vertex>`,
          )
          .replace(
            '#include <defaultnormal_vertex>',
            `#ifdef USE_INSTANCING
vec3 bbNormalWorld = normalize(bbFwd * 0.82 + vec3(0.0, 0.57, 0.0));
vec3 transformedNormal = normalize((viewMatrix * vec4(bbNormalWorld, 0.0)).xyz);
#else
#include <defaultnormal_vertex>
#endif`,
          )
          .replace(
            '#include <project_vertex>',
            `#ifdef USE_INSTANCING
vec4 mvPosition = viewMatrix * vec4(bbWorldPos, 1.0);
gl_Position = projectionMatrix * mvPosition;
#else
#include <project_vertex>
#endif`,
          )
          .replace(
            '#include <worldpos_vertex>',
            `#ifdef USE_INSTANCING
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
vec4 worldPosition = vec4(bbWorldPos, 1.0);
#endif
#else
#include <worldpos_vertex>
#endif`,
          );
      } else {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nvarying float vBillboardFade;\nvarying float vBaseY;`)
          .replace(
            '#include <beginnormal_vertex>',
            `vBaseY = uv.y;
${
  opts.ditherFade
    ? `vec3 bbCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
float bbDist = length(cameraPosition.xz - bbCenter.xz);
vBillboardFade = smoothstep(${nearD}, ${farD}, bbDist);`
    : 'vBillboardFade = 1.0;'
}
#include <beginnormal_vertex>`,
          );
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vBillboardFade;\nvarying float vBaseY;`)
        .replace(
          '#include <alphatest_fragment>',
          `#include <alphatest_fragment>\n${GROUND_BASE_BLEND_FRAG}${opts.ditherFade ? `\n${BAYER_DITHER_FRAG}` : ''}`,
        );
    };
  };

  type BillboardFadeTier = { solid: THREE.MeshStandardMaterial };
  const billboardFoliageMats: THREE.MeshStandardMaterial[] = [];
  const makeBillboardFadeTiers = (tex: THREE.Texture, isTree: boolean): BillboardFadeTier => {
    const solid = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f5f8f0',
        map: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: tex,
        emissiveIntensity: 0.34,
        envMapIntensity: 1.45,
        alphaTest: 0.5,
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    );
    applyBillboardFoliageShader(solid, { instanced: false, ditherFade: isTree, nearDist: 1.4, farDist: 4.2 });
    billboardFoliageMats.push(solid);
    return { solid };
  };
  const treeTextures = [treeTexTall, treeTexWide, treeTexOlive, treeTexOak];
  const treeFadeTiers = treeTextures.map((tex) => makeBillboardFadeTiers(tex, true));
  const shrubFadeTier = makeBillboardFadeTiers(shrubTexCluster, false);
  const groundCoverFadeTier = makeBillboardFadeTiers(groundCoverTex, false);
  const palmFadeTier = makeBillboardFadeTiers(palmTexPotted, false);

  // GPU-Billboarded Single-Card Instanced Materials for Outer Scattered Trees & Shrubs (ONLY 5 draw calls for 400+ trees!)
  const outerInstTreeMats = treeTextures.map((tex) => {
    const m = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f5f8f0',
        map: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: tex,
        emissiveIntensity: 0.34,
        envMapIntensity: 1.45,
        alphaTest: 0.5,
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    );
    applyBillboardFoliageShader(m, { instanced: true, ditherFade: true, nearDist: 2.0, farDist: 6.5 });
    billboardFoliageMats.push(m);
    return m;
  });
  const outerInstShrubMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f5f8f0',
      map: shrubTexCluster,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: shrubTexCluster,
      emissiveIntensity: 0.34,
      envMapIntensity: 1.45,
      alphaTest: 0.5,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  applyBillboardFoliageShader(outerInstShrubMat, { instanced: true, ditherFade: false });
  billboardFoliageMats.push(outerInstShrubMat);
  const outerInstGroundCoverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f5f8f0',
      map: groundCoverTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: groundCoverTex,
      emissiveIntensity: 0.34,
      envMapIntensity: 1.45,
      alphaTest: 0.45,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  applyBillboardFoliageShader(outerInstGroundCoverMat, { instanced: true, ditherFade: false });
  billboardFoliageMats.push(outerInstGroundCoverMat);
  const outerInstVeldGrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f5f4ec',
      map: veldGrassTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: veldGrassTex,
      emissiveIntensity: 0.34,
      envMapIntensity: 1.45,
      alphaTest: 0.42,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  applyBillboardFoliageShader(outerInstVeldGrassMat, { instanced: true, ditherFade: false });
  billboardFoliageMats.push(outerInstVeldGrassMat);
  foliageMatsRef = billboardFoliageMats;

  const sharedTreeQuadGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const sharedTreeShadowGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  sharedTreeShadowGeo.rotateX(-Math.PI / 2);

  interface BillboardEntry {
    group: THREE.Group;
    mesh: THREE.Mesh;
    x: number;
    yBase: number;
    z: number;
    isOuter: boolean;
    kind: 'tree' | 'shrub';
    tier: BillboardFadeTier;
  }
  const billboardEntries: BillboardEntry[] = [];
  let treeIndexCounter = 0;

  const addEstateTree = (
    x: number,
    z: number,
    scale = 1.0,
    parent: THREE.Object3D = siteGroup,
    yBase = 0,
    isOuter = false,
    variantOverride?: number,
  ) => {
    const idx = variantOverride !== undefined ? variantOverride : treeIndexCounter++;
    const variant = idx % treeFadeTiers.length;
    const tier = treeFadeTiers[variant];
    const h = (variant === 0 ? 5.65 : variant === 1 ? 5.15 : variant === 2 ? 4.75 : 5.85) * scale;
    const w = h * (variant === 0 ? 0.94 : variant === 1 ? 1.04 : variant === 2 ? 1.07 : 0.92);

    const tg = new THREE.Group();
    tg.position.set(x, yBase, z);
    parent.add(tg);

    const quad = new THREE.Mesh(sharedTreeQuadGeo, tier.solid);
    quad.scale.set(w, h, 1);
    quad.position.set(0, h * 0.5, 0);
    quad.castShadow = !isOuter;
    quad.receiveShadow = false;
    tg.add(quad);

    const shadowDisc = new THREE.Mesh(sharedTreeShadowGeo, treeShadowMat);
    shadowDisc.scale.set(w * 0.76, 1, w * 0.76);
    shadowDisc.position.set(0, 0.025, 0);
    tg.add(shadowDisc);

    const entry: BillboardEntry = { group: tg, mesh: quad, x, yBase, z, isOuter, kind: 'tree', tier };
    billboardEntries.push(entry);
    return entry;
  };

  const addShrubBillboard = (x: number, z: number, scale = 1.0, parent: THREE.Object3D = siteGroup, yBase = 0, isOuter = false) => {
    const h = 1.05 * scale;
    const w = h * 1.55;
    const sg = new THREE.Group();
    sg.position.set(x, yBase, z);
    parent.add(sg);

    const quad = new THREE.Mesh(sharedTreeQuadGeo, shrubFadeTier.solid);
    quad.scale.set(w, h, 1);
    quad.position.set(0, h * 0.46, 0);
    quad.castShadow = !isOuter;
    quad.receiveShadow = false;
    sg.add(quad);

    const shadowDisc = new THREE.Mesh(sharedTreeShadowGeo, treeShadowMat);
    shadowDisc.scale.set(w * 0.65, 1, w * 0.48);
    shadowDisc.position.set(0, 0.02, 0);
    sg.add(shadowDisc);

    const entry: BillboardEntry = { group: sg, mesh: quad, x, yBase, z, isOuter, kind: 'shrub', tier: shrubFadeTier };
    billboardEntries.push(entry);
    return entry;
  };

  const addGroundCoverBillboard = (x: number, z: number, scale = 1.0, parent: THREE.Object3D = siteGroup, yBase = 0) => {
    const h = 0.72 * scale;
    const w = h * 2.05;
    const gg = new THREE.Group();
    gg.position.set(x, yBase, z);
    parent.add(gg);

    const quad = new THREE.Mesh(sharedTreeQuadGeo, groundCoverFadeTier.solid);
    quad.scale.set(w, h, 1);
    quad.position.set(0, h * 0.44, 0);
    quad.castShadow = false;
    quad.receiveShadow = false;
    gg.add(quad);

    const entry: BillboardEntry = { group: gg, mesh: quad, x, yBase, z, isOuter: false, kind: 'shrub', tier: groundCoverFadeTier };
    billboardEntries.push(entry);
    return entry;
  };

  const addPlantingCluster = (x: number, z: number, span = 1.6, _withLavender = true, axis: 'x' | 'z' = 'x') => {
    const count = Math.max(3, Math.round(span * 1.65));
    for (let i = 0; i < count; i++) {
      const along = ((i / (count - 1 || 1)) - 0.5) * span;
      const across = Math.sin(i * 2.1) * 0.18;
      const wx = x + (axis === 'x' ? along : across);
      const wz = z + (axis === 'x' ? across : along);
      if (i % 2 === 1) {
        addGroundCoverBillboard(wx, wz, 0.72 + (i % 3) * 0.16, siteGroup, 0.0);
      } else {
        addShrubBillboard(wx, wz, 0.58 + (i % 3) * 0.14, siteGroup, 0.01, false);
      }
    }
  };

  const sharedPlanterGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.18, 0.0),
        new THREE.Vector2(0.22, 0.14),
        new THREE.Vector2(0.255, 0.34),
        new THREE.Vector2(0.265, 0.46),
        new THREE.Vector2(0.25, 0.50),
        new THREE.Vector2(0.215, 0.50),
        new THREE.Vector2(0.21, 0.43),
      ],
      18,
    ),
  );

  const addPottedPlant = (parent: THREE.Object3D, x: number, y: number, z: number, scale = 1.0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);

    const pot = new THREE.Mesh(sharedPlanterGeo, ceramicPotMat);
    pot.scale.set(scale, scale, scale);
    pot.castShadow = true;
    pot.receiveShadow = true;
    g.add(pot);

    const soil = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.21 * scale, 0.2 * scale, 0.04 * scale, 12)), soilPlinthMat);
    soil.position.y = 0.44 * scale;
    g.add(soil);

    const palmH = 1.16 * scale;
    const palmW = 0.94 * scale;
    const quad = new THREE.Mesh(sharedTreeQuadGeo, palmFadeTier.solid);
    quad.scale.set(palmW, palmH, 1);
    quad.position.set(0, 0.42 * scale + palmH * 0.5, 0);
    quad.castShadow = false;
    quad.receiveShadow = false;
    g.add(quad);

    billboardEntries.push({
      group: g,
      mesh: quad,
      x,
      yBase: y,
      z,
      isOuter: false,
      kind: 'shrub',
      tier: palmFadeTier,
    });
  };

  // 0. EXTENDED 160m × 160m CONTOURED GRASS+SOIL PBR TERRAIN, ASPHALT ROAD PBR & 1m × 1m WHITE GRID OVERLAY (1:1 Desktop Sync!)
  const createWhiteGridTexture = (): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(220, 220);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    disposablesTex.push(tex);
    return tex;
  };

  const createGrassSoilGroundPbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 1024;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    if (!cCtx || !bCtx || !rCtx) return null;

    cCtx.fillStyle = '#6b5b45';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(118,118,118)';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(236,236,236)';
    rCtx.fillRect(0, 0, size, size);

    let seed = 8831;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    const blendPatches = [
      'rgba(84, 112, 52, 0.52)',
      'rgba(104, 130, 62, 0.46)',
      'rgba(66, 92, 42, 0.44)',
      'rgba(92, 74, 52, 0.48)',
      'rgba(128, 108, 76, 0.36)',
    ];
    for (let i = 0; i < 140; i++) {
      const cx = rnd() * size;
      const cy = rnd() * size;
      const rad = 42 + rnd() * 135;
      const col = blendPatches[Math.floor(rnd() * blendPatches.length)];
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          if (cx + ox + rad < 0 || cx + ox - rad > size || cy + oy + rad < 0 || cy + oy - rad > size) continue;
          const g = cCtx.createRadialGradient(cx + ox, cy + oy, 6, cx + ox, cy + oy, rad);
          g.addColorStop(0, col);
          g.addColorStop(1, 'rgba(90,95,60,0)');
          cCtx.fillStyle = g;
          cCtx.beginPath();
          cCtx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
          cCtx.fill();
        }
      }
    }

    for (let i = 0; i < 14000; i++) {
      const px = rnd() * size;
      const py = rnd() * size;
      const szPx = 1.1 + rnd() * 3.0;
      const pick = rnd();
      cCtx.fillStyle =
        pick < 0.4 ? 'rgba(68, 54, 38, 0.42)' : pick < 0.78 ? 'rgba(136, 118, 88, 0.34)' : 'rgba(164, 152, 134, 0.32)';
      cCtx.fillRect(px, py, szPx, szPx);
      bCtx.fillStyle = pick < 0.4 ? 'rgb(76,76,76)' : 'rgb(186,186,186)';
      bCtx.fillRect(px, py, szPx, szPx);
    }

    const blades = ['#4b652e', '#5a7836', '#6b8842', '#7e994e', '#8fa05a', '#a39763', '#3e5424'];
    for (let i = 0; i < 22000; i++) {
      const bx = rnd() * size;
      const by = rnd() * size;
      const ang = (rnd() - 0.5) * Math.PI * 2;
      const len = 3.5 + rnd() * 8.5;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      const col = blades[Math.floor(rnd() * blades.length)];
      const bv = Math.round(124 + rnd() * 116);
      const draw = (ox: number, oy: number) => {
        cCtx.strokeStyle = col;
        cCtx.lineWidth = 0.8 + rnd() * 1.1;
        cCtx.beginPath();
        cCtx.moveTo(bx + ox, by + oy);
        cCtx.lineTo(bx + ox + dx, by + oy + dy);
        cCtx.stroke();
        if (i % 2 === 0) {
          bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
          bCtx.lineWidth = 1.0;
          bCtx.beginPath();
          bCtx.moveTo(bx + ox, by + oy);
          bCtx.lineTo(bx + ox + dx, by + oy + dy);
          bCtx.stroke();
        }
      };
      draw(0, 0);
      if (bx < 14) draw(size, 0);
      else if (bx > size - 14) draw(-size, 0);
      if (by < 14) draw(0, size);
      else if (by > size - 14) draw(0, -size);
    }

    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(22, 22);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false), roughnessMap: setup(rCv, false) };
  };

  const createAsphaltRoadPbr = (): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null => {
    if (typeof document === 'undefined') return null;
    const size = 1024;
    const cCv = document.createElement('canvas');
    cCv.width = size;
    cCv.height = size;
    const cCtx = cCv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = size;
    bCv.height = size;
    const bCtx = bCv.getContext('2d');
    const rCv = document.createElement('canvas');
    rCv.width = size;
    rCv.height = size;
    const rCtx = rCv.getContext('2d');
    if (!cCtx || !bCtx || !rCtx) return null;

    cCtx.fillStyle = '#3b3f46';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(122,122,122)';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(206,206,206)';
    rCtx.fillRect(0, 0, size, size);

    for (const laneY of [size * 0.22, size * 0.36, size * 0.64, size * 0.78]) {
      const g = cCtx.createLinearGradient(0, laneY - 52, 0, laneY + 52);
      g.addColorStop(0, 'rgba(30,33,38,0)');
      g.addColorStop(0.5, 'rgba(26,29,34,0.28)');
      g.addColorStop(1, 'rgba(30,33,38,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(0, laneY - 52, size, 104);

      const rg = rCtx.createLinearGradient(0, laneY - 52, 0, laneY + 52);
      rg.addColorStop(0, 'rgba(150,150,150,0)');
      rg.addColorStop(0.5, 'rgba(148,148,148,0.45)');
      rg.addColorStop(1, 'rgba(150,150,150,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(0, laneY - 52, size, 104);
    }

    let seed = 4423;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    for (let i = 0; i < 65; i++) {
      const cx = rnd() * size;
      const cy = rnd() * size;
      const rad = 28 + rnd() * 88;
      const lighter = rnd() > 0.45;
      const g = cCtx.createRadialGradient(cx, cy, 3, cx, cy, rad);
      g.addColorStop(0, lighter ? 'rgba(92,96,104,0.18)' : 'rgba(26,28,32,0.22)');
      g.addColorStop(1, 'rgba(59,63,70,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }

    for (let i = 0; i < 32000; i++) {
      const px = rnd() * size;
      const py = rnd() * size;
      const ps = 0.9 + rnd() * 2.2;
      const tone = rnd();
      if (tone < 0.35) {
        cCtx.fillStyle = 'rgba(24,26,30,0.65)';
        bCtx.fillStyle = 'rgb(74,74,74)';
      } else if (tone < 0.78) {
        cCtx.fillStyle = 'rgba(94,98,106,0.52)';
        bCtx.fillStyle = 'rgb(174,174,174)';
      } else {
        cCtx.fillStyle = 'rgba(146,144,138,0.44)';
        bCtx.fillStyle = 'rgb(218,218,218)';
      }
      cCtx.fillRect(px, py, ps, ps);
      bCtx.fillRect(px, py, ps, ps);
      if (i % 4 === 0) {
        const rv = Math.round(140 + rnd() * 105);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(px, py, ps * 1.3, ps * 1.3);
      }
    }

    cCtx.strokeStyle = 'rgba(18,20,24,0.62)';
    cCtx.lineWidth = 1.4;
    bCtx.strokeStyle = 'rgb(32,32,32)';
    bCtx.lineWidth = 1.6;
    for (let c = 0; c < 6; c++) {
      let cx = rnd() * size;
      let cy = rnd() * size;
      cCtx.beginPath();
      bCtx.beginPath();
      cCtx.moveTo(cx, cy);
      bCtx.moveTo(cx, cy);
      for (let s = 0; s < 14; s++) {
        cx += (rnd() - 0.5) * 34;
        cy += (rnd() - 0.5) * 34;
        cCtx.lineTo(cx, cy);
        bCtx.lineTo(cx, cy);
      }
      cCtx.stroke();
      bCtx.stroke();
    }

    const setup = (cv: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      disposablesTex.push(t);
      return t;
    };
    return { map: setup(cCv, true), bumpMap: setup(bCv, false), roughnessMap: setup(rCv, false) };
  };

  const SURROUND_SIZE = 220;
  const evalOuterHillY = (wx: number, wz: number): number => {
    const dxLot = Math.max(0, Math.abs(wx) - 12.2);
    const dzLot = Math.max(0, wz < -22.4 ? -22.4 - wz : wz > 12.2 ? wz - 12.2 : 0);
    const dxWestRoad = wz < -18.0 ? Math.max(0, Math.min(Math.abs(wx - -10.4), Math.abs(wx - -24.4))) : 99;
    const distFromFlat = Math.min(Math.hypot(dxLot, dzLot), dxWestRoad);
    const blend = Math.min(1, distFromFlat / 18);
    const baseUndulation =
      (Math.sin(wx * 0.055) * Math.cos(wz * 0.05) * 1.45 + Math.sin(wx * 0.095 + wz * 0.075) * 0.55 + 0.35) * blend * blend;
    const r = Math.hypot(wx, wz);
    const ang = Math.atan2(wz, wx);
    const borderT = Math.max(0, Math.min(1, (r - 52) / 58));
    const roadClearance = Math.min(
      1,
      Math.max(0, (Math.min(Math.abs(wz + 15.1), wz < -18 ? Math.abs(wx + 17.3) : 99) - 5.5) / 14),
    );
    const borderHill =
      borderT * borderT * (7.8 + Math.sin(ang * 3.0 + 0.4) * 3.2 + Math.cos(ang * 5.0 - 0.7) * 1.8) * roadClearance;
    return -0.025 + baseUndulation + borderHill;
  };

  const terrainGeo = trackGeo(new THREE.PlaneGeometry(SURROUND_SIZE, SURROUND_SIZE, 110, 110));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;

  // Adjacent Estate Property Plots (demarcated with pulsing dotted boundary lines & earthier soil terrain blend!)
  const ADJACENT_PLOTS: Array<{ id: string; x0: number; x1: number; z0: number; z1: number }> = [
    { id: 'plot-east-1', x0: 12.6, x1: 35.6, z0: -10.2, z1: 11.4 },
    { id: 'plot-east-2', x0: 37.8, x1: 60.8, z0: -10.2, z1: 11.4 },
    { id: 'plot-west-1', x0: -35.6, x1: -12.6, z0: -10.2, z1: 11.4 },
    { id: 'plot-south-center', x0: -10.5, x1: 10.5, z0: 13.6, z1: 35.4 },
    { id: 'plot-south-east', x0: 12.6, x1: 35.6, z0: 13.6, z1: 35.4 },
    { id: 'plot-north-east-1', x0: -11.4, x1: 11.6, z0: -41.4, z1: -20.3 },
    { id: 'plot-north-east-2', x0: 13.8, x1: 36.8, z0: -41.4, z1: -20.3 },
    { id: 'plot-north-west-1', x0: -45.6, x1: -22.6, z0: -41.4, z1: -20.3 },
  ];
  const getAdjacentPlotBlend = (wx: number, wz: number, feather = 4.2): number => {
    let minSigned = 999;
    for (const p of ADJACENT_PLOTS) {
      const dx = Math.max(p.x0 - wx, 0, wx - p.x1);
      const dz = Math.max(p.z0 - wz, 0, wz - p.z1);
      if (dx === 0 && dz === 0) {
        const insideDist = Math.min(wx - p.x0, p.x1 - wx, wz - p.z0, p.z1 - wz);
        minSigned = Math.min(minSigned, -insideDist);
      } else {
        minSigned = Math.min(minSigned, Math.hypot(dx, dz));
      }
    }
    const t = Math.max(0, Math.min(1, (feather * 0.5 - minSigned) / feather));
    return t * t * (3 - 2 * t);
  };
  const isInsideAdjacentPlot = (wx: number, wz: number, margin = 0.85): boolean => {
    for (const p of ADJACENT_PLOTS) {
      if (wx >= p.x0 - margin && wx <= p.x1 + margin && wz >= p.z0 - margin && wz <= p.z1 + margin) return true;
    }
    return false;
  };

  const posColors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i);
    const wz = posAttr.getZ(i);
    const inLot = Math.abs(wx) < 9.0 && wz > -8.6 && wz < 9.4;
    const onAsphalt = (wz <= -11.6 && wz >= -18.6) || (wx <= -13.8 && wx >= -20.8 && wz <= -17.8);
    const inLotApron = Math.abs(wx) <= 13.0 && wz >= -11.2 && wz <= 13.0;
    const inNorthVerge = wz <= -9.6 && wz >= -22.2;
    const inWestVerge = wx <= -10.4 && wx >= -24.4 && wz <= -17.8;

    if (inLot) {
      posAttr.setY(i, -0.62);
    } else if (onAsphalt) {
      posAttr.setY(i, -0.15);
    } else if (inNorthVerge || inWestVerge || inLotApron) {
      posAttr.setY(i, -0.025);
    } else {
      posAttr.setY(i, evalOuterHillY(wx, wz));
    }
    // Smooth warm compacted-soil ground blend inside adjacent demarcated estate plots (0 extra draw calls!)
    const pb = getAdjacentPlotBlend(wx, wz, 4.4);
    posColors[i * 3] = 1.0 - pb * 0.05;
    posColors[i * 3 + 1] = 1.0 - pb * 0.21;
    posColors[i * 3 + 2] = 1.0 - pb * 0.36;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(posColors, 3));
  terrainGeo.computeVertexNormals();

  const grassSoilPbr = createGrassSoilGroundPbr();
  const whiteGridOnlyTex = createWhiteGridTexture();
  void createAsphaltRoadPbr;

  const surroundGroundMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      ...(grassSoilPbr
        ? {
            map: grassSoilPbr.map,
            bumpMap: grassSoilPbr.bumpMap,
            bumpScale: 0.055,
            roughnessMap: grassSoilPbr.roughnessMap,
          }
        : { color: '#6b7552' }),
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  const surroundMesh = new THREE.Mesh(terrainGeo, surroundGroundMat);
  surroundMesh.receiveShadow = true;
  surroundMesh.visible = true;
  siteGroup.add(surroundMesh);

  // Animated Semi-Transparent Dotted Pulsing Adjacent Plot Boundary Lines (1 single draw call!)
  const plotLineUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.72 },
    uPulseSpeed: { value: 0.85 },
    uDashScale: { value: 1.35 },
    uColor: { value: new THREE.Color('#f4dfa6') },
  };
  const plotLineMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: plotLineUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform float uPulseSpeed;
        uniform float uDashScale;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float phase = fract(vUv.x * uDashScale - uTime * uPulseSpeed);
          float dotMask = smoothstep(0.04, 0.14, phase) * (1.0 - smoothstep(0.46, 0.56, phase));
          float edgeSoft = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
          float pulse = 0.62 + 0.38 * sin(uTime * 2.4 - vUv.x * 0.45);
          float alpha = dotMask * edgeSoft * uOpacity * pulse;
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    }),
  );
  const buildAdjacentPlotLinesMesh = (): THREE.Mesh => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vCount = 0;
    const halfW = 0.085;
    const addSegment = (ax: number, az: number, bx: number, bz: number, distStart: number): number => {
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(4, Math.ceil(len / 2.2));
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const inApron = Math.abs(x) <= 13.0 && z >= -11.2 && z <= 13.0;
        const inVerge = (z <= -9.6 && z >= -22.2) || (x <= -10.4 && x >= -24.4 && z <= -17.8);
        const y = (inApron || inVerge ? -0.025 : evalOuterHillY(x, z)) + 0.055;
        const d = distStart + len * t;
        positions.push(x - nx * halfW, y, z - nz * halfW, x + nx * halfW, y, z + nz * halfW);
        uvs.push(d, 0, d, 1);
        if (s > 0) {
          const i0 = vCount - 2;
          const i1 = vCount - 1;
          const i2 = vCount;
          const i3 = vCount + 1;
          indices.push(i0, i1, i2, i1, i3, i2);
        }
        vCount += 2;
      }
      return distStart + len;
    };
    for (const p of ADJACENT_PLOTS) {
      let d = 0;
      d = addSegment(p.x0, p.z0, p.x1, p.z0, d);
      d = addSegment(p.x1, p.z0, p.x1, p.z1, d);
      d = addSegment(p.x1, p.z1, p.x0, p.z1, d);
      addSegment(p.x0, p.z1, p.x0, p.z0, d);
    }
    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo, plotLineMat);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    return mesh;
  };
  const adjacentPlotLinesMesh = buildAdjacentPlotLinesMesh();
  adjacentPlotLinesMesh.visible = true;
  siteGroup.add(adjacentPlotLinesMesh);

  const roadPbrGroup = new THREE.Group();
  roadPbrGroup.visible = true;
  siteGroup.add(roadPbrGroup);

  // Real PolyHaven asphalt_track_2k PBR (Color + OpenGL Normal + Roughness) tiled seamlessly across all roads!
  const makeRoadMat = (repX: number, repY: number) => {
    const mapC = asphaltPbr.map.clone();
    const normC = asphaltPbr.normalMap.clone();
    const roughC = asphaltPbr.roughnessMap.clone();
    for (const t of [mapC, normC, roughC]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.needsUpdate = true;
      disposablesTex.push(t);
    }
    return trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d8dbe0',
        map: mapC,
        normalMap: normC,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: roughC,
        roughness: 0.92,
        metalness: 0.03,
        envMapIntensity: 0.85,
      }),
    );
  };

  // Real 1024x1024 Photoreal Brushed Concrete Sidewalk PBR + Precast Small-Section Curbstones (1.0m joints!)
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f2f0ec',
      map: sidewalkPbr.map,
      normalMap: sidewalkPbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: sidewalkPbr.roughnessMap,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.88,
    }),
  );
  const curbLipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cbc6bc',
      map: sidewalkPbr.map,
      normalMap: sidewalkPbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: sidewalkPbr.roughnessMap,
      roughness: 0.84,
      metalness: 0.03,
    }),
  );

  // Standardized Fixed Architectural Road, Curb & Sidewalk Dimensions (100% aligned, small precast curb tiling!)
  const CURB_W = 0.22;
  const SIDEWALK_DECK_W = 1.50;
  const SIDEWALK_TOTAL_W = CURB_W + SIDEWALK_DECK_W; // 1.72m exact
  const CORNER_R = 2.40; // smooth quarter-circle corner pavement fillet radius!

  const addSidewalkStrip = (w: number, d: number, cx: number, cz: number, tileLen = 2.0) => {
    const geo = trackGeo(makeBoxGeoWorldUV(w, 0.14, d, tileLen, tileLen));
    const mesh = new THREE.Mesh(geo, sidewalkMat);
    mesh.position.set(cx, -0.028, cz);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    roadPbrGroup.add(mesh);
  };
  const addCurbLip = (w: number, d: number, cx: number, cz: number) => {
    // 1.0m precast curbstone joint tiling (smaller uniform curb blocks!)
    const geo = trackGeo(makeBoxGeoWorldUV(w, 0.156, d, 1.0, 1.0));
    const mesh = new THREE.Mesh(geo, curbLipMat);
    mesh.position.set(cx, -0.028, cz);
    mesh.receiveShadow = true;
    roadPbrGroup.add(mesh);
  };

  // Smooth Curved Quarter-Circle Corner Pavement & Curb Fillet Helper (zero jagged 90-degree corners!)
  const addCurvedCornerApron = (cx: number, cz: number, startAngle: number, endAngle: number) => {
    const segs = 16;
    const buildArcStrip = (rInner: number, rOuter: number, h: number, yCenter: number, mat: THREE.Material, uvScale: number) => {
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const yTop = yCenter + h * 0.5;
      const yBot = yCenter - h * 0.5;
      // Top surface
      let baseIdx = 0;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const a = startAngle + (endAngle - startAngle) * t;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const arcLen = Math.abs(endAngle - startAngle) * ((rInner + rOuter) * 0.5) * t;
        positions.push(cx + ca * rInner, yTop, cz + sa * rInner, cx + ca * rOuter, yTop, cz + sa * rOuter);
        uvs.push(arcLen / uvScale, 0, arcLen / uvScale, (rOuter - rInner) / uvScale);
        if (i > 0) {
          const p = baseIdx + (i - 1) * 2;
          indices.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
        }
      }
      // Inner vertical curb face (facing road asphalt)
      baseIdx = positions.length / 3;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const a = startAngle + (endAngle - startAngle) * t;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const arcLen = Math.abs(endAngle - startAngle) * rInner * t;
        positions.push(cx + ca * rInner, yBot, cz + sa * rInner, cx + ca * rInner, yTop, cz + sa * rInner);
        uvs.push(arcLen / uvScale, 0, arcLen / uvScale, h / uvScale);
        if (i > 0) {
          const p = baseIdx + (i - 1) * 2;
          indices.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
        }
      }
      // Outer vertical edge face
      baseIdx = positions.length / 3;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const a = startAngle + (endAngle - startAngle) * t;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const arcLen = Math.abs(endAngle - startAngle) * rOuter * t;
        positions.push(cx + ca * rOuter, yBot, cz + sa * rOuter, cx + ca * rOuter, yTop, cz + sa * rOuter);
        uvs.push(arcLen / uvScale, 0, arcLen / uvScale, h / uvScale);
        if (i > 0) {
          const p = baseIdx + (i - 1) * 2;
          indices.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
        }
      }
      const geo = trackGeo(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      roadPbrGroup.add(mesh);
    };
    // Curved asphalt corner flare under the fillet so zero terrain peeks through!
    const flareShape = new THREE.Shape();
    flareShape.moveTo(0, 0);
    for (let i = 0; i <= segs; i++) {
      const a = startAngle + (endAngle - startAngle) * (i / segs);
      flareShape.lineTo(Math.cos(a) * (CORNER_R + 0.08), Math.sin(a) * (CORNER_R + 0.08));
    }
    flareShape.closePath();
    const flareGeo = trackGeo(new THREE.ShapeGeometry(flareShape));
    flareGeo.rotateX(Math.PI / 2);
    const flareMesh = new THREE.Mesh(flareGeo, makeRoadMat(1, 1));
    flareMesh.position.set(cx, -0.056, cz);
    flareMesh.receiveShadow = true;
    roadPbrGroup.add(flareMesh);

    // Curved precast curbstone fillet (r = CORNER_R -> CORNER_R - CURB_W, 1.0m joint tiling)
    buildArcStrip(CORNER_R - CURB_W, CORNER_R, 0.156, -0.028, curbLipMat, 1.0);
    // Curved sidewalk pavement fillet (r = CORNER_R - SIDEWALK_TOTAL_W -> CORNER_R - CURB_W)
    buildArcStrip(Math.max(0.05, CORNER_R - SIDEWALK_TOTAL_W), CORNER_R - CURB_W, 0.14, -0.028, sidewalkMat, 2.0);
  };

  const northRoadZ0 = -18.2;
  const northRoadZ1 = -12.0;
  const northRoadMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(SURROUND_SIZE, northRoadZ1 - northRoadZ0)), makeRoadMat(36, 1.2));
  northRoadMesh.rotation.x = -Math.PI / 2;
  northRoadMesh.position.set(0, -0.055, (northRoadZ0 + northRoadZ1) / 2);
  northRoadMesh.receiveShadow = true;
  roadPbrGroup.add(northRoadMesh);

  const westRoadX0 = -20.4;
  const westRoadX1 = -14.2;
  const westRoadZ0 = -SURROUND_SIZE / 2;
  const westRoadLen = northRoadZ0 - westRoadZ0;
  const westRoadMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(westRoadX1 - westRoadX0, westRoadLen)), makeRoadMat(1.2, 16));
  westRoadMesh.rotation.x = -Math.PI / 2;
  westRoadMesh.position.set((westRoadX0 + westRoadX1) / 2, -0.055, (westRoadZ0 + northRoadZ0) / 2);
  westRoadMesh.receiveShadow = true;
  roadPbrGroup.add(westRoadMesh);

  // South Side of North Road (Front of Villa — continuous standardized curb + sidewalk)
  addCurbLip(SURROUND_SIZE, CURB_W, 0, northRoadZ1 + CURB_W / 2);
  addSidewalkStrip(SURROUND_SIZE, SIDEWALK_DECK_W, 0, northRoadZ1 + CURB_W + SIDEWALK_DECK_W / 2);

  // North Side of North Road + West Avenue T-Junction with Smooth Rounded Corner Pavement Sections!
  const halfTerrain = SURROUND_SIZE / 2;
  const nwEndX = westRoadX0 - CORNER_R;
  const neStartX = westRoadX1 + CORNER_R;
  const nwLen = nwEndX - -halfTerrain;
  const neLen = halfTerrain - neStartX;
  addCurbLip(nwLen, CURB_W, -halfTerrain + nwLen / 2, northRoadZ0 - CURB_W / 2);
  addSidewalkStrip(nwLen, SIDEWALK_DECK_W, -halfTerrain + nwLen / 2, northRoadZ0 - CURB_W - SIDEWALK_DECK_W / 2);
  addCurbLip(neLen, CURB_W, neStartX + neLen / 2, northRoadZ0 - CURB_W / 2);
  addSidewalkStrip(neLen, SIDEWALK_DECK_W, neStartX + neLen / 2, northRoadZ0 - CURB_W - SIDEWALK_DECK_W / 2);

  const wStraightEndZ = northRoadZ0 - CORNER_R;
  const wStraightLen = wStraightEndZ - westRoadZ0;
  addCurbLip(CURB_W, wStraightLen, westRoadX0 - CURB_W / 2, westRoadZ0 + wStraightLen / 2);
  addSidewalkStrip(SIDEWALK_DECK_W, wStraightLen, westRoadX0 - CURB_W - SIDEWALK_DECK_W / 2, westRoadZ0 + wStraightLen / 2);
  addCurbLip(CURB_W, wStraightLen, westRoadX1 + CURB_W / 2, westRoadZ0 + wStraightLen / 2);
  addSidewalkStrip(SIDEWALK_DECK_W, wStraightLen, westRoadX1 + CURB_W + SIDEWALK_DECK_W / 2, westRoadZ0 + wStraightLen / 2);

  // Smooth Quarter-Circle Rounded Corner Pavement & Curb Fillets at BOTH T-Junction Corners!
  addCurvedCornerApron(nwEndX, wStraightEndZ, 0, Math.PI * 0.5);
  addCurvedCornerApron(neStartX, wStraightEndZ, Math.PI * 0.5, Math.PI);

  // Photoreal Cast-Iron Road Stormwater Catch-Basin Drains & Curb Inlets (Instanced — ONLY 2 Draw Calls Total!)
  const createRoadDrainPbr = () => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 192;
    const ctx = cv.getContext('2d');
    const bCv = document.createElement('canvas');
    bCv.width = 256;
    bCv.height = 192;
    const bCtx = bCv.getContext('2d');
    if (!ctx || !bCtx) return null;
    // Concrete catch-basin collar apron
    ctx.fillStyle = '#9a968e';
    ctx.fillRect(0, 0, 256, 192);
    bCtx.fillStyle = 'rgb(200,200,200)';
    bCtx.fillRect(0, 0, 256, 192);
    // Cast-iron outer bevel frame
    ctx.fillStyle = '#33363b';
    ctx.fillRect(18, 16, 220, 160);
    bCtx.fillStyle = 'rgb(235,235,235)';
    bCtx.fillRect(18, 16, 220, 160);
    // Deep dark recessed sump
    ctx.fillStyle = '#0d0f12';
    ctx.fillRect(30, 28, 196, 136);
    bCtx.fillStyle = 'rgb(20,20,20)';
    bCtx.fillRect(30, 28, 196, 136);
    // Slotted heavy cast-iron grate ribs
    ctx.fillStyle = '#3c4047';
    bCtx.fillStyle = 'rgb(220,220,220)';
    for (let x = 38; x <= 214; x += 18) {
      ctx.fillRect(x, 28, 7, 136);
      bCtx.fillRect(x, 28, 7, 136);
    }
    // Cross-tie spine bar
    ctx.fillRect(30, 91, 196, 10);
    bCtx.fillRect(30, 91, 196, 10);
    const map = new THREE.CanvasTexture(cv);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const bumpMap = new THREE.CanvasTexture(bCv);
    disposablesTex.push(map, bumpMap);
    return { map, bumpMap };
  };
  const drainPbr = createRoadDrainPbr();
  const drainGrateMat = trackMat(
    new THREE.MeshStandardMaterial({
      ...(drainPbr ? { map: drainPbr.map, bumpMap: drainPbr.bumpMap, bumpScale: 0.028 } : { color: '#2c3036' }),
      roughness: 0.62,
      metalness: 0.48,
    }),
  );
  const drainThroatMat = trackMat(new THREE.MeshBasicMaterial({ color: '#090b0e' }));
  const drainSpecs: Array<{ x: number; z: number; rotY: number; throatOffX: number; throatOffZ: number }> = [
    // North Street South gutter (frontage side — cleanly clear of driveway apron!)
    ...[-28, -12.6, 3.6, 17.5, 34].map((x) => ({ x, z: northRoadZ1 - 0.34, rotY: 0, throatOffX: 0, throatOffZ: 0.33 })),
    // North Street North gutter
    ...[-28, -6.5, 11.5, 29].map((x) => ({ x, z: northRoadZ0 + 0.34, rotY: Math.PI, throatOffX: 0, throatOffZ: -0.33 })),
    // West Estate Avenue East & West gutters
    ...[-24.5, -39.5, -55.5].map((z) => ({ x: westRoadX1 - 0.34, z, rotY: Math.PI / 2, throatOffX: 0.33, throatOffZ: 0 })),
    ...[-24.5, -39.5, -55.5].map((z) => ({ x: westRoadX0 + 0.34, z, rotY: -Math.PI / 2, throatOffX: -0.33, throatOffZ: 0 })),
  ];
  const drainGrateGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.012, 0.62));
  const drainThroatGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.088, 0.03));
  const drainGrateInst = new THREE.InstancedMesh(drainGrateGeo, drainGrateMat, drainSpecs.length);
  const drainThroatInst = new THREE.InstancedMesh(drainThroatGeo, drainThroatMat, drainSpecs.length);
  drainGrateInst.receiveShadow = true;
  const _dDummy = new THREE.Object3D();
  drainSpecs.forEach((ds, idx) => {
    _dDummy.position.set(ds.x, -0.050, ds.z);
    _dDummy.rotation.set(0, ds.rotY, 0);
    _dDummy.scale.set(1, 1, 1);
    _dDummy.updateMatrix();
    drainGrateInst.setMatrixAt(idx, _dDummy.matrix);

    _dDummy.position.set(ds.x + ds.throatOffX, -0.008, ds.z + ds.throatOffZ);
    _dDummy.rotation.set(0, ds.rotY, 0);
    _dDummy.updateMatrix();
    drainThroatInst.setMatrixAt(idx, _dDummy.matrix);
  });
  drainGrateInst.instanceMatrix.needsUpdate = true;
  drainThroatInst.instanceMatrix.needsUpdate = true;
  drainGrateInst.matrixAutoUpdate = false;
  drainGrateInst.updateMatrix();
  drainThroatInst.matrixAutoUpdate = false;
  drainThroatInst.updateMatrix();
  roadPbrGroup.add(drainGrateInst, drainThroatInst);

  const whiteGridOverlayMat = trackMat(
    new THREE.MeshBasicMaterial({
      ...(whiteGridOnlyTex ? { map: whiteGridOnlyTex } : {}),
      color: '#ffffff',
      transparent: true,
      alphaTest: 0.08,
      opacity: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    }),
  );
  const whiteGridOverlayMesh = new THREE.Mesh(terrainGeo, whiteGridOverlayMat);
  whiteGridOverlayMesh.position.y = 0.03;
  whiteGridOverlayMesh.visible = true;
  siteGroup.add(whiteGridOverlayMesh);

  const setTerrainDisplayMode = (mode: TerrainDisplayMode) => {
    if (mode === 'grid-only') {
      surroundMesh.visible = false;
      roadPbrGroup.visible = false;
      whiteGridOverlayMesh.visible = true;
      whiteGridOverlayMat.opacity = 0.92;
    } else if (mode === 'texture-only') {
      surroundMesh.visible = true;
      roadPbrGroup.visible = true;
      whiteGridOverlayMesh.visible = false;
    } else {
      surroundMesh.visible = true;
      roadPbrGroup.visible = true;
      whiteGridOverlayMesh.visible = true;
      whiteGridOverlayMat.opacity = 0.65;
    }
    whiteGridOverlayMat.needsUpdate = true;
  };

  // White Road Center Dashes extending ALL the way to the exact ends of BOTH roads (1 InstancedMesh in roadPbrGroup!)
  const roadDashMat = trackMat(new THREE.MeshBasicMaterial({ color: '#eef2f6', transparent: true, opacity: 0.84 }));
  const dashCoords: Array<{ x: number; z: number; rotY: number; sx: number; sz: number }> = [];
  for (let rx = -107; rx <= 107; rx += 5.5) {
    if (rx > -21.2 && rx < -13.4) continue;
    dashCoords.push({ x: rx, z: -15.1, rotY: 0, sx: 2.6, sz: 0.14 });
  }
  for (let rz = -107; rz <= -21.5; rz += 5.5) {
    dashCoords.push({ x: -17.3, z: rz, rotY: Math.PI / 2, sx: 2.6, sz: 0.14 });
  }
  // Crisp white T-junction yield/stop bar at West Estate Avenue mouth
  dashCoords.push({ x: -15.75, z: -18.7, rotY: 0, sx: 2.7, sz: 0.24 });
  const sharedDashGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  sharedDashGeo.rotateX(-Math.PI / 2);
  const roadDashInst = new THREE.InstancedMesh(sharedDashGeo, roadDashMat, dashCoords.length);
  roadDashInst.matrixAutoUpdate = false;
  dashCoords.forEach((dc, idx) => {
    _dDummy.position.set(dc.x, -0.044, dc.z);
    _dDummy.rotation.set(0, dc.rotY, 0);
    _dDummy.scale.set(dc.sx, 1, dc.sz);
    _dDummy.updateMatrix();
    roadDashInst.setMatrixAt(idx, _dDummy.matrix);
  });
  roadDashInst.instanceMatrix.needsUpdate = true;
  roadDashInst.updateMatrix();
  roadPbrGroup.add(roadDashInst);

  // 0B. OUTER LAND ENVIRONMENT PRESETS (Next-Gen GPU-Billboarded Instanced Single-Card Trees & Shrubs — 6 Draw Calls Total!)
  const outerEnvGroup = new THREE.Group();
  outerEnvGroup.name = 'OuterLandEnvironmentGroup';
  siteGroup.add(outerEnvGroup);

  const MAX_TREES_PER_SPECIES = 125; // up to 500 scattered trees total!
  const MAX_OUTER_SHRUBS = 450;
  const MAX_OUTER_GROUNDCOVER = 580;
  const MAX_OUTER_VELDGRASS = 1200;
  const MAX_OUTER_SHADOWS = MAX_TREES_PER_SPECIES * 4 + MAX_OUTER_SHRUBS;

  const outerInstTreeMeshes = outerInstTreeMats.map((mat) => {
    const im = new THREE.InstancedMesh(sharedTreeQuadGeo, mat, MAX_TREES_PER_SPECIES);
    im.count = 0;
    im.castShadow = false;
    im.receiveShadow = false;
    im.frustumCulled = false;
    im.matrixAutoUpdate = false;
    im.updateMatrix();
    outerEnvGroup.add(im);
    return im;
  });
  const outerInstShrubMesh = new THREE.InstancedMesh(sharedTreeQuadGeo, outerInstShrubMat, MAX_OUTER_SHRUBS);
  outerInstShrubMesh.count = 0;
  outerInstShrubMesh.castShadow = false;
  outerInstShrubMesh.receiveShadow = false;
  outerInstShrubMesh.frustumCulled = false;
  outerInstShrubMesh.matrixAutoUpdate = false;
  outerInstShrubMesh.updateMatrix();
  outerEnvGroup.add(outerInstShrubMesh);

  const outerInstGroundCoverMesh = new THREE.InstancedMesh(sharedTreeQuadGeo, outerInstGroundCoverMat, MAX_OUTER_GROUNDCOVER);
  outerInstGroundCoverMesh.count = 0;
  outerInstGroundCoverMesh.castShadow = false;
  outerInstGroundCoverMesh.receiveShadow = false;
  outerInstGroundCoverMesh.frustumCulled = false;
  outerInstGroundCoverMesh.matrixAutoUpdate = false;
  outerInstGroundCoverMesh.updateMatrix();
  outerEnvGroup.add(outerInstGroundCoverMesh);

  const outerInstVeldGrassMesh = new THREE.InstancedMesh(sharedTreeQuadGeo, outerInstVeldGrassMat, MAX_OUTER_VELDGRASS);
  outerInstVeldGrassMesh.count = 0;
  outerInstVeldGrassMesh.castShadow = false;
  outerInstVeldGrassMesh.receiveShadow = false;
  outerInstVeldGrassMesh.frustumCulled = false;
  outerInstVeldGrassMesh.matrixAutoUpdate = false;
  outerInstVeldGrassMesh.updateMatrix();
  outerEnvGroup.add(outerInstVeldGrassMesh);

  const outerInstShadowMesh = new THREE.InstancedMesh(sharedTreeShadowGeo, treeShadowMat, MAX_OUTER_SHADOWS);
  outerInstShadowMesh.count = 0;
  outerInstShadowMesh.castShadow = false;
  outerInstShadowMesh.receiveShadow = false;
  outerInstShadowMesh.frustumCulled = false;
  outerInstShadowMesh.matrixAutoUpdate = false;
  outerInstShadowMesh.updateMatrix();
  outerEnvGroup.add(outerInstShadowMesh);

  // Lumion-Style Continuous 360° Perimeter Forest Horizon Loop (ONLY 4 GPU-instanced draw calls — seamless horizon backdrop!)
  const MAX_HORIZON_PER_SPECIES = 85;
  const horizonLoopTreeMats = treeTextures.map((tex) => {
    const m = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#eef4e8',
        map: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: tex,
        emissiveIntensity: 0.34,
        envMapIntensity: 1.45,
        alphaTest: 0.45,
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    );
    applyBillboardFoliageShader(m, { instanced: true, ditherFade: false });
    billboardFoliageMats.push(m);
    return m;
  });
  const horizonLoopMeshes = horizonLoopTreeMats.map((mat) => {
    const im = new THREE.InstancedMesh(sharedTreeQuadGeo, mat, MAX_HORIZON_PER_SPECIES);
    im.count = 0;
    im.castShadow = false;
    im.receiveShadow = false;
    im.frustumCulled = false;
    im.matrixAutoUpdate = false;
    im.updateMatrix();
    outerEnvGroup.add(im);
    return im;
  });

  // Low-Poly Faceted Angular Sandstone Boulders with Photo-Real Layered Sandstone PBR (ONLY 1 Draw Call Total!)
  const MAX_OUTER_ROCKS = 240;
  const createLowPolyBoulderGeo = (): THREE.BufferGeometry => {
    const base = new THREE.IcosahedronGeometry(0.72, 1);
    const p = base.attributes.position as THREE.BufferAttribute;
    // Sculpt natural angular layered sandstone rock planes before non-indexing so facets look crisp & authentic!
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const strata = Math.sin(y * 5.2 + x * 2.1) * 0.14;
      const ridge = Math.cos(x * 3.8 - z * 3.4) * 0.18 + Math.sin(z * 5.6 + y * 2.8) * 0.11;
      const scaleR = 0.96 + strata + ridge;
      const ny = y < -0.15 ? y * 0.56 : y * 0.82;
      p.setXYZ(i, x * scaleR * 1.24, ny * scaleR, z * scaleR * 0.98);
    }
    const g = base.toNonIndexed();
    base.dispose();
    // Clean box-projected world UVs so sandstone strata wrap seamlessly without poles or stretching!
    const pos = g.attributes.position as THREE.BufferAttribute;
    g.computeVertexNormals();
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const uvArr = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const nx = Math.abs(norm.getX(i)), ny = Math.abs(norm.getY(i)), nz = Math.abs(norm.getZ(i));
      if (ny >= nx && ny >= nz) {
        uvArr[i * 2] = px * 0.85 + 0.5;
        uvArr[i * 2 + 1] = pz * 0.85 + 0.5;
      } else if (nx >= nz) {
        uvArr[i * 2] = pz * 0.85 + 0.5;
        uvArr[i * 2 + 1] = py * 0.85 + 0.5;
      } else {
        uvArr[i * 2] = px * 0.85 + 0.5;
        uvArr[i * 2 + 1] = py * 0.85 + 0.5;
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    return trackGeo(g);
  };
  const boulderGeo = createLowPolyBoulderGeo();
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: rockPbr.map,
      normalMap: rockPbr.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: rockPbr.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.92,
    }),
  );
  const outerInstRockMesh = new THREE.InstancedMesh(boulderGeo, rockMat, MAX_OUTER_ROCKS);
  outerInstRockMesh.count = 0;
  outerInstRockMesh.castShadow = false;
  outerInstRockMesh.receiveShadow = true;
  outerInstRockMesh.frustumCulled = false;
  outerInstRockMesh.matrixAutoUpdate = false;
  outerInstRockMesh.updateMatrix();
  outerEnvGroup.add(outerInstRockMesh);

  let rockCountOverride: number | null = null;
  let rockScaleMul = 1.0;

  const rebuildOuterRocks = () => {
    if (activeOuterPreset === 'clean-studio') {
      outerInstRockMesh.count = 0;
      return;
    }
    const defaultRocks = activeOuterPreset === 'mediterranean-grove' ? 148 : activeOuterPreset === 'estate-parkland' ? 92 : 56;
    const targetRocks = Math.min(MAX_OUTER_ROCKS, Math.max(0, rockCountOverride ?? defaultRocks));
    let rSeed = 48271;
    const rRnd = () => {
      rSeed = (rSeed * 16807) % 2147483647;
      return rSeed / 2147483647;
    };
    let placed = 0;
    for (let attempt = 0; attempt < Math.max(1200, targetRocks * 7) && placed < targetRocks; attempt++) {
      const tier = placed / Math.max(1, targetRocks);
      const ang = placed * 2.3999632 + (rRnd() - 0.5) * 0.85;
      // 3 Natural Size Tiers: near garden boulders (13.6..28m), mid terrain rocks (26..62m), and dramatic larger/medium outskirt outcrops (46..98m)!
      let dist: number;
      let baseSc: number;
      if (tier < 0.28) {
        dist = 13.8 + rRnd() * 14.5;
        baseSc = (0.45 + Math.pow(rRnd(), 1.3) * 0.78) * rockScaleMul;
      } else if (tier < 0.66) {
        dist = 26.0 + Math.pow(rRnd(), 0.85) * 38.0;
        baseSc = (1.05 + Math.pow(rRnd(), 1.2) * 1.25) * rockScaleMul;
      } else {
        dist = 46.0 + Math.pow(rRnd(), 0.75) * 52.0;
        baseSc = (2.15 + Math.pow(rRnd(), 1.15) * 2.45) * rockScaleMul;
      }
      const wx = Math.cos(ang) * dist;
      const wz = Math.sin(ang) * dist;
      if (Math.abs(wx) > 99 || Math.abs(wz) > 99) continue;
      if (!isClearOuterPlantZone(wx, wz)) continue;
      const rx = baseSc * (0.92 + rRnd() * 0.58);
      const ry = baseSc * (0.44 + rRnd() * 0.36);
      const rz = baseSc * (0.85 + rRnd() * 0.52);
      const yBase = getOuterTerrainY(wx, wz) + ry * 0.10;
      _instDummy.position.set(wx, yBase, wz);
      _instDummy.rotation.set((rRnd() - 0.5) * 0.24, rRnd() * Math.PI * 2, (rRnd() - 0.5) * 0.24);
      _instDummy.scale.set(rx, ry, rz);
      _instDummy.updateMatrix();
      outerInstRockMesh.setMatrixAt(placed++, _instDummy.matrix);
    }
    outerInstRockMesh.count = placed;
    outerInstRockMesh.instanceMatrix.needsUpdate = true;
  };

  const _instDummy = new THREE.Object3D();
  let activeOuterPreset: OuterEnvironmentPreset = 'estate-parkland';
  let customOuterTreeCount: number | null = null;
  let horizonRingEnabled = true;
  let horizonRingRadius = 86;
  let horizonRingDensity = 240;
  let speciesScales: [number, number, number, number] = [1.0, 1.0, 1.0, 1.0];

  const getOuterTerrainY = (wx: number, wz: number): number => evalOuterHillY(wx, wz);

  const rebuildHorizonLoop = () => {
    if (!horizonRingEnabled || activeOuterPreset === 'clean-studio' || horizonRingDensity <= 0) {
      for (const im of horizonLoopMeshes) im.count = 0;
      return;
    }
    const counts = [0, 0, 0, 0];
    let hSeed = 91827;
    const hRnd = () => {
      hSeed = (hSeed * 16807) % 2147483647;
      return hSeed / 2147483647;
    };
    const total = Math.min(MAX_HORIZON_PER_SPECIES * 4, Math.max(0, Math.round(horizonRingDensity)));
    const baseR = Math.max(52, Math.min(106, horizonRingRadius));
    for (let i = 0; i < total; i++) {
      const band = i % 3;
      const ang = (i / total) * Math.PI * 2 + (hRnd() - 0.5) * 0.045;
      const bandOffset = band === 0 ? -7.5 : band === 1 ? 0 : 7.5;
      const r = Math.min(107, Math.max(46, baseR + bandOffset + (hRnd() - 0.5) * 4.5));
      const wx = Math.cos(ang) * r;
      const wz = Math.sin(ang) * r;
      if (Math.abs(wx) > 107 || Math.abs(wz) > 107) continue;
      if (wz <= -10.5 && wz >= -19.9) continue;
      if (wx <= -12.8 && wx >= -22.2 && wz < -10.5) continue;
      const variant = (i + band) % 4;
      if (counts[variant] >= MAX_HORIZON_PER_SPECIES) continue;
      const bandHeightMul = band === 2 ? 2.15 : band === 1 ? 1.85 : 1.55;
      const sc = (0.9 + hRnd() * 0.45) * bandHeightMul * speciesScales[variant];
      const h = (variant === 0 ? 5.65 : variant === 1 ? 5.15 : variant === 2 ? 4.75 : 5.85) * sc;
      const w = h * (variant === 0 ? 1.05 : variant === 1 ? 1.15 : variant === 2 ? 1.18 : 1.02);
      const yBase = getOuterTerrainY(wx, wz) - 0.65;
      _instDummy.position.set(wx, yBase + h * 0.5, wz);
      _instDummy.rotation.set(0, 0, 0);
      _instDummy.scale.set(w, h, 1);
      _instDummy.updateMatrix();
      horizonLoopMeshes[variant].setMatrixAt(counts[variant]++, _instDummy.matrix);
    }
    for (let v = 0; v < 4; v++) {
      horizonLoopMeshes[v].count = counts[v];
      horizonLoopMeshes[v].instanceMatrix.needsUpdate = true;
    }
  };
  const isClearOuterPlantZone = (wx: number, wz: number): boolean => {
    if (Math.abs(wx) < 12.8 && wz > -12.0 && wz < 12.8) return false;
    if (wz <= -10.2 && wz >= -20.4) return false;
    if (wx <= -12.2 && wx >= -22.8 && wz < -10.2) return false;
    if (isInsideAdjacentPlot(wx, wz, 0.85)) return false;
    return true;
  };

  const setOuterEnvironment = (preset: OuterEnvironmentPreset, treeCountOverride?: number | null) => {
    activeOuterPreset = preset;
    if (treeCountOverride !== undefined) {
      customOuterTreeCount = treeCountOverride === null ? null : Math.max(0, Math.min(480, Math.round(treeCountOverride)));
    }

    if (preset === 'clean-studio') {
      outerEnvGroup.visible = false;
      for (const im of outerInstTreeMeshes) im.count = 0;
      outerInstShrubMesh.count = 0;
      outerInstGroundCoverMesh.count = 0;
      outerInstVeldGrassMesh.count = 0;
      outerInstShadowMesh.count = 0;
      requestShadowUpdate();
      return;
    }
    outerEnvGroup.visible = true;

    const cfgMap: Record<
      Exclude<OuterEnvironmentPreset, 'clean-studio'>,
      { trees: number; shrubs: number; groundCover: number; veldGrass: number; minR: number; maxR: number; scaleMul: number; seed: number }
    > = {
      'estate-parkland': { trees: 92, shrubs: 185, groundCover: 260, veldGrass: 620, minR: 15.0, maxR: 76, scaleMul: 1.15, seed: 31415 },
      'mediterranean-grove': { trees: 360, shrubs: 420, groundCover: 540, veldGrass: 1150, minR: 13.4, maxR: 86, scaleMul: 1.18, seed: 72913 },
      'golf-fairway': { trees: 42, shrubs: 115, groundCover: 190, veldGrass: 420, minR: 26.0, maxR: 82, scaleMul: 1.28, seed: 55109 },
    };
    const pCfg = cfgMap[preset];
    const targetTrees = customOuterTreeCount !== null ? customOuterTreeCount : pCfg.trees;
    const effectiveMaxR = targetTrees > 180 ? Math.max(pCfg.maxR, 92) : pCfg.maxR;
    let oSeed = pCfg.seed;
    const oRnd = () => {
      oSeed = (oSeed * 16807) % 2147483647;
      return oSeed / 2147483647;
    };

    const speciesCounts = [0, 0, 0, 0];
    let shadowCount = 0;
    let placedTrees = 0;
    const maxTreeAttempts = Math.max(900, targetTrees * 6);
    for (let attempt = 0; attempt < maxTreeAttempts && placedTrees < targetTrees; attempt++) {
      // Golden-angle spiral + organic jitter for natural, evenly scattered grove coverage across all hills!
      const ang = placedTrees * 2.3999632 + (oRnd() - 0.5) * 0.55;
      const dist = pCfg.minR + Math.pow(oRnd(), 0.62) * (effectiveMaxR - pCfg.minR);
      const wx = Math.cos(ang) * dist;
      const wz = Math.sin(ang) * dist;
      if (Math.abs(wx) > 96 || Math.abs(wz) > 96) continue;
      if (!isClearOuterPlantZone(wx, wz)) continue;
      const sc = (0.88 + oRnd() * 0.56) * pCfg.scaleMul;
      const variant = placedTrees % 4;
      if (speciesCounts[variant] >= MAX_TREES_PER_SPECIES) continue;
      const h = (variant === 0 ? 5.65 : variant === 1 ? 5.15 : variant === 2 ? 4.75 : 5.85) * sc * speciesScales[variant];
      const w = h * (variant === 0 ? 0.94 : variant === 1 ? 1.04 : variant === 2 ? 1.07 : 0.92);
      const yBase = getOuterTerrainY(wx, wz) - 0.28;

      _instDummy.position.set(wx, yBase + h * 0.5, wz);
      _instDummy.rotation.set(0, 0, 0);
      _instDummy.scale.set(w, h, 1);
      _instDummy.updateMatrix();
      outerInstTreeMeshes[variant].setMatrixAt(speciesCounts[variant]++, _instDummy.matrix);

      if (shadowCount < MAX_OUTER_SHADOWS) {
        _instDummy.position.set(wx, yBase + 0.04, wz);
        _instDummy.rotation.set(0, 0, 0);
        _instDummy.scale.set(w * 0.76, 1, w * 0.76);
        _instDummy.updateMatrix();
        outerInstShadowMesh.setMatrixAt(shadowCount++, _instDummy.matrix);
      }
      placedTrees++;
    }

    for (let v = 0; v < 4; v++) {
      outerInstTreeMeshes[v].count = speciesCounts[v];
      outerInstTreeMeshes[v].instanceMatrix.needsUpdate = true;
    }

    let placedShrubs = 0;
    const targetShrubs = Math.min(MAX_OUTER_SHRUBS, pCfg.shrubs);
    const maxShrubAttempts = Math.max(1200, targetShrubs * 6);
    for (let attempt = 0; attempt < maxShrubAttempts && placedShrubs < targetShrubs; attempt++) {
      const nearVerge = placedShrubs < Math.floor(targetShrubs * 0.42);
      const ang = placedShrubs * 2.3999632 + (oRnd() - 0.5) * 0.75;
      const dist = nearVerge ? 13.2 + oRnd() * 14.0 : 14.5 + Math.pow(oRnd(), 0.68) * (effectiveMaxR - 14.5) * 0.85;
      const wx = Math.cos(ang) * dist;
      const wz = Math.sin(ang) * dist;
      if (Math.abs(wx) > 96 || Math.abs(wz) > 96) continue;
      if (!isClearOuterPlantZone(wx, wz)) continue;
      const sc = 0.72 + oRnd() * 0.72;
      const h = 1.05 * sc;
      const w = h * 1.55;
      const yBase = getOuterTerrainY(wx, wz) - 0.14;

      _instDummy.position.set(wx, yBase + h * 0.46, wz);
      _instDummy.rotation.set(0, 0, 0);
      _instDummy.scale.set(w, h, 1);
      _instDummy.updateMatrix();
      outerInstShrubMesh.setMatrixAt(placedShrubs++, _instDummy.matrix);

      if (shadowCount < MAX_OUTER_SHADOWS) {
        _instDummy.position.set(wx, yBase + 0.03, wz);
        _instDummy.rotation.set(0, 0, 0);
        _instDummy.scale.set(w * 0.65, 1, w * 0.48);
        _instDummy.updateMatrix();
        outerInstShadowMesh.setMatrixAt(shadowCount++, _instDummy.matrix);
      }
    }
    outerInstShrubMesh.count = placedShrubs;
    outerInstShrubMesh.instanceMatrix.needsUpdate = true;

    let placedGroundCover = 0;
    const targetGc = Math.min(MAX_OUTER_GROUNDCOVER, pCfg.groundCover);
    const maxGcAttempts = Math.max(1400, targetGc * 6);
    for (let attempt = 0; attempt < maxGcAttempts && placedGroundCover < targetGc; attempt++) {
      const nearVerge = placedGroundCover < Math.floor(targetGc * 0.48);
      const ang = placedGroundCover * 2.3999632 + (oRnd() - 0.5) * 0.9;
      const dist = nearVerge ? 13.0 + oRnd() * 15.0 : 14.0 + Math.pow(oRnd(), 0.65) * (effectiveMaxR - 14.0) * 0.82;
      const wx = Math.cos(ang) * dist;
      const wz = Math.sin(ang) * dist;
      if (Math.abs(wx) > 96 || Math.abs(wz) > 96) continue;
      if (!isClearOuterPlantZone(wx, wz)) continue;
      const sc = 0.78 + oRnd() * 0.76;
      const h = 0.76 * sc;
      const w = h * 2.05;
      const yBase = getOuterTerrainY(wx, wz) - 0.12;

      _instDummy.position.set(wx, yBase + h * 0.45, wz);
      _instDummy.rotation.set(0, 0, 0);
      _instDummy.scale.set(w, h, 1);
      _instDummy.updateMatrix();
      outerInstGroundCoverMesh.setMatrixAt(placedGroundCover++, _instDummy.matrix);
    }
    outerInstGroundCoverMesh.count = placedGroundCover;
    outerInstGroundCoverMesh.instanceMatrix.needsUpdate = true;

    // African Highveld Veld Grass: lush golden-straw drifts hugging outside the house perimeter wall (12.2m–28m) + sweeping hills beyond (26m–94m)!
    let placedVeld = 0;
    const targetVeld = Math.min(MAX_OUTER_VELDGRASS, pCfg.veldGrass);
    const maxVeldAttempts = Math.max(2400, targetVeld * 6);
    for (let attempt = 0; attempt < maxVeldAttempts && placedVeld < targetVeld; attempt++) {
      const isOutskirt = placedVeld < Math.floor(targetVeld * 0.42);
      const ang = placedVeld * 2.3999632 + (oRnd() - 0.5) * 0.85;
      const dist = isOutskirt
        ? 12.2 + Math.pow(oRnd(), 0.82) * 15.8
        : 26.0 + Math.pow(oRnd(), 0.72) * (Math.max(effectiveMaxR, 92) - 26.0);
      const wx = Math.cos(ang) * dist;
      const wz = Math.sin(ang) * dist;
      if (Math.abs(wx) > 98 || Math.abs(wz) > 98) continue;
      if (!isClearOuterPlantZone(wx, wz)) continue;
      // Compact, natural golden Highveld veld tussocks (narrower proportions, zero stretched ribbons!)
      const h = isOutskirt ? 0.48 + oRnd() * 0.34 : 0.84 + oRnd() * 0.62;
      const w = h * (1.28 + oRnd() * 0.36);
      const yBase = getOuterTerrainY(wx, wz) - 0.12;

      _instDummy.position.set(wx, yBase + h * 0.45, wz);
      _instDummy.rotation.set(0, 0, 0);
      _instDummy.scale.set(w, h, 1);
      _instDummy.updateMatrix();
      outerInstVeldGrassMesh.setMatrixAt(placedVeld++, _instDummy.matrix);
    }
    outerInstVeldGrassMesh.count = placedVeld;
    outerInstVeldGrassMesh.instanceMatrix.needsUpdate = true;
    outerInstShadowMesh.count = shadowCount;
    outerInstShadowMesh.instanceMatrix.needsUpdate = true;
    rebuildHorizonLoop();
    rebuildOuterRocks();
    requestShadowUpdate();
  };

  const setOuterTreeCount = (count: number | null) => {
    setOuterEnvironment(activeOuterPreset, count);
  };
  const setEnvironmentLoopSettings = (opts: EnvironmentLoopSettings) => {
    if (opts.ringEnabled !== undefined) horizonRingEnabled = opts.ringEnabled;
    if (opts.ringRadius !== undefined) horizonRingRadius = Math.max(52, Math.min(106, opts.ringRadius));
    if (opts.ringDensity !== undefined) horizonRingDensity = Math.max(0, Math.min(MAX_HORIZON_PER_SPECIES * 4, opts.ringDensity));
    if (opts.rockCount !== undefined) rockCountOverride = Math.max(0, Math.min(MAX_OUTER_ROCKS, Math.round(opts.rockCount)));
    if (opts.rockScale !== undefined) rockScaleMul = Math.max(0.35, Math.min(2.4, opts.rockScale));
    if (opts.speciesScales !== undefined) {
      speciesScales = [
        Math.max(0.45, Math.min(2.2, opts.speciesScales[0])),
        Math.max(0.45, Math.min(2.2, opts.speciesScales[1])),
        Math.max(0.45, Math.min(2.2, opts.speciesScales[2])),
        Math.max(0.45, Math.min(2.2, opts.speciesScales[3])),
      ];
      setOuterEnvironment(activeOuterPreset, customOuterTreeCount);
      return;
    }
    rebuildHorizonLoop();
    rebuildOuterRocks();
  };
  setOuterEnvironment('estate-parkland');

  // 1. SITE PLINTH, LAWN (CLEANLY CUT AROUND POOL — ZERO GRASS UNDER POOL!), BOUNDARY WALLS, TRAVERTINE TERRACE & STEPPED POOL
  const lotW = 22.8;
  const lotD = 22.4;
  const poolX = 3.7, poolZ = 7.3, poolW = 6.4, poolD = 2.7, coping = 0.32;
  const poolCutMinX = poolX - poolW / 2 - coping * 0.65;
  const poolCutMaxX = poolX + poolW / 2 + coping * 0.65;
  const poolCutMinZ = poolZ - poolD / 2 - coping * 0.65;
  const poolCutMaxZ = poolZ + poolD / 2 + coping * 0.65;
  const lotMinX = -(lotW - 0.04) / 2;
  const lotMaxX = (lotW - 0.04) / 2;
  const lotMinZ = 0.4 - (lotD - 0.04) / 2;
  const lotMaxZ = 0.4 + (lotD - 0.04) / 2;

  addBox(groundGroup, lotW - 0.56, 0.56, lotD - 0.56, 0, -0.32, 0.4, soilPlinthMat, { castShadow: false });
  // 4 watertight lawn strips framing the pool excavation — zero grass can EVER show through pool water or coping!
  addBox(groundGroup, lotW - 0.04, 0.06, poolCutMinZ - lotMinZ, 0, -0.01, (lotMinZ + poolCutMinZ) / 2, lawnMat, { castShadow: false });
  addBox(groundGroup, lotW - 0.04, 0.06, lotMaxZ - poolCutMaxZ, 0, -0.01, (poolCutMaxZ + lotMaxZ) / 2, lawnMat, { castShadow: false });
  addBox(groundGroup, poolCutMinX - lotMinX, 0.06, poolCutMaxZ - poolCutMinZ, (lotMinX + poolCutMinX) / 2, -0.01, (poolCutMinZ + poolCutMaxZ) / 2, lawnMat, { castShadow: false });
  addBox(groundGroup, lotMaxX - poolCutMaxX, 0.06, poolCutMaxZ - poolCutMinZ, (poolCutMaxX + lotMaxX) / 2, -0.01, (poolCutMinZ + poolCutMaxZ) / 2, lawnMat, { castShadow: false });

  // Perimeter Architectural Concrete Estate Boundary Wall — Embedded 16cm Footings + Exact Lapin Flush L-Joins & Flush Sidewalk Butt!
  const bwH = 1.55;
  const bwFoot = 0.16;
  const bwFullH = bwH + bwFoot;
  const bwCenterY = bwH / 2 - bwFoot / 2;
  const bwT = 0.22;
  const bxL = -lotW / 2 + bwT / 2 + 0.04;
  const bxR = lotW / 2 - bwT / 2 - 0.04;
  const bzS = lotD / 2 + 0.4 - bwT / 2 - 0.04;
  const bzN = -10.65;
  const sideEndZ = bzS - bwT / 2;
  const sideLenZ = Math.max(1, sideEndZ - bzN);
  const sideCz = (bzN + sideEndZ) / 2;
  addBox(groundGroup, bwT, bwFullH, sideLenZ, bxL, bwCenterY, sideCz, concreteMat);
  addBox(groundGroup, bwT, bwFullH, sideLenZ, bxR, bwCenterY, sideCz, concreteMat);
  const southSpan = lotW * 0.42;
  const swStartX = bxL - bwT / 2;
  const seEndX = bxR + bwT / 2;
  addBox(groundGroup, southSpan, bwFullH, bwT, swStartX + southSpan / 2, bwCenterY, bzS, concreteMat);
  addBox(groundGroup, southSpan, bwFullH, bwT, seEndX - southSpan / 2, bwCenterY, bzS, concreteMat);
  const wingLen = Math.max(0.8, 2.2 - bwT / 2);
  addBox(groundGroup, wingLen, bwFullH, bwT, bxL + bwT / 2 + wingLen / 2, bwCenterY, -5.6, concreteMat);
  addBox(groundGroup, wingLen, bwFullH, bwT, bxR - bwT / 2 - wingLen / 2, bwCenterY, -5.6, concreteMat);
  addBox(groundGroup, 1.05, 1.5, 0.07, bxL + bwT / 2 + wingLen / 2, 0.75, -5.56, charcoalMat);
  addBox(groundGroup, 1.05, 1.5, 0.07, bxR - bwT / 2 - wingLen / 2, 0.75, -5.56, charcoalMat);
  const capH = 0.055;
  const capW = bwT + 0.04;
  addBox(groundGroup, capW, capH, sideLenZ, bxL, bwH + capH / 2, sideCz, concreteMat);
  addBox(groundGroup, capW, capH, sideLenZ, bxR, bwH + capH / 2, sideCz, concreteMat);
  addBox(groundGroup, southSpan + 0.04, capH, capW, swStartX + southSpan / 2, bwH + capH / 2, bzS, concreteMat);
  addBox(groundGroup, southSpan + 0.04, capH, capW, seEndX - southSpan / 2, bwH + capH / 2, bzS, concreteMat);

  // Split Travertine Terrace Slabs cleanly around the sunken pool & lawn — flush with North sidewalk (+0.042, zero overlap!)
  addBox(groundGroup, 6.0, 0.16, 10.15, -5.2, 0.06, -0.925, travertineMat, { bimId: 'slab-gf-terrace' });
  addBox(groundGroup, 2.7, 0.16, 14.96, -0.85, 0.06, 1.48, travertineMat, { bimId: 'slab-gf-terrace' });
  addBox(groundGroup, 7.7, 0.16, 11.63, 4.35, 0.06, -0.185, travertineMat, { bimId: 'slab-gf-terrace' });
  addBox(groundGroup, 0.98, 0.16, 3.33, 7.71, 0.06, 7.295, travertineMat, { bimId: 'slab-gf-terrace' });
  addBox(groundGroup, 6.04, 0.064, 4.71, -5.22, 0.01, -8.295, travertineMat, { bimId: 'slab-gf-terrace' });
  addBox(groundGroup, 3.4, 0.064, 2.2, 0.5, 0.01, -9.55, travertineMat, { bimId: 'slab-gf-terrace' });

  const addSteppingStone = (w: number, h: number, d: number, x: number, y: number, z: number, tilesX: number, tilesZ: number) => {
    const tileW = w / (tilesX * 0.5);
    const tileD = d / (tilesZ * 0.5);
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const ny = Math.abs(norm.getY(i));
      const nx = Math.abs(norm.getX(i));
      if (ny > 0.7) {
        uv.setXY(i, (px + w * 0.5) / tileW, (pz + d * 0.5) / tileD);
      } else if (nx > 0.7) {
        uv.setXY(i, (pz + d * 0.5) / tileD, (py + h * 0.5) / tileD);
      } else {
        uv.setXY(i, (px + w * 0.5) / tileW, (py + h * 0.5) / tileW);
      }
    }
    uv.needsUpdate = true;
    const mesh = new THREE.Mesh(geo, travertineMat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    groundGroup.add(mesh);
  };

  for (let i = 0; i < 4; i++) addSteppingStone(1.65, 0.06, 0.42, -1.35, 0.03, 9.28 + i * 0.58, 4, 1);
  for (let i = 0; i < 7; i++) addSteppingStone(0.58, 0.06, 0.42, -9.05, 0.03, -2.8 + i * 1.1, 1, 1);
  for (let i = 0; i < 4; i++) addSteppingStone(1.9, 0.06, 0.36, 0.5, 0.03, -6.35 - i * 0.58, 5, 1);

  // Stepped Rectangular Turquoise Pool (6.4m × 2.7m — small reflective coping border tiles + recessed liner walls + zero-Z-fighting water!)
  addBox(groundGroup, poolW + coping * 2, 0.2, coping, poolX, 0.1, poolZ - poolD / 2 - coping / 2, interiorWhiteTileMat, { bimId: 'slab-gf-terrace' });
  addBox(groundGroup, poolW + coping * 2, 0.2, coping, poolX, 0.1, poolZ + poolD / 2 + coping / 2, interiorWhiteTileMat, { bimId: 'slab-gf-terrace' });
  addBox(groundGroup, coping, 0.2, poolD, poolX - poolW / 2 - coping / 2, 0.1, poolZ, interiorWhiteTileMat, { bimId: 'slab-gf-terrace' });
  addBox(groundGroup, coping, 0.2, poolD, poolX + poolW / 2 + coping / 2, 0.1, poolZ, interiorWhiteTileMat, { bimId: 'slab-gf-terrace' });
  // Recessed pool basin floor & 4 vertical inner ceramic liner walls strictly inside opening (top y=+0.155 < coping top +0.200 -> ZERO Z-fighting!)
  addBox(groundGroup, poolW + 0.04, 0.1, poolD + 0.04, poolX, -0.27, poolZ, poolBasinMat, { castShadow: false });
  addBox(groundGroup, poolW, 0.435, 0.035, poolX, -0.0625, poolZ - poolD / 2 + 0.0175, poolBasinMat, { castShadow: false });
  addBox(groundGroup, poolW, 0.435, 0.035, poolX, -0.0625, poolZ + poolD / 2 - 0.0175, poolBasinMat, { castShadow: false });
  addBox(groundGroup, 0.035, 0.435, poolD - 0.07, poolX - poolW / 2 + 0.0175, -0.0625, poolZ, poolBasinMat, { castShadow: false });
  addBox(groundGroup, 0.035, 0.435, poolD - 0.07, poolX + poolW / 2 - 0.0175, -0.0625, poolZ, poolBasinMat, { castShadow: false });
  for (let s = 0; s < 4; s++) {
    addBox(groundGroup, 0.32, 0.18 - s * 0.035, poolD - 0.08, poolX - poolW / 2 + 0.195 + s * 0.32, -0.1 - s * 0.035, poolZ, travertineMat, { castShadow: false });
  }
  // 3 Symmetrical Recessed Underwater Pool LED Fixtures along North Inner Wall (glow only in Evening mode!)
  const poolLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d8f6ff',
      emissive: new THREE.Color('#74ebff'),
      emissiveIntensity: 0.0,
      roughness: 0.2,
      metalness: 0.1,
      toneMapped: false,
    }),
  );
  poolLedMatRef = poolLedMat;
  const poolLightBezelGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.024, 16));
  const poolLightLensGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.028, 16));
  for (const offX of [-1.75, 0, 1.75]) {
    const bezel = new THREE.Mesh(poolLightBezelGeo, charcoalMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(poolX + offX, -0.08, poolZ - poolD / 2 + 0.042);
    const lens = new THREE.Mesh(poolLightLensGeo, poolLedMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(poolX + offX, -0.08, poolZ - poolD / 2 + 0.046);
    groundGroup.add(bezel, lens);
  }
  // Pool water sits strictly inside coping at y=+0.125 (top +0.137, 6.3cm below coping top +0.200 — zero spillover, zero Z-fighting, zero gap!)
  addBox(groundGroup, poolW - 0.012, 0.024, poolD - 0.012, poolX, 0.125, poolZ, poolWaterMat, { bimId: 'slab-gf-terrace', castShadow: false });

  // 2. GROUND FLOOR STRUCTURE (0.0m -> +3.1m) — WATERTIGHT ZERO-GAP SEGMENTS (1:1 Desktop Sync!)
  const stoneT = 0.36;
  const addSegmentedWallZ = (
    parent: THREE.Object3D,
    x: number,
    thickness: number,
    yBottom: number,
    yTop: number,
    zStart: number,
    zEnd: number,
    openings: { z0: number; z1: number; sillY: number; headY: number; bimId?: string }[],
    mat: THREE.Material,
    wallBimId: string,
  ) => {
    const fullH = yTop - yBottom;
    const sorted = [...openings].sort((a, b) => a.z0 - b.z0);
    let cursor = zStart;
    for (const op of sorted) {
      if (op.z0 > cursor + 0.005) {
        const segD = op.z0 - cursor;
        addBox(parent, thickness, fullH, segD, x, yBottom + fullH / 2, cursor + segD / 2, mat, { bimId: wallBimId });
      }
      const opW = op.z1 - op.z0;
      const opCz = (op.z0 + op.z1) / 2;
      if (op.sillY > yBottom + 0.01) {
        const sillH = op.sillY - yBottom;
        addBox(parent, thickness, sillH, opW, x, yBottom + sillH / 2, opCz, mat, { bimId: wallBimId });
      }
      if (yTop > op.headY + 0.01) {
        const lintelH = yTop - op.headY;
        addBox(parent, thickness, lintelH, opW, x, op.headY + lintelH / 2, opCz, mat, { bimId: wallBimId });
      }
      addGlazedBay(parent, {
        x, y: op.sillY, z: opCz, w: Math.max(0.2, opW - 0.02), h: Math.max(0.2, op.headY - op.sillY),
        bays: 1, axis: 'z', bimId: op.bimId ?? wallBimId,
      });
      cursor = op.z1;
    }
    if (zEnd > cursor + 0.005) {
      const segD = zEnd - cursor;
      addBox(parent, thickness, fullH, segD, x, yBottom + fullH / 2, cursor + segD / 2, mat, { bimId: wallBimId });
    }
  };

  // West Stone Wing + Watertight Ground Floor Roof/Ceiling Slab (capped cleanly below podium slab — zero overlap!)
  addSegmentedWallZ(
    groundGroup, -8.1, stoneT, 0.14, H - 0.165, -5.94, 3.81,
    [
      { z0: -2.92, z1: -1.72, sillY: 0.78, headY: 2.45, bimId: 'wall-gf-west-stone' },
      { z0: 1.88, z1: 3.08, sillY: 0.14, headY: 2.45, bimId: 'wall-gf-west-stone' },
    ],
    limestoneMat, 'wall-gf-west-stone',
  );
  addBox(groundGroup, 5.93, 0.155, 9.75, -5.31, H - 0.08, -1.06, concreteMat, { bimId: 'wall-gf-west-stone' });
  addBox(groundGroup, 1.82, H - 0.165, 0.36, -7.01, (H - 0.165) / 2, 3.6, limestoneMat, { bimId: 'wall-gf-west-stone' });
  addBox(groundGroup, 0.65, H - 0.165, 2.2, -2.55, (H - 0.165) / 2, 2.65, limestoneMat, { bimId: 'wall-gf-west-stone' });
  addGlazedBay(groundGroup, {
    x: -4.48, y: 0.14, z: 3.6, w: 3.28, h: H - 0.18, bays: 3,
    bimId: 'cw-atrium-south', doorId: 'door-west-lounge-slider', doorLabel: 'West Lounge Courtyard Sliders', slidingCenter: true, curtains: true,
  });
  // West Portico Column & Canopy (zero coplanar overlap — 1:1 Desktop Sync)
  const porticoColH = Math.max(2.0, H - 0.42);
  addBox(groundGroup, 0.46, porticoColH, 0.46, -8.06, 0.14 + porticoColH / 2, -6.34, limestoneMat, { bimId: 'wall-gf-west-stone' });
  addBox(groundGroup, 1.38, 0.27, 1.18, -7.66, H - 0.145, -6.28, concreteMat, { bimId: 'box-ff-west-cantilever' });

  // North Slatted Cedar Double Garage (real framed openings + recessed interior backing — zero Z-fighting!)
  const gWallZ = -5.8, gWallT = 0.28, gDoorH = 2.38;
  addBox(groundGroup, 5.52, H - 0.165 - gDoorH, gWallT, -5.16, gDoorH + (H - 0.165 - gDoorH) / 2, gWallZ, cedarMat, { bimId: 'door-garage-west' });
  addBox(groundGroup, 0.34, gDoorH, gWallT, -7.75, gDoorH / 2, gWallZ, cedarMat, { bimId: 'door-garage-west' });
  addBox(groundGroup, 0.3, gDoorH, gWallT, -5.23, gDoorH / 2, gWallZ, cedarMat, { bimId: 'door-garage-west' });
  addBox(groundGroup, 0.48, gDoorH, gWallT, -2.64, gDoorH / 2, gWallZ, cedarMat, { bimId: 'door-garage-west' });

  // Open Illuminated Double Garage Interior Space (X: -7.90..-2.48, Z: -5.66..-0.62 — 1:1 Desktop Sync!)
  const garageFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#7d838b',
      roughness: 0.42,
      metalness: 0.08,
      envMapIntensity: 0.75,
    }),
  );
  const garageLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#fff8e8',
      emissiveIntensity: 2.2,
      roughness: 0.2,
    }),
  );
  const garageStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.55,
      metalness: 0.04,
    }),
  );
  addBox(groundGroup, 5.42, 0.024, 5.02, -5.18, 0.148, -3.14, garageFloorMat, {
    bimId: 'door-garage-west',
    castShadow: false,
  });
  addBox(groundGroup, 0.055, 0.008, 4.15, -5.23, 0.162, -3.18, garageStripeMat, { castShadow: false });
  addBox(groundGroup, 4.95, 0.008, 0.055, -5.18, 0.162, -1.2, garageStripeMat, { castShadow: false });
  addBox(groundGroup, 5.42, H - 0.3, 0.16, -5.18, 0.14 + (H - 0.3) / 2, -0.62, interiorWallMat, {
    bimId: 'wall-gf-west-stone',
  });
  addBox(groundGroup, 3.85, 0.88, 0.58, -5.2, 0.58, -1.0, charcoalMat);
  addBox(groundGroup, 3.9, 0.05, 0.62, -5.2, 1.04, -1.0, warmOakMat);
  addBox(groundGroup, 3.85, 0.72, 0.38, -5.2, 2.24, -0.9, charcoalMat);
  addBox(groundGroup, 0.12, 0.42, 0.28, -7.82, 1.48, -3.2, charcoalMat);
  addBox(groundGroup, 0.03, 0.16, 0.06, -7.75, 1.54, -3.2, garageLedMat, { castShadow: false });
  for (const bx of [-6.48, -3.98]) {
    addBox(groundGroup, 0.2, 0.05, 3.45, bx, H - 0.19, -3.15, charcoalMat, { castShadow: false });
    addBox(groundGroup, 0.12, 0.025, 3.35, bx, H - 0.215, -3.15, garageLedMat, { castShadow: false });
  }
  const garageInteriorLight = new THREE.PointLight(0xfff6e5, 2.5, 11.5, 1.35);
  garageInteriorLight.position.set(-5.18, H - 0.36, -3.15);
  groundGroup.add(garageInteriorLight);
  for (const [gid, gx, label] of [
    ['door-garage-west', -6.48, 'West Cedar Slatted Garage Door'],
    ['door-garage-east', -3.98, 'East Cedar Slatted Garage Door'],
  ] as const) {
    const frameW = 2.2;
    addBox(groundGroup, frameW, 0.06, 0.14, gx, gDoorH - 0.03, gWallZ - 0.05, charcoalMat, { bimId: 'door-garage-west' });
    addBox(groundGroup, 0.06, gDoorH - 0.06, 0.14, gx - frameW / 2 + 0.03, (gDoorH - 0.06) / 2, gWallZ - 0.05, charcoalMat, { bimId: 'door-garage-west' });
    addBox(groundGroup, 0.06, gDoorH - 0.06, 0.14, gx + frameW / 2 - 0.03, (gDoorH - 0.06) / 2, gWallZ - 0.05, charcoalMat, { bimId: 'door-garage-west' });
    const gLeaf = new THREE.Group();
    gLeaf.position.set(gx, 0.06, gWallZ - 0.06);
    groundGroup.add(gLeaf);
    const doorPanel = addBox(gLeaf, 2.06, gDoorH - 0.12, 0.055, 0, (gDoorH - 0.12) / 2, 0, garageDoorWoodMat, { bimId: 'door-garage-west' });
    doorPanel.userData.doorId = gid;
    doorPanel.userData.doorLabel = label;
    doorHitTargets.push(doorPanel);
    const gCtrl: InteractiveDoorController = {
      id: gid, label, kind: 'garage', isOpen: false, progress: 0, target: 0,
      worldPos: [gx, 1.1, gWallZ],
      autoRadius: 4.4,
      updateAnimation(dt) {
        const diff = gCtrl.target - gCtrl.progress;
        if (Math.abs(diff) < 0.002) {
          gCtrl.progress = gCtrl.target;
          gLeaf.position.y = 0.06 + gCtrl.progress * 1.92;
          gLeaf.scale.y = 1 - gCtrl.progress * 0.78;
          return false;
        }
        gCtrl.progress += diff * Math.min(1, dt * 5.2);
        gLeaf.position.y = 0.06 + gCtrl.progress * 1.92;
        gLeaf.scale.y = 1 - gCtrl.progress * 0.78;
        return true;
      },
    };
    doors.push(gCtrl);
  }
  for (const sxPos of [-7.75, -5.23, -2.68]) {
    addBox(groundGroup, 0.1, 0.28, 0.09, sxPos, 1.85, gWallZ - 0.19, charcoalMat);
    addBox(groundGroup, 0.07, 0.04, 0.06, sxPos, 1.69, gWallZ - 0.19, soffitLedMat, { castShadow: false });
    addBox(groundGroup, 0.07, 0.04, 0.06, sxPos, 2.01, gWallZ - 0.19, soffitLedMat, { castShadow: false });
  }

  // East Stone Wing + Watertight Ground Floor Roof/Ceiling Slab (0.000m Z-fighting!)
  addSegmentedWallZ(
    groundGroup, 8.1, stoneT, 0.14, H - 0.165, -5.94, 3.81,
    [
      { z0: -3.34, z1: -2.36, sillY: 1.28, headY: 2.25, bimId: 'wall-gf-east-stone' },
      { z0: -0.9, z1: 0.18, sillY: 0.14, headY: 2.4, bimId: 'wall-gf-east-stone' },
      { z0: 1.08, z1: 2.16, sillY: 0.82, headY: 2.42, bimId: 'wall-gf-east-stone' },
    ],
    limestoneMat, 'wall-gf-east-stone',
  );
  addBox(groundGroup, 5.93, 0.155, 9.75, 5.31, H - 0.08, -1.06, concreteMat, { bimId: 'wall-gf-east-stone' });
  addBox(groundGroup, 1.82, H - 0.165, 0.36, 7.01, (H - 0.165) / 2, 3.6, limestoneMat, { bimId: 'wall-gf-east-stone' });
  addGlazedBay(groundGroup, {
    x: 4.35, y: 0.14, z: 3.6, w: 3.55, h: H - 0.3, bays: 4,
    bimId: 'cw-atrium-south', doorId: 'door-east-lounge-slider', doorLabel: 'East Living Poolside Sliders', slidingCenter: true, curtains: true,
  });
  addBox(groundGroup, 1.62, H - 0.165, 0.36, 7.1, (H - 0.165) / 2, -5.76, limestoneMat, { bimId: 'wall-gf-east-stone' });
  addBox(groundGroup, 0.84, H - 0.165, 0.36, 2.84, (H - 0.165) / 2, -5.76, limestoneMat, { bimId: 'wall-gf-east-stone' });
  addGlazedBay(groundGroup, { x: 4.78, y: 0.14, z: -5.76, w: 3.04, h: H - 0.32, bays: 3, bimId: 'wall-gf-east-stone', curtains: true });

  // Central Atrium + North Cedar Pivot Entry Door & Canopy (tucked cleanly into both wings — zero vertical gap!)
  addGlazedBay(groundGroup, {
    x: 0, y: 0.14, z: 1.8, w: 4.76, h: H - 0.2, bays: 6,
    bimId: 'cw-atrium-south', doorId: 'door-atrium-courtyard-slider', doorLabel: 'Central Atrium Courtyard Sliders', slidingCenter: true,
  });
  addBox(groundGroup, 4.92, 0.3, 0.46, 0, H - 0.02, 1.84, charcoalMat, { bimId: 'cw-atrium-south' });
  // Flush-fitted North Entry Limestone Pier (X: -2.355..-0.225), Pivot Door & Sidelights, and Flush Charcoal Canopy (X: -0.225..+2.355) — 0.000m gaps & 0.000m wall penetration!
  addBox(groundGroup, 2.13, H * 2 - 0.34, 0.44, -1.29, (H * 2 - 0.34) / 2, -4.85, limestoneMat, { bimId: 'wall-gf-west-stone' });
  addGlazedBay(groundGroup, { x: 0.11, y: 0.14, z: -4.85, w: 0.67, h: H - 0.18, bays: 1, bimId: 'door-entry-pivot' });
  addGlazedBay(groundGroup, { x: 2.02, y: 0.14, z: -4.85, w: 0.67, h: H - 0.18, bays: 1, bimId: 'door-entry-pivot' });
  addBox(groundGroup, 1.24, 0.08, 0.14, 1.065, H - 0.08, -4.85, charcoalMat, { bimId: 'door-entry-pivot' });
  const pivotHinge = new THREE.Group();
  pivotHinge.position.set(0.565, 0.14, -4.85);
  groundGroup.add(pivotHinge);
  const pivotLeaf = addBox(pivotHinge, 1.22, H - 0.22, 0.08, 0.50, (H - 0.22) / 2, 0, cedarMat, { bimId: 'door-entry-pivot' });
  addBox(pivotHinge, 0.03, 1.35, 0.16, 0.94, 1.2, 0, charcoalMat);
  pivotLeaf.userData.doorId = 'door-entry-pivot';
  pivotLeaf.userData.doorLabel = 'North Cedar Pivot Entrance Door';
  doorHitTargets.push(pivotLeaf);
  const pCtrl: InteractiveDoorController = {
    id: 'door-entry-pivot', label: 'North Cedar Pivot Entrance Door', kind: 'pivot', isOpen: false, progress: 0, target: 0,
    worldPos: [1.065, 1.14, -4.85],
    autoRadius: 3.2,
    updateAnimation(dt) {
      const diff = pCtrl.target - pCtrl.progress;
      if (Math.abs(diff) < 0.002) {
        pCtrl.progress = pCtrl.target;
        pivotHinge.rotation.y = pCtrl.progress * (Math.PI * 0.44);
        return false;
      }
      pCtrl.progress += diff * Math.min(1, dt * 6.0);
      pivotHinge.rotation.y = pCtrl.progress * (Math.PI * 0.44);
      return true;
    },
  };
  doors.push(pCtrl);
  // Charcoal steel canopy fits dead-flush between Stone Pier (-0.225) and East Cantilever Wall (+2.355) — ZERO wall penetration!
  addBox(groundGroup, 2.58, 0.18, 1.44, 1.065, H - 0.05, -5.58, charcoalMat, { bimId: 'door-entry-pivot' });

  // Modern Extruded 3D Architectural House Number "55" mounted cleanly on Front North Limestone Pier!
  const addExtrudedHouseNumber55 = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const createDigit5Shape = (): THREE.Shape => {
      const s = new THREE.Shape();
      // Crisp geometric modern sans-serif "5" (normalized height 0.24m, width 0.145m)
      s.moveTo(0.135, 0.24);
      s.lineTo(0.015, 0.24);
      s.lineTo(0.008, 0.118);
      s.lineTo(0.044, 0.114);
      s.quadraticCurveTo(0.062, 0.132, 0.084, 0.132);
      s.quadraticCurveTo(0.114, 0.132, 0.114, 0.088);
      s.quadraticCurveTo(0.114, 0.038, 0.072, 0.038);
      s.quadraticCurveTo(0.044, 0.038, 0.030, 0.058);
      s.lineTo(0.0, 0.038);
      s.quadraticCurveTo(0.022, 0.0, 0.074, 0.0);
      s.quadraticCurveTo(0.146, 0.0, 0.146, 0.088);
      s.quadraticCurveTo(0.146, 0.164, 0.088, 0.164);
      s.quadraticCurveTo(0.062, 0.164, 0.042, 0.152);
      s.lineTo(0.046, 0.204);
      s.lineTo(0.135, 0.204);
      s.closePath();
      return s;
    };
    const d5Geo = trackGeo(
      new THREE.ExtrudeGeometry(createDigit5Shape(), {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.0035,
        bevelSize: 0.0025,
        bevelSegments: 2,
      }),
    );
    const numGrp = new THREE.Group();
    numGrp.position.set(x, y, z);
    numGrp.rotation.y = Math.PI; // face North (-Z) toward street arrival!
    const d1 = new THREE.Mesh(d5Geo, balconyRailMetalMat);
    d1.position.set(-0.165, 0, 0);
    d1.castShadow = true;
    const d2 = new THREE.Mesh(d5Geo, balconyRailMetalMat);
    d2.position.set(0.015, 0, 0);
    d2.castShadow = true;
    numGrp.add(d1, d2);
    parent.add(numGrp);
  };
  addExtrudedHouseNumber55(groundGroup, -0.62, 2.02, -4.97);

  // Recessed Centered Architectural Ceiling Downlight Medallions (1 centered fixture in EVERY interior room!)
  const roomLightFixtureGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.024, 18));
  const roomLightTrimGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.17, 0.018, 18));
  for (const [lx, ly, lz] of ROOM_LIGHT_CENTERS) {
    const parentGrp = ly > 3.2 ? firstGroup : groundGroup;
    const ceilingY = ly > 5.6 ? H * 2 - 0.24 : ly > 5.0 ? H * 2 - 0.26 : H - 0.04;
    const trim = new THREE.Mesh(roomLightTrimGeo, charcoalMat);
    trim.position.set(lx, ceilingY, lz);
    const lens = new THREE.Mesh(roomLightFixtureGeo, soffitLedMat);
    lens.position.set(lx, ceilingY - 0.008, lz);
    parentGrp.add(trim, lens);
  }

  // Full-Height Limestone Chimney Stack (+7.35m) with Realistic Open Recessed Flue & Elevated Steel Rain Cap!
  const chimneyH = H * 2 + 1.15;
  const flueDepth = 0.44;
  const chimneyBodyH = chimneyH - flueDepth;
  addBox(groundGroup, 0.96, chimneyBodyH, 1.24, -2.56, chimneyBodyH / 2, 1.72, limestoneMat, { bimId: 'chimney-west-shaft' });
  // Hollow top limestone flue parapet walls leaving open recessed dark chimney cavity (0.56m × 0.84m)
  const flueWallT = 0.20;
  const flueWallY = chimneyBodyH + flueDepth / 2;
  addBox(groundGroup, 0.96, flueDepth, flueWallT, -2.56, flueWallY, 1.72 - 0.62 + flueWallT / 2, limestoneMat, { bimId: 'chimney-west-shaft' });
  addBox(groundGroup, 0.96, flueDepth, flueWallT, -2.56, flueWallY, 1.72 + 0.62 - flueWallT / 2, limestoneMat, { bimId: 'chimney-west-shaft' });
  addBox(groundGroup, flueWallT, flueDepth, 1.24 - flueWallT * 2, -2.56 - 0.48 + flueWallT / 2, flueWallY, 1.72, limestoneMat, { bimId: 'chimney-west-shaft' });
  addBox(groundGroup, flueWallT, flueDepth, 1.24 - flueWallT * 2, -2.56 + 0.48 - flueWallT / 2, flueWallY, 1.72, limestoneMat, { bimId: 'chimney-west-shaft' });
  const flueDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: '#141518', roughness: 0.96, metalness: 0.05 }));
  addBox(groundGroup, 0.56, 0.06, 0.84, -2.56, chimneyBodyH + 0.03, 1.72, flueDarkMat, { bimId: 'chimney-west-shaft', castShadow: false });
  // Elevated Charcoal Steel Rain Cap supported by 4 corner posts (real daylight visible through open chimney hood!)
  const capLiftH = 0.22;
  for (const [px, pz] of [[-0.40, -0.54], [0.40, -0.54], [-0.40, 0.54], [0.40, 0.54]]) {
    addBox(groundGroup, 0.055, capLiftH, 0.055, -2.56 + px, chimneyH + capLiftH / 2, 1.72 + pz, charcoalMat, { bimId: 'chimney-west-shaft' });
  }
  addBox(groundGroup, 1.12, 0.09, 1.4, -2.56, chimneyH + capLiftH + 0.045, 1.72, charcoalMat, { bimId: 'chimney-west-shaft' });

  // Interactive Swinging Interior Doors Helper (1:1 Desktop Sync — Ground + First Floor!)
  const addInteriorSwingingDoor = (opts: {
    parent: THREE.Object3D;
    id: string;
    label: string;
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
    axis: 'x' | 'z';
    swingSign?: 1 | -1;
  }) => {
    const { parent, id, label, x, y, z, width, height, axis, swingSign = 1 } = opts;
    const frameDepth = 0.19, frameT = 0.045;
    const leafW = width - frameT * 2;
    const leafH = height - frameT - 0.015;
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    if (axis === 'z') grp.rotation.y = Math.PI / 2;
    parent.add(grp);

    addBox(grp, width, frameT, frameDepth, 0, height - frameT / 2, 0, charcoalMat, { bimId: 'door-entry-pivot' });
    addBox(grp, frameT, height - frameT, frameDepth, -width / 2 + frameT / 2, (height - frameT) / 2, 0, charcoalMat, { bimId: 'door-entry-pivot' });
    addBox(grp, frameT, height - frameT, frameDepth, width / 2 - frameT / 2, (height - frameT) / 2, 0, charcoalMat, { bimId: 'door-entry-pivot' });

    const hinge = new THREE.Group();
    hinge.position.set(-leafW / 2, 0.01, 0);
    grp.add(hinge);
    const leafMesh = addBox(hinge, leafW, leafH, 0.048, leafW / 2, leafH / 2, 0, warmOakMat, { bimId: 'door-entry-pivot' });
    addBox(hinge, 0.13, 0.024, 0.09, leafW - 0.14, 1.02, 0, charcoalMat);
    addBox(hinge, 0.045, 0.09, 0.06, leafW - 0.09, 1.02, 0, charcoalMat);

    leafMesh.userData.doorId = id;
    leafMesh.userData.doorLabel = label;
    doorHitTargets.push(leafMesh);
    const ctrl: InteractiveDoorController = {
      id, label, kind: 'pivot', isOpen: false, progress: 0, target: 0,
      worldPos: [x, y + 1.0, z],
      autoRadius: 2.5,
      updateAnimation(dt) {
        const diff = ctrl.target - ctrl.progress;
        if (Math.abs(diff) < 0.002) {
          ctrl.progress = ctrl.target;
          hinge.rotation.y = ctrl.progress * swingSign * (Math.PI * 0.46);
          return false;
        }
        ctrl.progress += diff * Math.min(1, dt * 6.5);
        hinge.rotation.y = ctrl.progress * swingSign * (Math.PI * 0.46);
        return true;
      },
    };
    doors.push(ctrl);
  };

  const addInteriorPartitionZ = (
    parent: THREE.Object3D,
    x: number,
    yBottom: number,
    yTop: number,
    zStart: number,
    zEnd: number,
    doorSpecs: { id: string; label: string; zCenter: number; width?: number; height?: number; swingSign?: 1 | -1 }[],
    mat: THREE.Material = interiorWallMat,
  ) => {
    const t = 0.15;
    const fullH = yTop - yBottom;
    const sorted = [...doorSpecs].sort((a, b) => a.zCenter - b.zCenter);
    let cursor = zStart;
    for (const d of sorted) {
      const dw = d.width ?? 0.94;
      const dh = Math.min(fullH - 0.14, d.height ?? 2.22);
      const z0 = d.zCenter - dw / 2;
      const z1 = d.zCenter + dw / 2;
      if (z0 > cursor + 0.01) addBox(parent, t, fullH, z0 - cursor, x, yBottom + fullH / 2, (cursor + z0) / 2, mat);
      if (yTop > yBottom + dh + 0.01) addBox(parent, t, yTop - (yBottom + dh), dw, x, yBottom + dh + (yTop - (yBottom + dh)) / 2, d.zCenter, mat);
      addInteriorSwingingDoor({ parent, id: d.id, label: d.label, x, y: yBottom, z: d.zCenter, width: dw, height: dh, axis: 'z', swingSign: d.swingSign ?? 1 });
      cursor = z1;
    }
    if (zEnd > cursor + 0.01) addBox(parent, t, fullH, zEnd - cursor, x, yBottom + fullH / 2, (cursor + zEnd) / 2, mat);
  };

  const addInteriorPartitionX = (
    parent: THREE.Object3D,
    z: number,
    yBottom: number,
    yTop: number,
    xStart: number,
    xEnd: number,
    doorSpec: { id: string; label: string; xCenter: number; width?: number; height?: number; swingSign?: 1 | -1 },
    mat: THREE.Material = interiorWallMat,
  ) => {
    const t = 0.15;
    const fullH = yTop - yBottom;
    const dw = doorSpec.width ?? 0.94;
    const dh = Math.min(fullH - 0.14, doorSpec.height ?? 2.22);
    const x0 = doorSpec.xCenter - dw / 2;
    const x1 = doorSpec.xCenter + dw / 2;
    if (x0 > xStart + 0.01) addBox(parent, x0 - xStart, fullH, t, (xStart + x0) / 2, yBottom + fullH / 2, z, mat);
    if (yTop > yBottom + dh + 0.01) addBox(parent, dw, yTop - (yBottom + dh), t, doorSpec.xCenter, yBottom + dh + (yTop - (yBottom + dh)) / 2, z, mat);
    addInteriorSwingingDoor({ parent, id: doorSpec.id, label: doorSpec.label, x: doorSpec.xCenter, y: yBottom, z, width: dw, height: dh, axis: 'x', swingSign: doorSpec.swingSign ?? 1 });
    if (xEnd > x1 + 0.01) addBox(parent, xEnd - x1, fullH, t, (x1 + xEnd) / 2, yBottom + fullH / 2, z, mat);
  };

  // Watertight East Inner Courtyard Cedar Return Pier sealing East edge of 6-Bay Atrium (x=+2.38, z=+1.80) to East Sliders (x=+2.58, z=+3.60) — 0.000m gap!
  addBox(groundGroup, 0.44, H - 0.02, 2.08, 2.48, (H + 0.14) / 2, 2.68, cedarMat, { bimId: 'wall-gf-east-stone' });

  // Ground Floor Interior Partitions with 5 Clickable Swinging Interior Doors (1:1 Desktop Sync!)
  addInteriorPartitionZ(groundGroup, -2.42, 0.14, H - 0.16, -5.6, 1.55, [
    { id: 'int-door-gf-garage', label: 'Interior Garage Hall Door', zCenter: -3.35, swingSign: -1 },
    { id: 'int-door-gf-west-lounge', label: 'Interior West Lounge Door', zCenter: 0.55, swingSign: -1 },
  ]);
  addInteriorPartitionZ(groundGroup, 2.42, 0.14, H - 0.16, -5.6, 1.55, [
    { id: 'int-door-gf-east-guest', label: 'Interior Ground Guest Suite Door', zCenter: -4.15, swingSign: 1 },
    { id: 'int-door-gf-east-kitchen', label: 'Interior Kitchen & Dining Door', zCenter: -1.55, swingSign: 1 },
  ]);
  addInteriorPartitionX(
    groundGroup, -0.4, 0.14, H - 0.16, 2.55, 7.88,
    { id: 'int-door-gf-pantry', label: 'Interior Living / Kitchen Cedar Door', xCenter: 3.45, swingSign: 1 },
    cedarMat,
  );

  // Reflective Interior Floor Tiles: Darker Charcoal-Slate for Guest Bedroom; Bright Polished White Porcelain for Lounge, Atrium & Kitchen!
  addBox(groundGroup, 5.4, 0.016, 5.08, 5.21, 0.148, -3.02, bedroomTileMat, { castShadow: false });
  addBox(groundGroup, 5.42, 0.016, 4.02, -5.2, 0.148, 1.48, interiorWhiteTileMat, { castShadow: false });
  addBox(groundGroup, 4.7, 0.016, 6.46, 0, 0.148, -1.5, interiorWhiteTileMat, { castShadow: false });
  addBox(groundGroup, 5.4, 0.016, 3.84, 5.21, 0.148, 1.6, interiorWhiteTileMat, { castShadow: false });

  // Movable Furniture & Luxury Beds Map (live-synced 1:1 with Interactive Floor Plan Drag/Rotate!)
  const movableFurnitureMap = new Map<string, THREE.Group>();
  const crispLinenMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f7f5f0', roughness: 0.86, metalness: 0.01 }));
  const addLuxuryBed = (id: string, parent: THREE.Object3D, cx: number, yFloor: number, cz: number, w = 2.0, d = 2.15, rotY = 0) => {
    const bg = new THREE.Group();
    bg.position.set(cx, yFloor, cz);
    bg.rotation.y = rotY;
    parent.add(bg);
    movableFurnitureMap.set(id, bg);
    // Low architectural oak platform base + recessed shadow plinth
    addBox(bg, w + 0.14, 0.22, d + 0.08, 0, 0.11, 0, warmOakMat);
    // Upholstered linen headboard (North edge)
    addBox(bg, w + 0.22, 1.05, 0.12, 0, 0.525, -d / 2 - 0.02, warmFabricMat);
    // Plush mattress + crisp white duvet + folded warm throw blanket at foot
    addBox(bg, w - 0.04, 0.28, d - 0.06, 0, 0.34, 0.02, crispLinenMat);
    addBox(bg, w + 0.04, 0.14, d * 0.72, 0, 0.46, 0.24, crispLinenMat);
    addBox(bg, w + 0.06, 0.06, 0.52, 0, 0.52, d * 0.32, accentPillowMat);
    // Twin plush pillows
    addBox(bg, w * 0.42, 0.16, 0.44, -w * 0.24, 0.56, -d / 2 + 0.36, crispLinenMat);
    addBox(bg, w * 0.42, 0.16, 0.44, w * 0.24, 0.56, -d / 2 + 0.36, crispLinenMat);
    // Twin bedside oak pedestals
    addBox(bg, 0.44, 0.42, 0.42, -w / 2 - 0.36, 0.21, -d / 2 + 0.24, warmOakMat);
    addBox(bg, 0.44, 0.42, 0.42, w / 2 + 0.36, 0.21, -d / 2 + 0.24, warmOakMat);
  };

  const addDesignerSofa = (id: string, cx: number, cz: number, w: number, rotY = 0, withCoffeeTable = false) => {
    const sg = new THREE.Group();
    sg.position.set(cx, 0.14, cz);
    sg.rotation.y = rotY;
    furnitureGroup.add(sg);
    movableFurnitureMap.set(id, sg);
    addBox(sg, w - 0.08, 0.08, 0.86, 0, 0.14, 0, warmOakMat);
    for (const [lx, lz] of [[-w / 2 + 0.12, -0.36], [w / 2 - 0.12, -0.36], [-w / 2 + 0.12, 0.36], [w / 2 - 0.12, 0.36]]) {
      addBox(sg, 0.05, 0.1, 0.05, lx, 0.05, lz, charcoalMat);
    }
    const nCush = 3;
    const cw = (w - 0.32) / nCush;
    for (let i = 0; i < nCush; i++) {
      const ux = -(w - 0.32) / 2 + (i + 0.5) * cw;
      addBox(sg, cw - 0.025, 0.18, 0.78, ux, 0.27, 0.04, warmFabricMat);
      addBox(sg, cw - 0.03, 0.36, 0.16, ux, 0.52, -0.32, warmFabricMat);
    }
    addBox(sg, 0.14, 0.44, 0.88, -w / 2 + 0.07, 0.38, 0, warmFabricMat);
    addBox(sg, 0.14, 0.44, 0.88, w / 2 - 0.07, 0.38, 0, warmFabricMat);
    addBox(sg, 0.34, 0.3, 0.11, -w / 2 + 0.34, 0.48, -0.16, accentPillowMat);
    addBox(sg, 0.34, 0.3, 0.11, w / 2 - 0.34, 0.48, -0.16, accentPillowMat);
    if (withCoffeeTable) {
      addBox(sg, 1.15, 0.05, 0.72, 0, 0.32, 0.92, warmOakMat);
      for (const [lx, lz] of [[-0.48, -0.28], [0.48, -0.28], [-0.48, 0.28], [0.48, 0.28]]) {
        addBox(sg, 0.04, 0.3, 0.04, lx, 0.15, 0.92 + lz, charcoalMat);
      }
    }
  };
  addDesignerSofa('sofa-west', -4.6, 1.8, 2.35, 0, true);
  addDesignerSofa('sofa-atrium', 0.0, 0.15, 2.8, 0);
  addDesignerSofa('sofa-east', 4.4, 1.85, 2.4, 0);
  addLuxuryBed('bed-guest-gf', furnitureGroup, 5.2, 0.156, -2.85, 1.95, 2.15, 0);

  {
    const chGrp = new THREE.Group();
    chGrp.position.set(0, H * 2 - 0.22, 1.15);
    furnitureGroup.add(chGrp);
    const stem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 2.25, 8)), brassMat);
    stem.position.y = -1.12;
    chGrp.add(stem);
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.58, 0.018, 10, 28)), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -2.25;
    chGrp.add(ring);
    for (let gIdx = 0; gIdx < 4; gIdx++) {
      const a = (gIdx / 4) * Math.PI * 2 + 0.4;
      const globe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 10)), soffitLedMat);
      globe.position.set(Math.cos(a) * 0.58, -2.32, Math.sin(a) * 0.58);
      chGrp.add(globe);
    }
    // Warm emissive chandelier glow light illuminating the double-height atrium & staircase
    const chGlow = new THREE.PointLight(0xffd794, 2.2, 10.5, 1.45);
    chGlow.position.set(0, -2.35, 0);
    chGrp.add(chGlow);
    interiorGlowLights.push(chGlow);
  }

  {
    const diningGrp = new THREE.Group();
    diningGrp.position.set(0, 0.14, 4.25);
    furnitureGroup.add(diningGrp);
    movableFurnitureMap.set('dining-courtyard', diningGrp);
    const tblW = 2.65;
    const tblD = 1.12;
    const planks = 5;
    const plankD = (tblD - 0.04) / planks;
    for (let p = 0; p < planks; p++) {
      const pz = -tblD / 2 + 0.02 + (p + 0.5) * plankD;
      addBox(diningGrp, tblW, 0.055, plankD - 0.012, 0, 0.73, pz, warmOakMat);
    }
    addBox(diningGrp, tblW - 0.24, 0.06, tblD - 0.22, 0, 0.67, 0, warmOakMat);
    for (const [lx, lz] of [[-1.12, -0.42], [1.12, -0.42], [-1.12, 0.42], [1.12, 0.42]]) {
      addBox(diningGrp, 0.065, 0.72, 0.065, lx, 0.34, lz, warmOakMat);
    }
    addBox(diningGrp, 2.24, 0.045, 0.05, 0, 0.18, 0, warmOakMat);

    const addDiningChair = (cx: number, cz: number, rotY: number) => {
      const cg = new THREE.Group();
      cg.position.set(cx, 0, cz);
      cg.rotation.y = rotY;
      diningGrp.add(cg);
      for (const [lx, lz] of [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.21], [0.21, 0.21]]) {
        addBox(cg, 0.036, 0.42, 0.036, lx, 0.21, lz, warmOakMat);
      }
      addBox(cg, 0.48, 0.04, 0.46, 0, 0.41, 0, warmOakMat);
      addBox(cg, 0.44, 0.075, 0.43, 0, 0.465, 0.01, warmFabricMat);
      addBox(cg, 0.48, 0.34, 0.055, 0, 0.65, -0.21, warmFabricMat);
      addBox(cg, 0.05, 0.24, 0.44, -0.225, 0.56, 0, warmOakMat);
      addBox(cg, 0.05, 0.24, 0.44, 0.225, 0.56, 0, warmOakMat);
      addBox(cg, 0.4, 0.26, 0.07, 0, 0.62, -0.15, warmFabricMat);
    };
    for (const ox of [-0.76, 0, 0.76]) {
      addDiningChair(ox, 0.74, Math.PI);
      addDiningChair(ox, -0.74, 0);
    }
    addDiningChair(-1.58, 0, Math.PI / 2);
    addDiningChair(1.58, 0, -Math.PI / 2);
  }

  for (const [lId, lx] of [['lounger-left', 3.55], ['lounger-right', 5.25]] as const) {
    const lg = new THREE.Group();
    lg.position.set(lx, 0.14, 4.7);
    furnitureGroup.add(lg);
    movableFurnitureMap.set(lId, lg);
    for (const [px, pz] of [[-0.31, -0.64], [0.31, -0.64], [-0.31, 0.64], [0.31, 0.64]]) {
      addBox(lg, 0.055, 0.18, 0.055, px, 0.09, pz, warmOakMat);
    }
    addBox(lg, 0.74, 0.065, 1.56, 0, 0.205, 0, warmOakMat);
    addBox(lg, 0.68, 0.11, 1.02, 0, 0.29, 0.24, warmFabricMat);
    const backGrp = new THREE.Group();
    backGrp.position.set(0, 0.24, -0.26);
    backGrp.rotation.x = 0.48;
    lg.add(backGrp);
    addBox(backGrp, 0.72, 0.045, 0.62, 0, 0.02, -0.31, warmOakMat);
    addBox(backGrp, 0.68, 0.105, 0.58, 0, 0.095, -0.3, warmFabricMat);
    const bolster = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.54, 12)), accentPillowMat);
    bolster.rotation.z = Math.PI / 2;
    bolster.position.set(0, 0.18, -0.46);
    bolster.castShadow = true;
    backGrp.add(bolster);
  }
  const sideTblGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.21, 0.0),
        new THREE.Vector2(0.22, 0.05),
        new THREE.Vector2(0.15, 0.20),
        new THREE.Vector2(0.23, 0.36),
        new THREE.Vector2(0.24, 0.40),
        new THREE.Vector2(0.0, 0.40),
      ],
      18,
    ),
  );
  const sideTbl = new THREE.Mesh(sideTblGeo, warmOakMat);
  sideTbl.position.set(4.4, 0.14, 4.7);
  sideTbl.castShadow = true;
  sideTbl.receiveShadow = true;
  furnitureGroup.add(sideTbl);
  addPottedPlant(furnitureGroup, -1.62, 0.14, 2.48, 1.02);
  addPottedPlant(furnitureGroup, 1.62, 0.14, 2.48, 0.98);
  addPottedPlant(furnitureGroup, 1.92, 0.14, 4.18, 0.64);
  addPottedPlant(furnitureGroup, 6.75, 0.14, 2.35, 0.96);
  // Grounded cleanly on lawn (y = 0.0) next to West stone pier — clear of side gate doorway & zero wall penetration!
  addPottedPlant(furnitureGroup, -8.56, 0.0, -6.38, 0.88);
  addPottedPlant(furnitureGroup, 1.78, 0.14, -5.58, 0.84);

  for (let st = 0; st < 13; st++) {
    addBox(groundGroup, 1.25, 0.07, 0.28, -1.25, 0.24 + st * (H / 13), -0.8 - st * 0.25, warmOakMat);
  }

  // 3. FIRST FLOOR CANTILEVERED CONCRETE PICTURE-FRAME BOXES (+3.1m -> +6.2m)
  const fT = 0.36;
  const buildCantileveredWingBox = (side: 'west' | 'east') => {
    const sign = side === 'west' ? -1 : 1;
    const boxCenterX = sign * 4.88;
    const boxW = 5.05;
    const zSouth = 4.45;
    const zNorth = -6.0;
    const boxD = zSouth - zNorth;
    const boxCenterZ = (zSouth + zNorth) / 2;
    const bimBoxId = side === 'west' ? 'box-ff-west-cantilever' : 'box-ff-east-cantilever';

    addBox(firstGroup, boxW, fT, boxD, boxCenterX, H + fT / 2, boxCenterZ, concreteMat, { bimId: bimBoxId });
    // Upper concrete ceiling/roof slab placed in roofGroup so hiding Roof (L3) or enabling Dollhouse lifts the entire roof cleanly!
    addBox(roofGroup, boxW, fT, boxD, boxCenterX, H * 2 - fT / 2, boxCenterZ, concreteMat, { bimId: 'roof-main-parapet' });
    // Darker Reflective Charcoal-Slate Tile Floor across both Upper Bedroom Suites (0.008m proud of slab — zero Z-fighting!)
    addBox(firstGroup, boxW - fT * 2 - 0.04, 0.014, boxD - 2.94, boxCenterX, H + fT + 0.007, boxCenterZ - 0.07, bedroomTileMat, { castShadow: false });
    // Small-Tile Light Reflective Porcelain Floors on BOTH Recessed South & North Balconies!
    addBox(firstGroup, boxW - fT * 2 - 0.04, 0.014, 1.50, boxCenterX, H + fT + 0.007, zSouth - 0.77, interiorWhiteTileMat, { castShadow: false });
    addBox(firstGroup, boxW - fT * 2 - 0.04, 0.014, 1.38, boxCenterX, H + fT + 0.007, zNorth + 0.71, interiorWhiteTileMat, { castShadow: false });

    const innerX = sign * (4.88 - 2.525 + 0.18);
    const outerX = sign * (4.88 + 2.525 - 0.18);
    const innerSpanH = H - fT * 2;
    const innerCenterY = H + H / 2;

    addBox(firstGroup, fT, innerSpanH, 1.54, outerX, innerCenterY, zSouth - 0.77, concreteMat, { bimId: bimBoxId });
    addBox(firstGroup, fT, innerSpanH, 2.69, innerX, innerCenterY, zSouth - 1.345, concreteMat, { bimId: bimBoxId });
    addBox(firstGroup, fT, innerSpanH, 1.42, outerX, innerCenterY, zNorth + 0.71, concreteMat, { bimId: bimBoxId });
    addBox(firstGroup, fT, innerSpanH, 1.44, innerX, innerCenterY, zNorth + 0.72, concreteMat, { bimId: bimBoxId });

    const linerT = 0.08;
    const recessW = boxW - fT * 2 - 0.01;
    const innerSideX = sign * (4.88 - 2.525 + fT + linerT / 2 + 0.005);
    const outerSideX = sign * (4.88 + 2.525 - fT - linerT / 2 - 0.005);
    const sideLinerH = innerSpanH - 0.068;
    const sideLinerY = H + fT + sideLinerH / 2 + 0.002;

    addBox(firstGroup, linerT, sideLinerH, 1.48, innerSideX, sideLinerY, zSouth - 0.8, cedarMat, { bimId: 'wall-ff-east-cedar' });
    addBox(firstGroup, linerT, sideLinerH, 1.48, outerSideX, sideLinerY, zSouth - 0.8, cedarMat, { bimId: 'wall-ff-east-cedar' });
    addBox(firstGroup, recessW, 0.058, 1.48, boxCenterX, H * 2 - fT - 0.032, zSouth - 0.8, cedarMat, { bimId: 'wall-ff-east-cedar' });
    addBox(firstGroup, 0.14, 0.025, 0.14, boxCenterX - 0.9, H * 2 - fT - 0.072, zSouth - 0.65, soffitLedMat, { castShadow: false });
    addBox(firstGroup, 0.14, 0.025, 0.14, boxCenterX + 0.9, H * 2 - fT - 0.072, zSouth - 0.65, soffitLedMat, { castShadow: false });

    addBox(firstGroup, linerT, sideLinerH, 1.34, innerSideX, sideLinerY, zNorth + 0.72, cedarMat, { bimId: 'wall-ff-east-cedar' });
    addBox(firstGroup, linerT, sideLinerH, 1.34, outerSideX, sideLinerY, zNorth + 0.72, cedarMat, { bimId: 'wall-ff-east-cedar' });
    addBox(firstGroup, recessW, 0.058, 1.34, boxCenterX, H * 2 - fT - 0.032, zNorth + 0.72, cedarMat, { bimId: 'wall-ff-east-cedar' });
    addBox(firstGroup, 0.14, 0.025, 0.14, boxCenterX - 0.9, H * 2 - fT - 0.072, zNorth + 0.58, soffitLedMat, { castShadow: false });
    addBox(firstGroup, 0.14, 0.025, 0.14, boxCenterX + 0.9, H * 2 - fT - 0.072, zNorth + 0.58, soffitLedMat, { castShadow: false });

    addGlazedBay(firstGroup, {
      x: boxCenterX, y: H + fT, z: zSouth - 1.52, w: recessW - 0.06, h: innerSpanH - 0.04, bays: 3,
      bimId: bimBoxId, doorId: `door-ff-${side}-balcony`, doorLabel: `${side === 'west' ? 'Master Suite' : 'East Suite'} Balcony Sliders`, slidingCenter: true, curtains: true,
    });
    addGlazedBay(firstGroup, {
      x: boxCenterX, y: H + fT, z: zNorth + 1.38, w: recessW - 0.06, h: innerSpanH - 0.04, bays: 3, bimId: bimBoxId, curtains: true,
    });

    for (const bz of [zSouth - 0.14, zNorth + 0.14]) {
      const rw = recessW - 0.04;
      addBox(firstGroup, rw, 1.02, 0.022, boxCenterX, H + fT + 0.51, bz, balconyGlassMat, { bimId: 'rail-ff-west-south', castShadow: false });
      // Black Anodized Metal PBR Top Handrail, Bottom Shoe Channel & Slim Vertical Stanchions
      addBox(firstGroup, rw + 0.02, 0.036, 0.048, boxCenterX, H + fT + 1.032, bz, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
      addBox(firstGroup, rw + 0.02, 0.046, 0.052, boxCenterX, H + fT + 0.023, bz, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
      for (const px of [-rw / 2 + 0.018, 0, rw / 2 - 0.018]) {
        addBox(firstGroup, 0.034, 1.032, 0.044, boxCenterX + px, H + fT + 0.516, bz, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
      }
    }
    addPottedPlant(firstGroup, boxCenterX + sign * 1.62, H + fT, zSouth - 0.62, 0.86);
    addPottedPlant(firstGroup, boxCenterX + sign * 1.55, H + fT, zNorth + 0.62, 0.78);
    if (side === 'west') {
      const chGrp = new THREE.Group();
      chGrp.position.set(boxCenterX - sign * 0.92, H + fT, zSouth - 0.84);
      firstGroup.add(chGrp);
      movableFurnitureMap.set('chair-balcony-l2', chGrp);
      addBox(chGrp, 0.68, 0.14, 0.66, 0, 0.3, 0, warmFabricMat);
      addBox(chGrp, 0.68, 0.36, 0.14, 0, 0.52, -0.26, warmFabricMat);
      addBox(chGrp, 0.08, 0.24, 0.62, -0.31, 0.42, 0, warmFabricMat);
      addBox(chGrp, 0.08, 0.24, 0.62, 0.31, 0.42, 0, warmFabricMat);
      for (const [lx, lz] of [[-0.28, -0.26], [0.28, -0.26], [-0.28, 0.26], [0.28, 0.26]]) {
        addBox(chGrp, 0.04, 0.23, 0.04, lx, 0.115, lz, warmOakMat);
      }
      // Sculpted Level 2 Master Suite King Bed (movable from Floor Plan!)
      addLuxuryBed('bed-master-l2', firstGroup, boxCenterX, H + fT + 0.014, -0.65, 2.1, 2.2, 0);
    } else {
      // Sculpted Level 2 East Suite Queen Beds (Bed 2 & Bed 3 — movable from Floor Plan!)
      addLuxuryBed('bed-suite2-l2', firstGroup, boxCenterX, H + fT + 0.014, 0.95, 1.85, 2.1, 0);
      addLuxuryBed('bed-suite3-l2', firstGroup, boxCenterX, H + fT + 0.014, -2.55, 1.85, 2.1, 0);
    }

    const outerWallX = sign * (4.88 + 2.525 - 0.17);
    const wallZ0 = zNorth + 1.36;
    const wallZ1 = zSouth - 1.50;
    if (side === 'west') {
      addSegmentedWallZ(
        firstGroup, outerWallX, 0.26, H + fT, H * 2 - fT, wallZ0, wallZ1,
        [{ z0: -2.21, z1: -1.29, sillY: H + fT + 0.55, headY: H * 2 - fT - 0.35, bimId: 'wall-ff-east-cedar' }],
        cedarMat, 'wall-ff-east-cedar',
      );
    } else {
      addSegmentedWallZ(
        firstGroup, outerWallX, 0.26, H + fT, H * 2 - fT, wallZ0, wallZ1,
        [
          { z0: -2.94, z1: -2.02, sillY: H + fT + 0.52, headY: H * 2 - fT - 0.3, bimId: 'wall-ff-east-cedar' },
          { z0: -0.18, z1: 0.74, sillY: H + fT + 0.42, headY: H * 2 - fT - 0.24, bimId: 'wall-ff-east-cedar' },
        ],
        cedarMat, 'wall-ff-east-cedar',
      );
    }
    if (side === 'west') {
      addInteriorPartitionZ(firstGroup, innerX, H + fT, H * 2 - fT, wallZ0, wallZ1, [
        { id: 'int-door-ff-master', label: 'First Floor Master Suite Door', zCenter: -0.1, height: 2.16, swingSign: -1 },
      ]);
      addInteriorPartitionX(firstGroup, -2.65, H + fT, H * 2 - fT, outerWallX + 0.14, innerX - 0.12, {
        id: 'int-door-ff-master-bath', label: 'Master En-Suite Bathroom Door', xCenter: -4.85, height: 2.16, swingSign: -1,
      });
    } else {
      addInteriorPartitionZ(firstGroup, innerX, H + fT, H * 2 - fT, wallZ0, wallZ1, [
        { id: 'int-door-ff-bed3', label: 'First Floor Bedroom 3 Door', zCenter: -3.15, height: 2.16, swingSign: 1 },
        { id: 'int-door-ff-bed2', label: 'First Floor Bedroom 2 Door', zCenter: -0.1, height: 2.16, swingSign: 1 },
      ]);
      addInteriorPartitionX(firstGroup, -1.35, H + fT, H * 2 - fT, innerX + 0.12, outerWallX - 0.14, {
        id: 'int-door-ff-east-bath', label: 'East Suite Bathroom Door', xCenter: 4.85, height: 2.16, swingSign: 1,
      });
    }
  };

  buildCantileveredWingBox('west');
  buildCantileveredWingBox('east');

  // Upper Central Glazed Atrium Bridge (Flush at yTop = H + fT with Open Stairwell Cutout + Frosted Glass & Black Metal PBR Balustrades — 1:1 Desktop Sync!)
  const bridgeT = 0.26;
  const bridgeY = H + fT - bridgeT / 2;
  const railY = H + fT + 0.51;
  const railTopY = H + fT + 1.035;
  addBox(firstGroup, 4.86, bridgeT, 0.97, 0, bridgeY, -4.365, concreteMat, { bimId: 'cw-atrium-south' });
  addBox(firstGroup, 3.01, bridgeT, 3.2, 0.925, bridgeY, -2.28, concreteMat, { bimId: 'cw-atrium-south' });
  addBox(firstGroup, 0.51, bridgeT, 3.2, -2.175, bridgeY, -2.28, concreteMat, { bimId: 'cw-atrium-south' });
  addBox(firstGroup, 4.86, bridgeT, 1.16, 0, bridgeY, -0.1, concreteMat, { bimId: 'cw-atrium-south' });
  addBox(firstGroup, 4.66, 1.02, 0.024, 0, railY, 0.44, balconyGlassMat, { bimId: 'rail-ff-west-south', castShadow: false });
  addBox(firstGroup, 4.68, 0.036, 0.048, 0, railTopY, 0.44, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
  addBox(firstGroup, 4.68, 0.042, 0.05, 0, H + fT + 0.021, 0.44, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
  addBox(firstGroup, 0.024, 1.02, 3.2, -0.58, railY, -2.28, balconyGlassMat, { bimId: 'rail-ff-west-south', castShadow: false });
  addBox(firstGroup, 0.048, 0.036, 3.24, -0.58, railTopY, -2.28, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
  addBox(firstGroup, 0.05, 0.042, 3.24, -0.58, H + fT + 0.021, -2.28, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
  addBox(firstGroup, 1.34, 1.02, 0.024, -1.25, railY, -0.68, balconyGlassMat, { bimId: 'rail-ff-west-south', castShadow: false });
  addBox(firstGroup, 1.38, 0.036, 0.048, -1.25, railTopY, -0.68, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
  addBox(firstGroup, 1.38, 0.042, 0.05, -1.25, H + fT + 0.021, -0.68, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
  addBox(firstGroup, 0.024, 1.02, 3.2, -1.92, railY, -2.28, balconyGlassMat, { bimId: 'rail-ff-west-south', castShadow: false });
  addBox(firstGroup, 0.048, 0.036, 3.24, -1.92, railTopY, -2.28, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
  addBox(firstGroup, 0.05, 0.042, 3.24, -1.92, H + fT + 0.021, -2.28, balconyRailMetalMat, { bimId: 'rail-ff-west-south' });
  addGlazedBay(firstGroup, { x: 0, y: H + 0.13, z: 1.8, w: 4.76, h: H - 0.35, bays: 6, bimId: 'cw-atrium-south' });
  addBox(firstGroup, 4.92, 0.34, 0.52, 0, H * 2 - 0.17, 1.84, charcoalMat, { bimId: 'cw-atrium-south' });
  addGlazedBay(firstGroup, { x: 1.065, y: H + 0.13, z: -4.85, w: 2.58, h: H - 0.47, bays: 3, bimId: 'cw-atrium-south' });
  addBox(firstGroup, 4.71, 0.34, 0.44, 0, H * 2 - 0.17, -4.85, charcoalMat, { bimId: 'cw-atrium-south' });

  const pZ = -5.5, pW = 4.68;
  addBox(firstGroup, pW, 0.14, 0.12, 0, H * 2 - 0.14, -5.92, cedarMat, { bimId: 'wall-ff-east-cedar' });
  addBox(firstGroup, pW, 0.14, 0.12, 0, H * 2 - 0.14, -5.13, cedarMat, { bimId: 'wall-ff-east-cedar' });
  for (let i = 0; i < 14; i++) {
    addBox(firstGroup, 0.075, 0.12, 0.78, -pW / 2 + 0.18 + (i / 13) * (pW - 0.36), H * 2 - 0.12, pZ, cedarMat, { bimId: 'wall-ff-east-cedar' });
  }

  // 4. FLAT PARAPET CONCRETE ROOF & SLEEK LOW-PROFILE SKYLIGHTS (+6.2m -> +6.52m) — 1:1 Desktop Sync!
  const rY = H * 2, pH = 0.28, pT = 0.28;
  addBox(roofGroup, 4.68, 0.18, 6.12, 0, rY - 0.13, -1.5, concreteMat, { bimId: 'roof-main-parapet' });
  const addMiteredParapetBox = (cx: number, cz: number, w: number, d: number) => {
    const sideD = Math.max(0.2, d - pT * 2 - 0.008);
    addBox(roofGroup, w, pH, pT, cx, rY + pH / 2 + 0.004, cz + d / 2 - pT / 2, concreteMat, { bimId: 'roof-main-parapet' });
    addBox(roofGroup, w, pH, pT, cx, rY + pH / 2 + 0.004, cz - d / 2 + pT / 2, concreteMat, { bimId: 'roof-main-parapet' });
    addBox(roofGroup, pT, pH, sideD, cx - w / 2 + pT / 2, rY + pH / 2 + 0.004, cz, concreteMat, { bimId: 'roof-main-parapet' });
    addBox(roofGroup, pT, pH, sideD, cx + w / 2 - pT / 2, rY + pH / 2 + 0.004, cz, concreteMat, { bimId: 'roof-main-parapet' });
  };
  addMiteredParapetBox(-4.88, -0.78, 5.05, 10.45);
  addMiteredParapetBox(4.88, -0.78, 5.05, 10.45);
  for (const zEdge of [1.84 - pT / 2, -4.85 + pT / 2]) {
    addBox(roofGroup, 4.66, pH * 0.65, pT, 0, rY + (pH * 0.65) / 2 + 0.004, zEdge, concreteMat, { bimId: 'roof-main-parapet' });
  }

  for (const [skX, skZ, skW, skD] of [
    [4.25, -0.75, 1.85, 1.05],
    [5.15, -2.55, 1.05, 1.02],
  ]) {
    addBox(roofGroup, skW + 0.14, 0.11, skD + 0.14, skX, rY + 0.06, skZ, charcoalMat, { bimId: 'roof-main-parapet' });
    addBox(roofGroup, skW, 0.025, skD, skX, rY + 0.13, skZ, glassMat, { bimId: 'roof-main-parapet', castShadow: false });
  }

  // Highly Reflective Monocrystalline Photovoltaic Roof Solar Panel Arrays (Real 1024x1024 Solar PBR + Glossy Tempered Glass!)
  const solarPanelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#dce6f5',
      map: solarPanelPbr.map,
      normalMap: solarPanelPbr.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: solarPanelPbr.roughnessMap,
      roughness: 0.07,
      metalness: 0.36,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      envMapIntensity: 2.6,
    }),
  );
  const solarFrameGeo = trackGeo(new THREE.BoxGeometry(1.12, 0.042, 1.68));
  const solarGlassGeo = trackGeo(new THREE.PlaneGeometry(1.06, 1.62));
  const solarLegGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.22, 0.05));
  const addSolarArrayRow = (cx: number, cz: number, count: number, panelW = 1.12, panelD = 1.68, gap = 0.08, tiltRad = 0.18) => {
    const totalW = count * panelW + (count - 1) * gap;
    const rowGrp = new THREE.Group();
    rowGrp.position.set(cx, rY + 0.17, cz);
    rowGrp.rotation.x = -tiltRad; // angled gently toward north sun
    for (let i = 0; i < count; i++) {
      const px = -totalW / 2 + panelW / 2 + i * (panelW + gap);
      const frame = new THREE.Mesh(solarFrameGeo, charcoalMat);
      frame.scale.set(panelW / 1.12, 1, panelD / 1.68);
      frame.position.set(px, 0, 0);
      frame.castShadow = true;
      frame.receiveShadow = true;
      frame.userData.bimId = 'roof-main-parapet';
      const face = new THREE.Mesh(solarGlassGeo, solarPanelMat);
      face.scale.set(panelW / 1.12, panelD / 1.68, 1);
      face.rotation.x = -Math.PI / 2;
      face.position.set(px, 0.023, 0);
      face.receiveShadow = true;
      face.userData.bimId = 'roof-main-parapet';
      rowGrp.add(frame, face);
    }
    roofGroup.add(rowGrp);
    // Low-profile anodized racking support feet
    for (const fx of [-totalW * 0.42, 0, totalW * 0.42]) {
      const foot = new THREE.Mesh(solarLegGeo, charcoalMat);
      foot.position.set(cx + fx, rY + 0.09, cz + panelD * 0.25);
      roofGroup.add(foot);
    }
  };
  // Central atrium 4-panel row (matching iso reference sheets!) + West wing 2x3 array + East wing 1x3 array (clear of skylights)
  addSolarArrayRow(0.0, -1.65, 4, 0.92, 1.38, 0.07, 0.16);
  addSolarArrayRow(-5.05, 1.45, 3, 1.12, 1.62, 0.08, 0.18);
  addSolarArrayRow(-5.05, -2.15, 3, 1.12, 1.62, 0.08, 0.18);
  addSolarArrayRow(4.95, 2.05, 3, 1.12, 1.62, 0.08, 0.18);

  // 5. LANDSCAPING: EXACT ORTHO TREES, ENTRANCE OLIVE & MEDITERRANEAN BEDS (1:1 Desktop Sync!)
  addEstateTree(-9.8, -8.8, 1.15);
  addEstateTree(9.8, -8.6, 1.12);
  addEstateTree(-9.9, 8.8, 1.18);
  addEstateTree(9.9, 8.8, 1.1);
  addEstateTree(-10.3, 0.4, 0.96);
  addEstateTree(10.3, 0.2, 0.98);
  addEstateTree(-1.35, -6.65, 0.56, siteGroup, 0, false, 2);

  addPlantingCluster(-6.8, 4.92, 2.8, true, 'x');
  addPlantingCluster(-4.1, 4.92, 2.0, false, 'x');
  addPlantingCluster(9.15, 5.2, 2.2, true, 'z');
  addPlantingCluster(-9.65, 0.1, 4.4, true, 'z');
  addPlantingCluster(9.15, -1.1, 5.2, true, 'z');
  addPlantingCluster(-1.35, -6.85, 1.3, true, 'x');
  addPlantingCluster(5.2, -6.85, 4.4, true, 'x');
  addPlantingCluster(-7.6, 8.8, 3.2, true, 'x');
  addPlantingCluster(8.6, 9.6, 2.8, false, 'x');

  // 6. RUNTIME CONTROLS (Dollhouse Toggle, Per-Storey Show/Hide, Cross-Section Slider, Daylight/Dusk, Moodboard, BIM Selection, Doors)
  let highlightHelper: THREE.Box3Helper | null = null;
  let activeStoreyVis: StoreyVisibilityState = { ground: true, first: true, roof: true, dollhouse: false };
  let activeSlice: SectionSliceState = { axis: 'off', position: 0, flip: false };

  // Zero-Recompile Pre-Bound Clipping Planes: compiled ONCE during preload, mutated in 0.01ms at 100 FPS!
  const dollhousePlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 9999);
  const slicePlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 9999);
  const preboundClipPlanes: THREE.Plane[] = [dollhousePlane, slicePlane];
  const sectionGuideGroup = new THREE.Group();
  sectionGuideGroup.visible = false;
  const guidePlaneGeo = trackGeo(new THREE.PlaneGeometry(21, 9.5));
  const guidePlaneMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#8C7758',
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const guideMesh = new THREE.Mesh(guidePlaneGeo, guidePlaneMat);
  const guideBorderGeo = trackGeo(new THREE.EdgesGeometry(guidePlaneGeo));
  const guideBorderMat = trackMat(new THREE.LineBasicMaterial({ color: '#8C7758', transparent: true, opacity: 0.85 }));
  const guideBorder = new THREE.LineSegments(guideBorderGeo, guideBorderMat);
  sectionGuideGroup.add(guideMesh, guideBorder);
  root.add(sectionGuideGroup);

  // House materials receive [dollhousePlane, slicePlane]; Site/Plant/Tree/Shrub/Soil materials receive [slicePlane]
  // so Dollhouse lifts ceilings cleanly while Cross-Section X/Y/Z slices 100% of the house AND all plants/pots/garden at 100 FPS!
  const outerOnlyUnclippedMats = new Set<THREE.Material>([
    guidePlaneMat,
    guideBorderMat,
    treeShadowMat,
    rockMat,
    surroundGroundMat,
    whiteGridOverlayMat,
    ...outerInstTreeMats,
    outerInstShrubMat,
    outerInstGroundCoverMat,
    outerInstVeldGrassMat,
    ...horizonLoopTreeMats,
  ]);
  const sitePlantSliceOnlyMats = new Set<THREE.Material>([
    lawnMat,
    soilPlinthMat,
    ...treeFadeTiers.map((t) => t.solid),
    shrubFadeTier.solid,
    groundCoverFadeTier.solid,
    palmFadeTier.solid,
  ]);
  const collectHouseClippableMats = (): THREE.Material[] => {
    const matSet = new Set<THREE.Material>();
    for (const grp of [siteGroup, groundGroup, firstGroup, roofGroup, furnitureGroup]) {
      grp.traverse((obj) => {
        if (obj === outerEnvGroup || obj === roadPbrGroup) return;
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m && !outerOnlyUnclippedMats.has(m) && !sitePlantSliceOnlyMats.has(m)) matSet.add(m);
          }
        }
      });
    }
    return Array.from(matSet);
  };
  const clippableMats = collectHouseClippableMats();
  for (const m of clippableMats) {
    m.clippingPlanes = preboundClipPlanes;
    m.clipShadows = true;
  }
  const sliceOnlyPlaneArr = [slicePlane];
  for (const m of sitePlantSliceOnlyMats) {
    m.clippingPlanes = sliceOnlyPlaneArr;
    m.clipShadows = true;
  }

  const syncClippingPlanes = () => {
    if (activeStoreyVis.dollhouse) {
      const cutY = activeStoreyVis.first ? H * 2 - 0.52 : H - 0.36;
      dollhousePlane.set(new THREE.Vector3(0, -1, 0), cutY);
    } else if (!activeStoreyVis.first && activeStoreyVis.ground) {
      dollhousePlane.set(new THREE.Vector3(0, -1, 0), H - 0.12);
    } else {
      dollhousePlane.set(new THREE.Vector3(0, -1, 0), 9999);
    }

    if (activeSlice.axis !== 'off') {
      const s = activeSlice.flip ? 1 : -1;
      if (activeSlice.axis === 'x') {
        slicePlane.set(new THREE.Vector3(s, 0, 0), -s * activeSlice.position);
        sectionGuideGroup.visible = true;
        sectionGuideGroup.position.set(activeSlice.position, 3.6, 0);
        sectionGuideGroup.rotation.set(0, Math.PI / 2, 0);
        sectionGuideGroup.scale.set(1, 1, 1);
      } else if (activeSlice.axis === 'z') {
        slicePlane.set(new THREE.Vector3(0, 0, s), -s * activeSlice.position);
        sectionGuideGroup.visible = true;
        sectionGuideGroup.position.set(0, 3.6, activeSlice.position);
        sectionGuideGroup.rotation.set(0, 0, 0);
        sectionGuideGroup.scale.set(1, 1, 1);
      } else if (activeSlice.axis === 'y') {
        slicePlane.set(new THREE.Vector3(0, s, 0), -s * activeSlice.position);
        sectionGuideGroup.visible = true;
        sectionGuideGroup.position.set(0, activeSlice.position, 0);
        sectionGuideGroup.rotation.set(Math.PI / 2, 0, 0);
        sectionGuideGroup.scale.set(1, 2.0, 1);
      }
    } else {
      slicePlane.set(new THREE.Vector3(0, -1, 0), 9999);
      sectionGuideGroup.visible = false;
    }

    requestShadowUpdate();
  };

  const setStoreyVisibility = (vis: StoreyVisibilityState) => {
    activeStoreyVis = vis;
    groundGroup.visible = vis.ground;
    furnitureGroup.visible = vis.ground;
    firstGroup.visible = vis.first;
    roofGroup.visible = vis.roof && !vis.dollhouse && vis.first;
    syncClippingPlanes();
  };

  const setCutaway = (mode: CutawayMode) => {
    setStoreyVisibility({
      ground: true,
      first: mode !== 'ground',
      roof: mode === 'roof',
      dollhouse: mode === 'cutaway',
    });
  };

  const setSectionSlice = (slice: SectionSliceState) => {
    activeSlice = slice;
    syncClippingPlanes();
  };

  const setLighting = (mode: 'daylight' | 'overcast' | 'dusk') => {
    webLightingMode = mode;
    applyBalancedLighting();
    requestShadowUpdate();
  };
  const setFurnitureLayout = (items: Array<{ id: string; x: number; z: number; rotY: number }>) => {
    for (const item of items) {
      const grp = movableFurnitureMap.get(item.id);
      if (grp) {
        grp.position.x = item.x;
        grp.position.z = item.z;
        grp.rotation.y = item.rotY;
        grp.updateMatrixWorld(true);
      }
    }
    requestShadowUpdate();
  };
  const setSunRotation = (azimuthDeg: number, elevationDeg?: number, exposure?: number) => {
    webSunAzimuthDeg = azimuthDeg;
    if (elevationDeg !== undefined) webSunElevationDeg = elevationDeg;
    if (exposure !== undefined) webHdriExposure = exposure;
    applyBalancedLighting();
    requestShadowUpdate();
  };
  const setHdriRotation = (enabled: boolean, speedRadPerSec?: number) => {
    hdriAutoRotate = enabled;
    if (speedRadPerSec !== undefined) hdriRotationSpeed = speedRadPerSec;
  };
  const setShadowQuality = (size: 0 | 512 | 1024 | 2048 | 4096) => {
    sunLight.castShadow = size > 0;
    if (size > 0 && (sunLight.shadow.mapSize.width !== size || sunLight.shadow.mapSize.height !== size)) {
      sunLight.shadow.mapSize.set(size, size);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
    requestShadowUpdate();
  };
  const setShadowSettings = (opts: { contrast?: number; softness?: number; mapSize?: 0 | 512 | 1024 | 2048 | 4096 }) => {
    if (opts.contrast !== undefined) {
      shadowContrast = Math.max(0.5, Math.min(1.85, opts.contrast));
      applyBalancedLighting();
    }
    if (opts.softness !== undefined) {
      sunLight.shadow.radius = Math.max(0.5, Math.min(6.0, opts.softness));
    }
    if (opts.mapSize !== undefined) {
      setShadowQuality(opts.mapSize);
      return;
    }
    requestShadowUpdate();
  };
  setLighting('daylight');

  const setFogSettings = (opts: FogSettings) => {
    if (opts.enabled !== undefined) fogEnabled = opts.enabled;
    if (opts.strength !== undefined) fogStrength = Math.max(0.0, Math.min(0.035, opts.strength));
    if (opts.autoSyncSky !== undefined) fogAutoSyncSky = opts.autoSyncSky;
    if (opts.color !== undefined) fogCustomColor = opts.color;
    syncSceneFog();
  };

  const setAdjacentPlotSettings = (opts: AdjacentPlotSettings) => {
    if (opts.visible !== undefined) adjacentPlotLinesMesh.visible = opts.visible;
    if (opts.opacity !== undefined) plotLineUniforms.uOpacity.value = Math.max(0.05, Math.min(1.0, opts.opacity));
    if (opts.pulseSpeed !== undefined) plotLineUniforms.uPulseSpeed.value = Math.max(0.0, Math.min(3.5, opts.pulseSpeed));
    if (opts.dashScale !== undefined) plotLineUniforms.uDashScale.value = Math.max(0.4, Math.min(4.0, opts.dashScale));
    if (opts.color !== undefined) plotLineUniforms.uColor.value.set(opts.color);
  };

  const applyMaterialSwatch = (zone: MaterialZoneId, swatch: MaterialSwatch) => {
    const mat = zoneMatMap[zone];
    if (!mat) return;
    // Tint subtly over our extracted ortho PBR textures so realism & stone/timber relief remain crisp
    mat.color.set(swatch.hex);
    mat.roughness = Math.max(0.25, Math.min(0.95, swatch.roughness));
    mat.metalness = swatch.metalness;
    mat.needsUpdate = true;
    // Keep closely paired architectural surfaces synced cleanly (metal frames <-> balcony rails, timber soffit <-> garage wood)
    if (zone === 'metal-frames') {
      balconyRailMetalMat.color.set(swatch.hex);
      balconyRailMetalMat.roughness = Math.max(0.25, Math.min(0.85, swatch.roughness));
      balconyRailMetalMat.metalness = Math.max(0.45, swatch.metalness);
      balconyRailMetalMat.needsUpdate = true;
    } else if (zone === 'timber-soffit') {
      garageDoorWoodMat.color.set(swatch.hex);
      garageDoorWoodMat.needsUpdate = true;
    }
  };

  const isObjVisibleInHierarchy = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  };

  const pickZoneAt = (raycaster: THREE.Raycaster): MaterialZoneId | null => {
    // Only raycast against visible architectural storeys (never terrain, billboards, sky, or hidden layers!)
    const targets = [groundGroup, firstGroup, roofGroup].filter((g) => g.visible);
    const hits = raycaster.intersectObjects(targets, true);
    for (const h of hits) {
      if (!isObjVisibleInHierarchy(h.object)) continue;
      if (h.object instanceof THREE.InstancedMesh || h.object instanceof THREE.Sprite || h.object instanceof THREE.Line) continue;
      // Reject points clipped away by active Dollhouse or Cross-Section clipping planes!
      if (dollhousePlane.distanceToPoint(h.point) < -0.02) continue;
      if (slicePlane.distanceToPoint(h.point) < -0.02) continue;
      const mat = (h.object as THREE.Mesh).material;
      // Allow ray to pass through transparent glass panes only if a tagged surface is right behind; otherwise stop at FIRST solid mesh!
      if (mat === glassMat || mat === balconyGlassMat) continue;
      const z = h.object.userData?.zoneId as MaterialZoneId | undefined;
      return z ?? null;
    }
    return null;
  };

  const highlightZone = (zone: MaterialZoneId | null) => {
    (Object.keys(zoneMatMap) as MaterialZoneId[]).forEach((z) => {
      zoneMatMap[z].emissive.set(z === zone ? '#38bdf8' : '#000000');
      zoneMatMap[z].emissiveIntensity = z === zone ? 0.22 : 0;
    });
  };

  const highlightBimElement = (bimId: string | null) => {
    if (highlightHelper) {
      root.remove(highlightHelper);
      highlightHelper.geometry.dispose();
      (highlightHelper.material as THREE.Material).dispose();
      highlightHelper = null;
    }
    if (!bimId) return;
    const meshes = bimMeshGroups.get(bimId);
    if (!meshes?.length) return;
    const box = new THREE.Box3();
    for (const m of meshes) box.expandByObject(m);
    if (!box.isEmpty()) {
      box.expandByScalar(0.08);
      highlightHelper = new THREE.Box3Helper(box, new THREE.Color('#0ea5e9'));
      root.add(highlightHelper);
    }
  };

  const toggleDoorById = (id: string) => {
    const ctrl = doors.find((d) => d.id === id) ?? null;
    if (!ctrl) return null;
    ctrl.isOpen = !ctrl.isOpen;
    ctrl.target = ctrl.isOpen ? 1 : 0;
    ctrl.manualLocked = ctrl.isOpen;
    ambientAudio.playDoorSfx(ctrl.kind, ctrl.isOpen);
    return ctrl;
  };

  const setAllDoors = (open: boolean) => {
    manualAllDoorsOpen = open;
    for (const d of doors) {
      if (d.isOpen !== open) {
        ambientAudio.playDoorSfx(d.kind, open);
      }
      d.isOpen = open;
      d.target = open ? 1 : 0;
      d.manualLocked = open;
    }
  };

  const _camWorldPos = new THREE.Vector3();
  let _lastBillboardCamX = Number.NaN;
  let _lastBillboardCamY = Number.NaN;
  let _lastBillboardCamZ = Number.NaN;
  const orientBillboards = (camera: THREE.Camera, force = false) => {
    camera.getWorldPosition(_camWorldPos);
    const cx = _camWorldPos.x;
    const cy = _camWorldPos.y;
    const cz = _camWorldPos.z;
    if (!force && !Number.isNaN(_lastBillboardCamX)) {
      const dx = cx - _lastBillboardCamX;
      const dy = cy - _lastBillboardCamY;
      const dz = cz - _lastBillboardCamZ;
      if (dx * dx + dy * dy + dz * dz < 0.0004) return;
    }
    _lastBillboardCamX = cx;
    _lastBillboardCamY = cy;
    _lastBillboardCamZ = cz;

    // Only ~35 inner yard trees/shrubs remain here (all outer scattered foliage billboards on the GPU!).
    // Bushes NEVER pop in/out or fade; inner trees use subtle continuous GPU Bayer dither fade when very close.
    for (const bt of billboardEntries) {
      bt.mesh.rotation.y = Math.atan2(cx - bt.x, cz - bt.z);
    }
  };

  // Next-Gen GPU/CPU Optimization: freeze static world matrices on non-animated meshes!
  const dynamicObjects = new Set<THREE.Object3D>([root, siteGroup, groundGroup, firstGroup, roofGroup, furnitureGroup, outerEnvGroup, roadPbrGroup]);
  for (const fg of movableFurnitureMap.values()) {
    fg.traverse((child) => dynamicObjects.add(child));
  }
  for (const b of billboardEntries) {
    dynamicObjects.add(b.group);
    dynamicObjects.add(b.mesh);
  }
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!dynamicObjects.has(obj) && !obj.userData.doorId && obj.children.length === 0) {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    }
  });

  requestShadowUpdate();

  // Ultra-Lightweight Distant Bird Flock System (NEVER closer than 500m from camera, seamless closed sky paths!)
  const birdFlockGroup = new THREE.Group();
  birdFlockGroup.name = 'DistantBirdFlockGroup';
  root.add(birdFlockGroup);
  const birdWingGeo = trackGeo(new THREE.BufferGeometry());
  birdWingGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([0, 0, 0.14, 0.42, 0.05, -0.08, 0, 0, -0.16]), 3),
  );
  birdWingGeo.computeVertexNormals();
  const birdMat = trackMat(new THREE.MeshBasicMaterial({ color: '#1f2630', side: THREE.DoubleSide }));
  interface DistantBird {
    grp: THREE.Group;
    leftWing: THREE.Mesh;
    rightWing: THREE.Mesh;
    flockIdx: number;
    phaseOffset: number;
    radialOff: number;
    altOff: number;
    flapSpeed: number;
    flapPhase: number;
  }
  const distantBirds: DistantBird[] = [];
  const MAX_BIRDS = 18;
  for (let i = 0; i < MAX_BIRDS; i++) {
    const grp = new THREE.Group();
    const lw = new THREE.Mesh(birdWingGeo, birdMat);
    const rw = new THREE.Mesh(birdWingGeo, birdMat);
    rw.scale.x = -1;
    grp.add(lw, rw);
    const s = 3.8 + (i % 4) * 0.65;
    grp.scale.setScalar(s);
    birdFlockGroup.add(grp);
    distantBirds.push({
      grp,
      leftWing: lw,
      rightWing: rw,
      flockIdx: i % 2,
      phaseOffset: i * 0.032 + (i % 2) * Math.PI,
      radialOff: ((i % 5) - 2) * 14,
      altOff: ((i % 3) - 1) * 9,
      flapSpeed: 4.5 + (i % 4) * 0.55,
      flapPhase: i * 1.17,
    });
  }
  let birdsEnabled = true;
  let birdCount = 12;
  let birdSpeed = 1.0;
  let birdAltitude = 135;
  let birdClock = 0;

  const setBirdFlockSettings = (opts: { enabled?: boolean; count?: number; speed?: number; altitude?: number }) => {
    if (opts.enabled !== undefined) birdsEnabled = opts.enabled;
    if (opts.count !== undefined) birdCount = Math.max(0, Math.min(MAX_BIRDS, Math.round(opts.count)));
    if (opts.speed !== undefined) birdSpeed = Math.max(0.2, Math.min(3.0, opts.speed));
    if (opts.altitude !== undefined) birdAltitude = Math.max(70, Math.min(260, opts.altitude));
    birdFlockGroup.visible = birdsEnabled && birdCount > 0;
    for (let i = 0; i < distantBirds.length; i++) {
      distantBirds[i].grp.visible = i < birdCount;
    }
  };
  setBirdFlockSettings({ enabled: true, count: 12, speed: 1.0, altitude: 135 });

  // Soft Cinematic Atmospheric Sun Lens Flare synced 1:1 to exact brightest HDRI Sun Hotspot (zero hard shapes!)
  const createSunFlareTex = (kind: 'corona' | 'ghost'): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 256, 256);
    if (kind === 'corona') {
      // Smooth exponential optical atmospheric wash — zero sharp edges or hard geometric stars!
      const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 126);
      g.addColorStop(0.0, 'rgba(255, 254, 245, 0.92)');
      g.addColorStop(0.08, 'rgba(255, 247, 224, 0.65)');
      g.addColorStop(0.22, 'rgba(255, 226, 174, 0.30)');
      g.addColorStop(0.45, 'rgba(255, 200, 134, 0.11)');
      g.addColorStop(0.72, 'rgba(255, 185, 118, 0.03)');
      g.addColorStop(1.0, 'rgba(255, 175, 105, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      // Ultra-soft wide horizontal anamorphic lens shimmer
      ctx.save();
      ctx.translate(128, 128);
      ctx.scale(1.0, 0.12);
      const ag = ctx.createRadialGradient(0, 0, 0, 0, 0, 126);
      ag.addColorStop(0.0, 'rgba(255, 250, 232, 0.55)');
      ag.addColorStop(0.35, 'rgba(255, 228, 178, 0.18)');
      ag.addColorStop(1.0, 'rgba(255, 210, 150, 0.0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(0, 0, 126, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      // Pure soft diffuse optical bokeh bloom (no sharp ring outline!)
      const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 120);
      g.addColorStop(0.0, 'rgba(255, 236, 198, 0.24)');
      g.addColorStop(0.45, 'rgba(205, 232, 255, 0.14)');
      g.addColorStop(0.8, 'rgba(255, 208, 155, 0.05)');
      g.addColorStop(1.0, 'rgba(255, 190, 125, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(128, 128, 120, 0, Math.PI * 2);
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    disposablesTex.push(t);
    return t;
  };
  const flareCoronaTex = createSunFlareTex('corona');
  const flareGhostTex = createSunFlareTex('ghost');
  const sunFlareGroup = new THREE.Group();
  sunFlareGroup.name = 'SunLensFlareGroup';
  scene.add(sunFlareGroup);

  const coronaMat = trackMat(
    new THREE.SpriteMaterial({
      ...(flareCoronaTex ? { map: flareCoronaTex } : {}),
      color: '#fff6e4',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
  const coronaSprite = new THREE.Sprite(coronaMat);
  sunFlareGroup.add(coronaSprite);
  const ghostConfigs = [
    { t: 0.42, scale: 0.38, color: '#ffe8c2', alpha: 0.16 },
    { t: -0.22, scale: 0.26, color: '#c4e8ff', alpha: 0.13 },
    { t: -0.62, scale: 0.52, color: '#ffddb0', alpha: 0.12 },
    { t: -1.05, scale: 0.32, color: '#b8dcff', alpha: 0.09 },
  ];
  const ghostSprites = ghostConfigs.map((gc) => {
    const sm = trackMat(
      new THREE.SpriteMaterial({
        ...(flareGhostTex ? { map: flareGhostTex } : {}),
        color: gc.color,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      }),
    );
    const sp = new THREE.Sprite(sm);
    sunFlareGroup.add(sp);
    return { sp, mat: sm, ...gc };
  });

  let sunFlareEnabled = true;
  let sunFlareIntensity = 1.0;
  let sunFlareSize = 1.0;
  let flareVisSmoothed = 0;
  let flareOcclFrame = 0;
  let flareOccluded = false;
  let lastFlareCamX = Number.NaN;
  let lastFlareCamY = Number.NaN;
  let lastFlareCamZ = Number.NaN;
  let lastFlareSunAz = Number.NaN;
  const _flareRay = new THREE.Raycaster();
  const _sunDir = new THREE.Vector3();
  const _camFwd = new THREE.Vector3();
  const _sunNdc = new THREE.Vector3();
  const _ghostWorld = new THREE.Vector3();
  const _occluderRoots = [groundGroup, firstGroup, roofGroup];

  const setSunFlareSettings = (opts: { enabled?: boolean; intensity?: number; size?: number }) => {
    if (opts.enabled !== undefined) sunFlareEnabled = opts.enabled;
    if (opts.intensity !== undefined) sunFlareIntensity = Math.max(0, Math.min(2.0, opts.intensity));
    if (opts.size !== undefined) sunFlareSize = Math.max(0.4, Math.min(2.2, opts.size));
    sunFlareGroup.visible = sunFlareEnabled && sunFlareIntensity > 0.01;
  };

  let waterAnimTime = 0;
  const tick = (dt: number, camera?: THREE.Camera, actorPos?: THREE.Vector3) => {
    if (camera) orientBillboards(camera);
    if (hdriAutoRotate && hdriRotationSpeed !== 0) {
      hdriDriftRad = (hdriDriftRad + dt * hdriRotationSpeed) % (Math.PI * 2);
      const curAz = syncSunPositionToHdri();
      const rotY = computeHdriRotYForAzimuth(curAz);
      scene.backgroundRotation.y = rotY;
      scene.environmentRotation.y = rotY;
      if (Number.isNaN(lastShadowSunAzRad) || Math.abs(curAz - lastShadowSunAzRad) >= 0.0002) {
        lastShadowSunAzRad = curAz;
        requestShadowUpdate();
      }
    }

    if (adjacentPlotLinesMesh.visible) {
      plotLineUniforms.uTime.value += dt;
    }

    // Automatic Proximity Doors — open smoothly when Player OR Camera approaches (Garage doors are CLICK-ONLY!)
    if (!manualAllDoorsOpen && (camera || actorPos)) {
      if (camera) camera.getWorldPosition(_camWorldPos);
      for (const d of doors) {
        if (!d.worldPos || d.kind === 'garage') continue;
        const [dx0, dy0, dz0] = d.worldPos;
        const rOpen = d.autoRadius ?? 3.0;
        const rClose = rOpen + 1.15;
        let minDist = 999;
        if (actorPos && Math.abs(actorPos.y + 1.0 - dy0) < 2.2) {
          minDist = Math.min(minDist, Math.hypot(actorPos.x - dx0, actorPos.z - dz0));
        }
        if (camera && Math.abs(_camWorldPos.y - dy0) < 2.6) {
          minDist = Math.min(minDist, Math.hypot(_camWorldPos.x - dx0, _camWorldPos.z - dz0));
        }
        if (minDist < rOpen) {
          if (!d.isOpen) ambientAudio.playDoorSfx(d.kind, true);
          d.isOpen = true;
          d.target = 1;
        } else if (minDist > rClose && d.isOpen && !d.manualLocked) {
          ambientAudio.playDoorSfx(d.kind, false);
          d.isOpen = false;
          d.target = 0;
        }
      }
    }

    // Soft Atmospheric HDRI Sun Lens Flare locked DEAD-CENTER onto exact brightest HDRI sun hotspot (hidden in Overcast!)
    if (camera && sunFlareEnabled && sunFlareIntensity > 0.01 && webLightingMode !== 'overcast') {
      camera.getWorldPosition(_camWorldPos);
      camera.getWorldDirection(_camFwd);
      const flareAz = (webSunAzimuthDeg * Math.PI) / 180 + hdriDriftRad;
      const flareEl = (getActiveHdriSun().elevDeg * Math.PI) / 180;
      _sunDir.set(
        Math.sin(flareAz) * Math.cos(flareEl),
        Math.sin(flareEl),
        Math.cos(flareAz) * Math.cos(flareEl),
      ).normalize();
      const dot = _camFwd.dot(_sunDir);
      if (dot > 0.18) {
        flareOcclFrame++;
        const camMoved =
          Number.isNaN(lastFlareCamX) ||
          Math.abs(_camWorldPos.x - lastFlareCamX) +
            Math.abs(_camWorldPos.y - lastFlareCamY) +
            Math.abs(_camWorldPos.z - lastFlareCamZ) >
            0.05 ||
          Math.abs(flareAz - lastFlareSunAz) > 0.005;
        if (camMoved && flareOcclFrame % 4 === 1) {
          lastFlareCamX = _camWorldPos.x;
          lastFlareCamY = _camWorldPos.y;
          lastFlareCamZ = _camWorldPos.z;
          lastFlareSunAz = flareAz;
          _flareRay.set(_camWorldPos, _sunDir);
          _flareRay.far = 90;
          const hits = _flareRay.intersectObjects(_occluderRoots, true);
          flareOccluded = hits.some((h) => h.object.visible && h.distance > 0.35);
        }
        const edgeFade = Math.min(1, (dot - 0.18) / 0.45);
        const targetVis = flareOccluded ? 0 : edgeFade;
        flareVisSmoothed += (targetVis - flareVisSmoothed) * Math.min(1, dt * 8);
      } else {
        flareVisSmoothed += (0 - flareVisSmoothed) * Math.min(1, dt * 10);
      }

      if (flareVisSmoothed > 0.008) {
        sunFlareGroup.visible = true;
        const flareDist = 14;
        coronaSprite.position.copy(_camWorldPos).addScaledVector(_sunDir, flareDist);
        const cSize = (webLightingMode === 'dusk' ? 6.8 : 5.6) * sunFlareSize;
        coronaSprite.scale.set(cSize * 1.35, cSize, 1);
        coronaMat.color.set(webLightingMode === 'dusk' ? '#ff9f5a' : '#fff6e4');
        coronaMat.opacity = Math.min(0.88, flareVisSmoothed * sunFlareIntensity * 0.78);

        _sunNdc.copy(coronaSprite.position).project(camera);
        for (const g of ghostSprites) {
          _ghostWorld.set(_sunNdc.x * g.t, _sunNdc.y * g.t, 0.5).unproject(camera);
          _ghostWorld.sub(_camWorldPos).normalize().multiplyScalar(flareDist).add(_camWorldPos);
          g.sp.position.copy(_ghostWorld);
          const gs = g.scale * 5.2 * sunFlareSize;
          g.sp.scale.set(gs, gs, 1);
          g.mat.opacity = Math.min(0.45, flareVisSmoothed * sunFlareIntensity * g.alpha);
        }
      } else {
        sunFlareGroup.visible = false;
      }
    } else {
      sunFlareGroup.visible = false;
    }

    // Seamless continuous distant bird flock paths — strictly >= 500m from camera at ALL times!
    if (birdsEnabled && birdCount > 0) {
      if (camera) camera.getWorldPosition(_camWorldPos);
      birdClock += dt * 0.022 * birdSpeed;
      for (let i = 0; i < birdCount; i++) {
        const b = distantBirds[i];
        const t = birdClock + b.phaseOffset;
        const rA = (b.flockIdx === 0 ? 580 : 660) + b.radialOff;
        const rB = (b.flockIdx === 0 ? 540 : 620) + b.radialOff * 0.8;
        let x = Math.cos(t) * rA;
        let z = Math.sin(t) * rB + (b.flockIdx === 0 ? -40 : 35);
        let y = birdAltitude + b.altOff + Math.sin(t * 2 + b.flapPhase * 0.3) * 8.0;
        if (camera) {
          const dCam = Math.hypot(x - _camWorldPos.x, y - _camWorldPos.y, z - _camWorldPos.z);
          if (dCam < 505) {
            const push = 505 / Math.max(1, dCam);
            x = _camWorldPos.x + (x - _camWorldPos.x) * push;
            y = Math.max(60, _camWorldPos.y + (y - _camWorldPos.y) * push);
            z = _camWorldPos.z + (z - _camWorldPos.z) * push;
          }
        }
        const dx = -Math.sin(t) * rA;
        const dz = Math.cos(t) * rB;
        b.grp.position.set(x, y, z);
        b.grp.rotation.y = Math.atan2(dx, dz);
        const glideCycle = Math.sin(birdClock * 9.0 + b.flapPhase);
        const flapAmp = glideCycle > -0.25 ? 0.52 : 0.12;
        const wingAngle = Math.sin(waterAnimTime * b.flapSpeed + b.flapPhase) * flapAmp + 0.08;
        b.leftWing.rotation.z = wingAngle;
        b.rightWing.rotation.z = -wingAngle;
      }
    }
    waterAnimTime += dt;
    if (poolWaterMat.map) {
      poolWaterMat.map.offset.x = (poolWaterMat.map.offset.x + dt * 0.032) % 1;
      poolWaterMat.map.offset.y = (poolWaterMat.map.offset.y + dt * 0.021) % 1;
    }
    if (poolWaterMat.normalMap) {
      poolWaterMat.normalMap.offset.x = (poolWaterMat.normalMap.offset.x - dt * 0.044 + 1) % 1;
      poolWaterMat.normalMap.offset.y = (poolWaterMat.normalMap.offset.y + dt * 0.029) % 1;
    }
    if (poolWaterMat.normalScale) {
      poolWaterMat.normalScale.set(
        0.62 + Math.sin(waterAnimTime * 1.9) * 0.16,
        0.62 + Math.cos(waterAnimTime * 1.5) * 0.16,
      );
    }

    let moving = false;
    for (const d of doors) {
      if (d.updateAnimation(dt)) moving = true;
    }
    if (moving) requestShadowUpdate();
    return moving;
  };

  const dispose = () => {
    isDisposed = true;
    highlightBimElement(null);
    dayHdriEnvRT?.dispose();
    eveningHdriEnvRT?.dispose();
    overcastHdriEnvRT?.dispose();
    pmremGen?.dispose();
    scene.remove(root);
    scene.remove(sunFlareGroup);
    scene.remove(hemiLight);
    scene.remove(sunLight);
    scene.remove(fillLight);
    for (const g of disposablesGeo) g.dispose();
    for (const m of disposablesMat) m.dispose();
    for (const t of disposablesTex) t.dispose();
  };

  sceneBuildComplete = true;
  emitProgress('Finalizing 3D Scene...');

  return {
    root,
    groundGroup,
    firstGroup,
    roofGroup,
    furnitureGroup,
    sunLight,
    hemiLight,
    interiorGlowLights,
    poolLight,
    doors,
    doorHitTargets,
    bimHitTargets,
    setCutaway,
    setStoreyVisibility,
    setSectionSlice,
    setTerrainDisplayMode,
    setOuterEnvironment,
    setOuterTreeCount,
    setEnvironmentLoopSettings,
    setFogSettings,
    setAdjacentPlotSettings,
    setLighting,
    setFurnitureLayout,
    setSunRotation,
    setHdriRotation,
    setBirdFlockSettings,
    setShadowQuality,
    setShadowSettings,
    setSunFlareSettings,
    applyMaterialSwatch,
    pickZoneAt,
    highlightZone,
    highlightBimElement,
    toggleDoorById,
    setAllDoors,
    orientBillboards,
    tick,
    dispose,
  };
}
