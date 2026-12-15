export type SectionId =
  | 'overview'
  | 'floor-plans'
  | 'elevations'
  | 'inspector-3d'
  | 'walkthrough'
  | 'render-studio'
  | 'tour-360'
  | 'enquire';

export interface ShowcaseSlide {
  id: string;
  label: string;
  caption: string;
  lighting: 'daylight' | 'dusk' | 'overcast' | 'interior';
  imageUrl: string;
}

export interface RoomSpec {
  id: string;
  name: string;
  level: 'ground' | 'first';
  areaSqm: number;
  dimensionsMm: string;
  summary: string;
  xPct: number;
  yPct: number;
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
}

export interface MaterialSwatch {
  id: string;
  name: string;
  category: 'STONE' | 'TIMBER' | 'METALS' | 'FINISHES';
  hex: string;
  secondaryHex: string;
  roughness: number;
  metalness: number;
  pattern: 'stone' | 'wood' | 'brushed' | 'terrazzo' | 'plaster' | 'slate';
  defaultZoneId: MaterialZoneId;
  description: string;
}

export type MaterialZoneId =
  | 'terrace'
  | 'stone-piers'
  | 'timber-soffit'
  | 'facade-plaster'
  | 'metal-frames';

export interface PanoramaZone {
  id: string;
  name: string;
  subtitle: string;
  imageUrl: string;
  duskImageUrl: string;
  description: string;
  hotspots: {
    targetZoneId: string;
    label: string;
    yawDeg: number;
    pitchDeg: number;
  }[];
}

export interface VideoDetectionObject {
  id: string;
  label: string;
  category: 'facade' | 'glazing' | 'pool' | 'terrace' | 'bedroom' | 'courtyard';
  bboxNorm: [number, number, number, number];
  confidence: number;
}

export interface VideoDetectionTrackFrame {
  timeSec: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  objects: VideoDetectionObject[];
}

export interface ElevationView {
  id: 'north' | 'south' | 'east' | 'west';
  title: string;
  subtitle: string;
  datumPeak: string;
  datumFirst: string;
  datumGround: string;
  imageUrl?: string;
  callouts: { label: string; x: number; y: number; anchorX: number; anchorY: number }[];
}

export interface IsometricModelSheet {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
}

export interface Captured3DCameraShot {
  id: string;
  mode: 'still' | 'video';
  beautyDataUrl: string;
  normalDataUrl?: string;
  endBeautyDataUrl?: string;
  endCameraPosition?: [number, number, number];
  endCameraTarget?: [number, number, number];
  videoDurationSec?: number;
  videoPreviewFrames?: string[];
  videoMotionSummary?: string;
  focalLengthMm: number;
  aspectRatio: '16:9' | '4:3' | '1:1' | '9:16';
  cameraHeightM: number;
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  lighting: 'daylight' | 'overcast' | 'dusk';
  materialSummary: string;
  label: string;
}

export interface ArchPlanShowcaseManifest {
  version: string;
  brand: {
    estateName: string;
    domainLabel: string;
    ctaLabel: string;
    navLinks: string[];
  };
  property: {
    title: string;
    subtitle: string;
    tagline: string;
    location: string;
    bedrooms: string;
    bathrooms: string;
    totalAreaSqm: number;
    groundAreaSqm: number;
    firstAreaSqm: number;
    highlightPill: string;
    stylePill: string;
    salesPhone: string;
    salesEmail: string;
    salesHours: string;
  };
  slides: ShowcaseSlide[];
  rooms: RoomSpec[];
  elevations: ElevationView[];
  roofPlanImageUrl?: string;
  isometricSheets?: IsometricModelSheet[];
  materials: MaterialSwatch[];
  defaultZoneMaterials: Record<MaterialZoneId, string>;
  panoramas: PanoramaZone[];
  walkthrough: {
    durationLabel: string;
    durationSec: number;
    posterDayUrl: string;
    posterDuskUrl: string;
    gameUrl: string | null;
    videoUrl: string | null;
    detectionTracks: VideoDetectionTrackFrame[];
  };
  renderStudio: {
    viewpoints: {
      id: string;
      label: string;
      dayUrl: string;
      duskUrl: string;
      overcastUrl: string;
      promptHint: string;
      cameraPos: [number, number, number];
      cameraTarget: [number, number, number];
    }[];
  };
}
