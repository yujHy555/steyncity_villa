import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Check,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  MapPin,
  Orbit,
  Sparkles,
  Upload,
} from 'lucide-react';
import { buildCourtyardVillaScene, type ZoneMaterialsState } from '../three/CourtyardVillaScene';
import type { ArchPlanShowcaseManifest, Captured3DCameraShot } from '../types/showcase';
import type { ShowcaseAiProvider } from '../services/showcaseAiService';
import {
  buildStandalonePanoramaHtml,
  buildVillaTourHotspots,
  capture360EquirectFromScene,
  estimate360DepthMap,
  generateAi360Panorama,
  generateHeuristic360DepthMap,
  projectFlatPhotoToEquirect,
  upscale360Panorama4K,
  VILLA_360_ROOM_PRESETS,
  type TourRoomNode,
} from '../services/panorama360Service';
import { Panorama360Viewer } from './Panorama360Viewer';
import { ResizablePanel } from './ResizablePanel';

interface Props {
  manifest: ArchPlanShowcaseManifest;
  zoneMaterials: ZoneMaterialsState;
  geminiKey: string;
  falKey: string;
  capturedShot?: Captured3DCameraShot | null;
}

const PANO_LIGHTING_OPTIONS = [
  'Bright South African Daylight',
  'Golden Hour / Sunset Glow',
  'Warm Architectural Dusk',
  'Soft Overcast Editorial',
];

export const Tour360Section: React.FC<Props> = ({
  manifest,
  zoneMaterials,
  geminiKey,
  falKey,
  capturedShot,
}) => {
  const initialUrlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialRoomParam = initialUrlParams?.get('room') || 'pool-terrace';
  const initialLightParam = initialUrlParams?.get('lighting');
  const initialLighting: 'daylight' | 'overcast' | 'dusk' =
    initialLightParam === 'overcast' || initialLightParam === 'dusk' ? initialLightParam : 'daylight';

  const [sourceTab, setSourceTab] = useState<'villa' | 'photo'>('villa');
  const [nodes, setNodes] = useState<TourRoomNode[]>([]);
  const [activeNodeId, setActiveNodeId] = useState<string>(initialRoomParam);
  const [villaLighting, setVillaLighting] = useState<'daylight' | 'overcast' | 'dusk'>(initialLighting);
  const [copiedShareLink, setCopiedShareLink] = useState<boolean>(false);
  const [hostingShareLink, setHostingShareLink] = useState<boolean>(false);
  const [hostedPanoUrls, setHostedPanoUrls] = useState<Record<string, string>>({});
  const [autoUpscale4K, setAutoUpscale4K] = useState<boolean>(true);
  const [isUpscaling4K, setIsUpscaling4K] = useState<boolean>(false);
  const [aiEngine, setAiEngine] = useState<ShowcaseAiProvider>('nano-banana');
  const [aiLighting, setAiLighting] = useState<string>(PANO_LIGHTING_OPTIONS[0]);
  const [stylePrompt, setStylePrompt] = useState<string>('');
  const [parallaxStrength, setParallaxStrength] = useState<number>(0.68);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);
  const [compareBlend, setCompareBlend] = useState<number>(1);
  const [cameraYawRad, setCameraYawRad] = useState<number>(0);

  // Flat Photo -> 360° state
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string>(
    capturedShot?.beautyDataUrl || manifest.slides[0]?.imageUrl || '',
  );
  const [uploadedPhotoName, setUploadedPhotoName] = useState<string>(
    capturedShot ? capturedShot.label : manifest.slides[0]?.label || 'Villa Photo',
  );
  const [photoHfov, setPhotoHfov] = useState<number>(82);

  // Busy / Status state
  const [isCapturingVilla, setIsCapturingVilla] = useState<boolean>(false);
  const [isGeneratingAi, setIsGeneratingAi] = useState<boolean>(false);
  const [statusNote, setStatusNote] = useState<string>(
    'Drag to spin 360° • WASD / Mouse Lean for 6-DoF Depth Parallax • Click floor hotspots to warp between rooms.',
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasCapturedOnceRef = useRef(false);

  const activeNode = nodes.find((n) => n.id === activeNodeId) ?? nodes[0] ?? null;

  /** Captures true 360° CubeCamera equirectangular bubbles + depth maps for all 6 villa rooms! */
  const captureAllVillaRooms = useCallback(
    async (lightingMode: 'daylight' | 'overcast' | 'dusk') => {
      setIsCapturingVilla(true);
      setStatusNote(`Capturing 6 calibrated 360° room bubbles from your 3D Villa (${lightingMode})…`);
      try {
        // Yield 1 frame so status badge paints cleanly
        await new Promise((r) => window.setTimeout(r, 40));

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
        // Subtle architectural bounce fill so 360° room interiors & shadowed soffits read crisply
        const bounceFill = new THREE.HemisphereLight(
          lightingMode === 'dusk' ? '#ffd9b3' : '#f4f8ff',
          lightingMode === 'dusk' ? '#2c2638' : '#7a6f62',
          lightingMode === 'dusk' ? 0.55 : lightingMode === 'overcast' ? 0.5 : 0.62,
        );
        offScene.add(bounceFill);

        // Wait until HDRI & PBR textures finish binding (max 1.8s)
        await assetsReady;
        await new Promise((r) => window.setTimeout(r, 240));
        offRenderer.shadowMap.needsUpdate = true;

        const capturedNodes: TourRoomNode[] = [];
        for (const preset of VILLA_360_ROOM_PRESETS) {
          const panoUrl = capture360EquirectFromScene(offRenderer, offScene, preset.worldPos, 1536, 768);
          const depthUrl = await generateHeuristic360DepthMap(panoUrl, 512, 256);
          capturedNodes.push({
            id: preset.id,
            name: preset.name,
            subtitle: preset.subtitle,
            floor: preset.floor,
            worldPos: preset.worldPos,
            mapXY: preset.mapXY,
            basePanoUrl: panoUrl,
            depthMapUrl: depthUrl,
            hotspots: buildVillaTourHotspots(preset.id),
          });
        }

        rig.dispose();
        offRenderer.dispose();

        setNodes((prev) => {
          const customNodes = prev.filter((p) => p.isCustomPhoto);
          return [...capturedNodes, ...customNodes];
        });
        setActiveNodeId((cur) => (capturedNodes.some((n) => n.id === cur) ? cur : capturedNodes[0].id));
        setStatusNote(
          '6 calibrated 360° villa rooms ready! Click floor rings to warp between rooms, or click "AI Photorealize Room" for DSLR 360° realism.',
        );
      } catch (e) {
        setStatusNote(e instanceof Error ? e.message : 'Failed to capture 360° villa rooms.');
      } finally {
        setIsCapturingVilla(false);
      }
    },
    [zoneMaterials],
  );

  // Auto-capture the 6-room 360° villa tour on first mount
  useEffect(() => {
    if (hasCapturedOnceRef.current) return;
    hasCapturedOnceRef.current = true;
    void captureAllVillaRooms(villaLighting);
  }, [captureAllVillaRooms, villaLighting]);

  /** Converts any uploaded flat photo into a seamless 360° AI panorama + 6-DoF depth-parallax tour node! */
  const handleConvertFlatPhotoTo360 = async () => {
    if (!uploadedPhotoUrl) return;
    setIsGeneratingAi(true);
    setStatusNote('Step 1/3: Projecting flat photo onto 2:1 spherical equirectangular canvas…');
    try {
      const projected = await projectFlatPhotoToEquirect(uploadedPhotoUrl, photoHfov, 1600, 800);
      setStatusNote(`Step 2/3: Outpainting full 360° seamless environment via ${aiEngine.toUpperCase()}…`);
      const aiRes = await generateAi360Panorama({
        sourceEquirectUrl: projected,
        mode: 'flat-photo-outpaint',
        roomLabel: uploadedPhotoName || 'Modern Luxury Architectural Space',
        lighting: aiLighting,
        stylePrompt,
        provider: aiEngine,
        geminiKey,
        falKey,
        autoUpscale4K,
      });

      setStatusNote('Step 3/3: Estimating 360° Depth Map for 6-DoF spatial parallax…');
      const depthUrl = await estimate360DepthMap(aiRes.panoUrl, falKey);

      const newId = `photo-360-${Date.now()}`;
      const newNode: TourRoomNode = {
        id: newId,
        name: `360° Photo · ${uploadedPhotoName.slice(0, 26)}`,
        subtitle: `AI Outpainted 360° Panorama (${photoHfov}° Source FOV)`,
        floor: 1,
        worldPos: [0, 1.65, 0],
        mapXY: [0.5, 0.5],
        basePanoUrl: projected,
        aiPanoUrl: aiRes.panoUrl,
        depthMapUrl: depthUrl,
        isCustomPhoto: true,
        hotspots: [],
      };
      setNodes((prev) => [newNode, ...prev]);
      setActiveNodeId(newId);
      setCompareBlend(1);
      setStatusNote(
        aiRes.note ??
          `360° Photoreal Tour created via ${aiRes.providerUsed.toUpperCase()} with 6-DoF Depth Parallax! Drag to look around & use WASD to lean in 3D.`,
      );
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : 'Flat photo → 360° generation failed.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  /** Upgrades the currently viewed 3D Villa 360° room bubble into a photorealistic 360° photograph! */
  const handlePhotorealizeActiveRoom = async () => {
    if (!activeNode) return;
    setIsGeneratingAi(true);
    setStatusNote(`Photorealizing 360° room "${activeNode.name}" via ${aiEngine.toUpperCase()}…`);
    try {
      const aiRes = await generateAi360Panorama({
        sourceEquirectUrl: activeNode.basePanoUrl,
        mode: activeNode.isCustomPhoto ? 'flat-photo-outpaint' : 'villa-3d-photoreal',
        roomLabel: activeNode.name,
        lighting: aiLighting,
        stylePrompt,
        provider: aiEngine,
        geminiKey,
        falKey,
        autoUpscale4K,
      });
      setStatusNote('Upgrading 360° Depth Map for 6-DoF parallax…');
      const depthUrl = await estimate360DepthMap(aiRes.panoUrl, falKey);

      setNodes((prev) =>
        prev.map((n) =>
          n.id === activeNode.id ? { ...n, aiPanoUrl: aiRes.panoUrl, depthMapUrl: depthUrl } : n,
        ),
      );
      setCompareBlend(1);
      setStatusNote(
        aiRes.note ??
          `Photoreal 360° "${activeNode.name}" ready via ${aiRes.providerUsed.toUpperCase()}! Drag the 3D ↔ AI slider below to compare.`,
      );
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : 'AI 360° photorealization failed.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handlePhotoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      setUploadedPhotoUrl(String(reader.result));
      setUploadedPhotoName(file.name.replace(/\.[^.]+$/, ''));
      setSourceTab('photo');
    };
    reader.readAsDataURL(file);
  };

  // Support opening a shared `?section=tour-360&pano=https://...&title=...` deep link directly in 360° viewer!
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedPano = params.get('pano');
    if (!sharedPano || !/^https?:\/\//i.test(sharedPano)) return;
    const sharedTitle = params.get('title') || 'Shared 360° Panorama';
    void generateHeuristic360DepthMap(sharedPano, 512, 256).then((depthUrl) => {
      const sharedNode: TourRoomNode = {
        id: 'shared-pano-link',
        name: sharedTitle,
        subtitle: 'Shared Interactive 360° AI Panorama Link',
        floor: 1,
        worldPos: [0, 1.7, 0],
        mapXY: [0.5, 0.5],
        basePanoUrl: sharedPano,
        aiPanoUrl: sharedPano,
        depthMapUrl: depthUrl,
        hotspots: [],
        isCustomPhoto: true,
      };
      setNodes((prev) => [sharedNode, ...prev.filter((n) => n.id !== sharedNode.id)]);
      setActiveNodeId(sharedNode.id);
      setCompareBlend(1);
      setStatusNote(`Loaded shared 360° panorama "${sharedTitle}" — drag to look 360°!`);
    });
  }, []);

  // Always prefer the AI-generated panorama for share links whenever one exists for the active room!
  const activeSharePanoSource = activeNode ? activeNode.aiPanoUrl || activeNode.basePanoUrl : '';
  const activeHostedKey = activeNode ? `${activeNode.id}:${activeSharePanoSource.slice(0, 64)}` : '';
  const activeHostedUrl = hostedPanoUrls[activeHostedKey];

  const compressDataUriToJpegBase64 = async (srcUrl: string): Promise<{ base64: string; mimeType: string } | null> => {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = srcUrl;
      });
      const maxW = 4096;
      const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth || maxW));
      const w = Math.max(256, Math.round((img.naturalWidth || maxW) * scale));
      const h = Math.max(128, Math.round((img.naturalHeight || Math.round(maxW / 2)) * scale));
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      cv.getContext('2d')!.drawImage(img, 0, 0, w, h);
      const jpegUri = cv.toDataURL('image/jpeg', 0.85);
      const m = /^data:([^;]+);base64,(.*)$/.exec(jpegUri);
      return m ? { mimeType: m[1], base64: m[2] } : null;
    } catch {
      const m = /^data:([^;]+);base64,(.*)$/.exec(srcUrl);
      return m ? { mimeType: m[1] || 'image/jpeg', base64: m[2] } : null;
    }
  };

  const uploadAiPanoForShare = useCallback(
    async (nodeId: string, panoSource: string): Promise<string | undefined> => {
      if (!panoSource) return undefined;
      if (/^https?:\/\//i.test(panoSource)) return panoSource;
      const key = `${nodeId}:${panoSource.slice(0, 64)}`;
      setHostingShareLink(true);
      try {
        const encoded = await compressDataUriToJpegBase64(panoSource);
        if (!encoded) return undefined;
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'host-pano',
            mimeType: encoded.mimeType,
            referenceBase64: encoded.base64,
          }),
        });
        if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
          const json = (await res.json()) as { url?: string };
          if (json.url) {
            setHostedPanoUrls((prev) => ({ ...prev, [key]: json.url! }));
            return json.url;
          }
        }
      } catch {
        // graceful fallback
      } finally {
        setHostingShareLink(false);
      }
      return undefined;
    },
    [],
  );

  // Auto-host the AI-generated panorama as soon as it finishes generating so the clickable share link ALWAYS points to the AI version!
  useEffect(() => {
    if (!activeNode?.aiPanoUrl) return;
    if (/^https?:\/\//i.test(activeNode.aiPanoUrl)) return;
    if (hostedPanoUrls[activeHostedKey]) return;
    void uploadAiPanoForShare(activeNode.id, activeNode.aiPanoUrl);
  }, [activeNode?.id, activeNode?.aiPanoUrl, activeHostedKey, hostedPanoUrls, uploadAiPanoForShare]);

  const buildShareableTourUrl = (overrideHostedUrl?: string): string => {
    const base =
      typeof window !== 'undefined' && /^https?:/i.test(window.location.origin)
        ? window.location.origin
        : 'https://steyncityvilla.vercel.app';
    const url = new URL(base);
    url.searchParams.set('panoViewer', '1');
    if (activeNode) {
      const publicPano =
        overrideHostedUrl ||
        activeHostedUrl ||
        (/^https?:\/\//i.test(activeSharePanoSource) ? activeSharePanoSource : '');
      if (publicPano) {
        url.searchParams.set('pano', publicPano);
        url.searchParams.set('title', `${manifest.property.title} — ${activeNode.name}`);
        url.searchParams.set('subtitle', `${activeNode.subtitle} • Interactive 360° AI Panorama`);
      } else {
        url.searchParams.set('room', activeNode.id);
        url.searchParams.set('lighting', villaLighting);
        url.searchParams.set('title', `${manifest.property.title} — ${activeNode.name}`);
      }
    }
    return url.toString();
  };

  const shareableUrl = buildShareableTourUrl();
  const isAiShareLinkReady = Boolean(
    activeNode?.aiPanoUrl && (activeHostedUrl || /^https?:\/\//i.test(activeNode.aiPanoUrl)),
  );

  const handleCopyShareLink = async () => {
    let hosted: string | undefined = activeHostedUrl;
    if (!hosted && activeNode?.aiPanoUrl && !/^https?:\/\//i.test(activeNode.aiPanoUrl)) {
      setStatusNote('Uploading your AI 360° panorama for permanent share link…');
      hosted = await uploadAiPanoForShare(activeNode.id, activeNode.aiPanoUrl);
    }
    const finalUrl = buildShareableTourUrl(hosted);
    try {
      await navigator.clipboard.writeText(finalUrl);
      setCopiedShareLink(true);
      setStatusNote(
        hosted || (activeNode?.aiPanoUrl && /^https?:\/\//i.test(activeNode.aiPanoUrl))
          ? 'Copied AI 360° Panorama share link! Opens directly in the full-screen standalone HTML viewer with your AI-generated panorama.'
          : 'Copied 3D 360° Room link! Click "AI Photorealize This 360° Room" first to generate & share the AI version.',
      );
      window.setTimeout(() => setCopiedShareLink(false), 2600);
    } catch {
      setStatusNote(`Share link ready: ${finalUrl}`);
    }
  };

  const handleOpenInteractiveHtmlPreview = async () => {
    if (!activeNode) return;
    const panoUrl = activeNode.aiPanoUrl && compareBlend >= 0.5 ? activeNode.aiPanoUrl : activeNode.basePanoUrl;
    setStatusNote('Opening standalone interactive 360° HTML viewer in a new browser tab…');
    try {
      const html = await buildStandalonePanoramaHtml({
        panoUrl,
        depthMapUrl: activeNode.depthMapUrl,
        title: `${manifest.property.title} — ${activeNode.name}`,
        subtitle: `${activeNode.subtitle} • Interactive 360° WebGL Panorama`,
      });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      setStatusNote('Opened interactive 360° HTML viewer in a new tab! Use Export HTML File to save & send offline.');
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : 'Failed to open HTML viewer preview.');
    }
  };

  const handleUpscaleActive4K = async () => {
    if (!activeNode) return;
    const src = activeNode.aiPanoUrl || activeNode.basePanoUrl;
    setIsUpscaling4K(true);
    setStatusNote('Running 4× AI Super-Resolution (AuraSR v2) to sharpen 360° panorama to 4096×2048…');
    try {
      const res = await upscale360Panorama4K({ panoUrl: src, falKey });
      if (res.upscaled) {
        setNodes((prev) =>
          prev.map((n) => (n.id === activeNode.id ? { ...n, aiPanoUrl: res.panoUrl } : n)),
        );
        setCompareBlend(1);
        setStatusNote(`✓ ${res.note ?? 'Upscaled 360° panorama to crisp 4K (4096×2048)'} — ideal for ultrawide monitors!`);
      } else {
        setStatusNote(res.note ?? '4K AI upscale unavailable.');
      }
    } finally {
      setIsUpscaling4K(false);
    }
  };

  const handleDownloadPano = () => {
    if (!activeNode) return;
    const url = activeNode.aiPanoUrl && compareBlend >= 0.5 ? activeNode.aiPanoUrl : activeNode.basePanoUrl;
    const a = document.createElement('a');
    a.href = url;
    a.download = `ArchPlan_360_Tour_${activeNode.id}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleExportHtmlViewer = async () => {
    if (!activeNode) return;
    const panoUrl = activeNode.aiPanoUrl && compareBlend >= 0.5 ? activeNode.aiPanoUrl : activeNode.basePanoUrl;
    setStatusNote('Packaging standalone interactive 360° HTML viewer…');
    try {
      const html = await buildStandalonePanoramaHtml({
        panoUrl,
        depthMapUrl: activeNode.depthMapUrl,
        title: `${manifest.property.title} — ${activeNode.name}`,
        subtitle: `${activeNode.subtitle} • Interactive 360° WebGL Panorama`,
      });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      const slug = activeNode.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      a.download = `SteynCity_360_Viewer_${slug || activeNode.id}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
      setStatusNote(
        `Exported standalone "${a.download}" — double-click it or share/host the HTML file so anyone can preview this interactive 360° panorama in any browser!`,
      );
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : 'Failed to package standalone HTML panorama.');
    }
  };

  const villaRooms = nodes.filter((n) => !n.isCustomPhoto);
  const customPhotoNodes = nodes.filter((n) => n.isCustomPhoto);

  return (
    <section className="relative flex h-full w-full flex-shrink-0 flex-col overflow-hidden bg-[#F6F3EC] text-[#1C1B18] lg:flex-row">
      {/* Left Studio Control Panel */}
      <ResizablePanel
        storageKey="tour-360-left"
        defaultWidth={385}
        minWidth={290}
        maxWidth={560}
        handleSide="right"
        className="relative flex w-full flex-col justify-between overflow-y-auto border-b border-[#DED7C8] bg-[#FAF8F3] p-5 lg:border-r lg:border-b-0 lg:p-6"
      >
        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <Orbit className="h-4 w-4 text-[#8C7758]" />
              <h2 className="text-lg font-semibold tracking-[0.14em] text-[#1C1B18]">07 / 360° TOUR STUDIO</h2>
            </div>
            <p className="text-xs text-[#6F6A5F]">
              Flat Photo → 360° AI Panorama, 6-DoF Depth Parallax &amp; Multi-Room Villa Tour
            </p>
          </div>

          {/* Mode Toggle: Villa 360° Tour | Flat Photo -> 360° */}
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#DED7C8] bg-white p-1">
            <button
              type="button"
              onClick={() => setSourceTab('villa')}
              className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-[10.5px] font-semibold tracking-wider transition ${
                sourceTab === 'villa' ? 'bg-[#8C7758] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" /> VILLA 360° TOUR
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('photo')}
              className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-[10.5px] font-semibold tracking-wider transition ${
                sourceTab === 'photo' ? 'bg-[#8C7758] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" /> PHOTO → 360°
            </button>
          </div>

          {sourceTab === 'villa' ? (
            <div className="space-y-3">
              {/* Villa Lighting Capture Selector */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">
                    3D VILLA 360° CAPTURE LIGHTING
                  </label>
                  <button
                    type="button"
                    disabled={isCapturingVilla}
                    onClick={() => void captureAllVillaRooms(villaLighting)}
                    className="text-[10px] font-semibold text-[#8C7758] hover:underline disabled:opacity-40"
                  >
                    {isCapturingVilla ? 'Capturing…' : 'Re-Capture All 6'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['daylight', 'overcast', 'dusk'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setVillaLighting(m);
                        void captureAllVillaRooms(m);
                      }}
                      className={`rounded border py-1.5 text-[10px] font-semibold tracking-wider uppercase transition ${
                        villaLighting === m
                          ? 'border-[#8C7758] bg-[#8C7758] text-white'
                          : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
                      }`}
                    >
                      {m === 'dusk' ? 'Evening' : m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Interactive Room List */}
              <div>
                <label className="mb-1.5 block text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">
                  360° TOUR ROOMS ({villaRooms.length})
                </label>
                <div className="space-y-1.5">
                  {villaRooms.map((rm) => {
                    const isSel = activeNode?.id === rm.id;
                    return (
                      <button
                        key={rm.id}
                        type="button"
                        onClick={() => {
                          setActiveNodeId(rm.id);
                          setCompareBlend(rm.aiPanoUrl ? 1 : 0);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition ${
                          isSel
                            ? 'border-[#8C7758] bg-[#8C7758]/12 text-[#1C1B18]'
                            : 'border-[#DED7C8] bg-white text-[#4B473E] hover:border-[#8C7758]'
                        }`}
                      >
                        <div>
                          <div className="text-[11.5px] font-semibold">{rm.name}</div>
                          <div className="text-[10px] text-[#7A7467]">
                            Level {rm.floor} • {rm.hotspots.length} floor links
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-semibold tracking-wider ${
                            rm.aiPanoUrl
                              ? 'bg-emerald-600/15 text-emerald-800 border border-emerald-600/30'
                              : 'bg-[#EDE8DC] text-[#6F6A5F]'
                          }`}
                        >
                          {rm.aiPanoUrl ? 'AI 360°' : '3D 360°'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Upload Flat Photo Box */}
              <div className="rounded-lg border border-dashed border-[#C7AD84] bg-white p-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePhotoUpload(f);
                  }}
                />
                <div className="flex items-center gap-3">
                  {uploadedPhotoUrl ? (
                    <img
                      src={uploadedPhotoUrl}
                      alt="Source flat photo"
                      className="h-16 w-24 flex-shrink-0 rounded border border-[#DED7C8] object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-24 items-center justify-center rounded bg-[#F0EBE1] text-[#8C7758]">
                      <Upload className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="truncate text-[11px] font-semibold text-[#1C1B18]">{uploadedPhotoName}</div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded bg-[#1C1B18] px-2.5 py-1 text-[10px] font-semibold tracking-wider text-white hover:bg-[#8C7758]"
                      >
                        <Upload className="h-3 w-3" /> UPLOAD PHOTO
                      </button>
                      {capturedShot && (
                        <button
                          type="button"
                          onClick={() => {
                            setUploadedPhotoUrl(capturedShot.beautyDataUrl);
                            setUploadedPhotoName(capturedShot.label);
                          }}
                          className="rounded border border-[#DED7C8] bg-[#FAF8F3] px-2 py-1 text-[10px] font-semibold text-[#5A554B] hover:border-[#8C7758]"
                        >
                          Use 3D Shot
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick sample villa photos */}
                <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {manifest.slides.slice(0, 4).map((sl) => (
                    <button
                      key={sl.id}
                      type="button"
                      onClick={() => {
                        setUploadedPhotoUrl(sl.imageUrl);
                        setUploadedPhotoName(sl.label);
                      }}
                      className={`relative flex-shrink-0 overflow-hidden rounded border ${
                        uploadedPhotoUrl === sl.imageUrl ? 'border-[#8C7758] ring-1 ring-[#8C7758]' : 'border-[#DED7C8]'
                      }`}
                    >
                      <img src={sl.imageUrl} alt={sl.label} className="h-9 w-14 object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Camera FOV Slider for Exact Rectilinear -> Equirectangular Projection */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-[0.14em] text-[#6F6A5F]">
                  <span>FLAT PHOTO CAMERA FOV</span>
                  <span className="font-mono-tech text-[#1C1B18]">{photoHfov}°</span>
                </div>
                <input
                  type="range"
                  min={55}
                  max={105}
                  value={photoHfov}
                  onChange={(e) => setPhotoHfov(Number(e.target.value))}
                  className="w-full accent-[#8C7758]"
                />
              </div>

              {customPhotoNodes.length > 0 && (
                <div>
                  <label className="mb-1 block text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">
                    GENERATED 360° PHOTO PANORAMAS ({customPhotoNodes.length})
                  </label>
                  <div className="space-y-1">
                    {customPhotoNodes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setActiveNodeId(n.id);
                          setCompareBlend(1);
                        }}
                        className={`w-full rounded border px-2.5 py-1.5 text-left text-[11px] font-medium ${
                          activeNode?.id === n.id
                            ? 'border-[#8C7758] bg-[#8C7758]/15 text-[#1C1B18]'
                            : 'border-[#DED7C8] bg-white text-[#5A554B]'
                        }`}
                      >
                        {n.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Shared AI 360° Engine & Lighting Settings */}
          <div className="space-y-2.5 border-t border-[#EAE4D7] pt-3">
            <div>
              <label className="mb-1 block text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">
                AI 360° GENERATION ENGINE
              </label>
              <select
                value={aiEngine}
                onChange={(e) => setAiEngine(e.target.value as ShowcaseAiProvider)}
                className="w-full rounded border border-[#DED7C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] focus:border-[#8C7758] focus:outline-none"
              >
                <option value="nano-banana">Nano Banana 2.5 (Fast 360° Photoreal)</option>
                <option value="nano-banana-pro">Nano Banana 3 Pro (Ultra 360° Realism)</option>
                <option value="fal">Fal.ai FLUX.1 Kontext Max (360° Edit)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold tracking-[0.16em] text-[#6F6A5F]">
                ATMOSPHERE &amp; LIGHTING
              </label>
              <select
                value={aiLighting}
                onChange={(e) => setAiLighting(e.target.value)}
                className="w-full rounded border border-[#DED7C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] focus:border-[#8C7758] focus:outline-none"
              >
                {PANO_LIGHTING_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={2}
              value={stylePrompt}
              onChange={(e) => setStylePrompt(e.target.value)}
              placeholder="Optional 360° style prompt (e.g., warm travertine reflections, lush Highveld garden behind camera)…"
              className="w-full rounded border border-[#DED7C8] bg-white px-2.5 py-1.5 text-xs text-[#1C1B18] placeholder:text-[#9E9789] focus:border-[#8C7758] focus:outline-none"
            />

            <label className="flex cursor-pointer items-center justify-between rounded border border-[#DED7C8] bg-white px-2.5 py-1.5 text-[10.5px] font-medium text-[#1C1B18]">
              <span>Auto 4K AI Super-Res (4096×2048 Ultrawide)</span>
              <input
                type="checkbox"
                checked={autoUpscale4K}
                onChange={(e) => setAutoUpscale4K(e.target.checked)}
                className="accent-[#8C7758]"
              />
            </label>

            {/* Primary Action CTA */}
            {sourceTab === 'photo' ? (
              <button
                type="button"
                disabled={isGeneratingAi || isUpscaling4K || !uploadedPhotoUrl}
                onClick={() => void handleConvertFlatPhotoTo360()}
                className="inline-flex w-full items-center justify-center gap-2 rounded bg-[#8C7758] px-4 py-2.5 text-xs font-semibold tracking-[0.14em] text-white shadow-sm transition hover:bg-[#705D43] disabled:opacity-50"
              >
                {isGeneratingAi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                <span>{isGeneratingAi ? 'GENERATING 4K 360° PANORAMA…' : 'MAKE 360° PANORAMA & 3D TOUR'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isGeneratingAi || isUpscaling4K || !activeNode}
                onClick={() => void handlePhotorealizeActiveRoom()}
                className="inline-flex w-full items-center justify-center gap-2 rounded bg-[#8C7758] px-4 py-2.5 text-xs font-semibold tracking-[0.14em] text-white shadow-sm transition hover:bg-[#705D43] disabled:opacity-50"
              >
                {isGeneratingAi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                <span>{isGeneratingAi ? 'PHOTOREALIZING 4K 360° ROOM…' : 'AI PHOTOREALIZE THIS 360° ROOM'}</span>
              </button>
            )}

            {activeNode && (
              <button
                type="button"
                disabled={isUpscaling4K || isGeneratingAi}
                onClick={() => void handleUpscaleActive4K()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#8C7758] bg-[#FAF8F3] px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-[#705D43] transition hover:bg-[#8C7758] hover:text-white disabled:opacity-50"
                title="Run 4× AuraSR v2 AI Super-Resolution to sharpen the current 360° panorama to 4096×2048"
              >
                {isUpscaling4K ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                <span>{isUpscaling4K ? 'UPSCALING TO 4K (4096×2048)…' : '4× AI UPSCALE CURRENT 360° TO 4K'}</span>
              </button>
            )}
          </div>

          {/* 6-DoF Depth Parallax Controls */}
          <div className="space-y-2 border-t border-[#EAE4D7] pt-3">
            <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.14em] text-[#6F6A5F]">
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3 w-3 text-[#8C7758]" /> 6-DoF DEPTH PARALLAX
              </span>
              <span className="font-mono-tech text-[#1C1B18]">{Math.round(parallaxStrength * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(parallaxStrength * 100)}
              onChange={(e) => setParallaxStrength(Number(e.target.value) / 100)}
              className="w-full accent-[#8C7758]"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setAutoSpin((v) => !v)}
                className={`flex-1 rounded border py-1.5 text-[10px] font-semibold tracking-wider transition ${
                  autoSpin
                    ? 'border-[#8C7758] bg-[#8C7758] text-white'
                    : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
                }`}
              >
                {autoSpin ? 'AUTO-SPIN: ON' : 'AUTO-SPIN: OFF'}
              </button>
              <button
                type="button"
                disabled={!activeNode}
                onClick={handleDownloadPano}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded border border-[#1C1B18] bg-[#1C1B18] py-1.5 text-[10px] font-semibold tracking-wider text-white hover:bg-[#8C7758] disabled:opacity-40"
              >
                <Download className="h-3 w-3" /> EXPORT 360° JPG
              </button>
            </div>
            <button
              type="button"
              data-testid="web-export-pano-html-btn"
              disabled={!activeNode}
              onClick={() => void handleExportHtmlViewer()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#8C7758] bg-white py-1.5 text-[10px] font-semibold tracking-wider text-[#1C1B18] transition hover:bg-[#8C7758] hover:text-white disabled:opacity-40"
              title="Download a self-contained interactive HTML file anyone can open or share in a browser to preview this 360° panorama"
            >
              <Orbit className="h-3.5 w-3.5" /> EXPORT INTERACTIVE 360° HTML FILE
            </button>

            {/* Clickable Shareable 360° Link + Open Live HTML Tab */}
            {activeNode && (
              <div className="space-y-1.5 rounded-lg border border-[#DED7C8] bg-white p-2">
                <div className="flex items-center justify-between gap-1 text-[9.5px] font-semibold tracking-wider text-[#6F6A5F]">
                  <span className="inline-flex items-center gap-1">
                    <Link2 className="h-3 w-3 text-[#8C7758]" /> SHAREABLE 360° LINK
                  </span>
                  {hostingShareLink ? (
                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[8.5px] font-bold text-amber-800">
                      UPLOADING AI 360°…
                    </span>
                  ) : isAiShareLinkReady ? (
                    <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[8.5px] font-bold text-emerald-800">
                      ● AI 360° READY
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#EDE8DC] px-1.5 py-0.5 text-[8.5px] font-semibold text-[#6F6A5F]">
                      3D ROOM (RUN AI FIRST)
                    </span>
                  )}
                </div>
                <a
                  href={shareableUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={async (e) => {
                    if (activeNode.aiPanoUrl && !isAiShareLinkReady) {
                      e.preventDefault();
                      const hosted = await uploadAiPanoForShare(activeNode.id, activeNode.aiPanoUrl);
                      window.open(buildShareableTourUrl(hosted), '_blank', 'noopener,noreferrer');
                    }
                  }}
                  className="block truncate rounded bg-[#F6F3EC] px-2 py-1 font-mono-tech text-[9.5px] text-[#705D43] underline decoration-[#C7AD84] hover:text-[#1C1B18]"
                  title={shareableUrl}
                >
                  {hostingShareLink ? 'Preparing AI 360° shareable link…' : shareableUrl}
                </a>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="web-copy-360-link-btn"
                    disabled={hostingShareLink}
                    onClick={() => void handleCopyShareLink()}
                    className="inline-flex items-center justify-center gap-1 rounded border border-[#DED7C8] bg-[#FAF8F3] py-1 text-[9.5px] font-semibold text-[#1C1B18] hover:border-[#8C7758] disabled:opacity-50"
                  >
                    {hostingShareLink ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : copiedShareLink ? (
                      <Check className="h-3 w-3 text-emerald-700" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{hostingShareLink ? 'HOSTING…' : copiedShareLink ? 'LINK COPIED!' : 'COPY LINK'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="web-open-360-html-tab-btn"
                    onClick={() => void handleOpenInteractiveHtmlPreview()}
                    className="inline-flex items-center justify-center gap-1 rounded border border-[#8C7758] bg-[#8C7758] py-1 text-[9.5px] font-semibold text-white hover:bg-[#705D43]"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>OPEN HTML TAB</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Status Footer */}
        <p className="mt-4 rounded border border-[#E5DEC9] bg-[#F4EFE4] p-2.5 text-[10.5px] leading-relaxed text-[#5A554B]">
          {statusNote}
        </p>
      </ResizablePanel>

      {/* Right Interactive 6-DoF 360° Tour Canvas */}
      <div className="relative flex-1 overflow-hidden bg-[#0c1018]">
        {activeNode ? (
          <Panorama360Viewer
            panoUrl={activeNode.basePanoUrl}
            comparePanoUrl={activeNode.aiPanoUrl}
            compareBlend={activeNode.aiPanoUrl ? compareBlend : 0}
            depthMapUrl={activeNode.depthMapUrl}
            parallaxStrength={parallaxStrength}
            autoSpin={autoSpin}
            hotspots={activeNode.hotspots}
            onSelectHotspot={(id) => {
              const target = nodes.find((n) => n.id === id);
              setActiveNodeId(id);
              setCompareBlend(target?.aiPanoUrl ? 1 : 0);
            }}
            onYawChange={setCameraYawRad}
            theme="light"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-[#E5DEC9]">
            <Loader2 className="h-7 w-7 animate-spin text-[#C7AD84]" />
            <span className="text-xs font-semibold tracking-[0.18em]">CAPTURING 360° VILLA TOUR BUBBLES…</span>
          </div>
        )}

        {/* Top-Left Room Badge */}
        {activeNode && (
          <div className="pointer-events-none absolute top-4 left-4 z-20 rounded-xl border border-white/20 bg-black/70 px-3.5 py-2 text-white backdrop-blur-md">
            <div className="flex items-center gap-2">
              <Compass className="h-3.5 w-3.5 text-[#C7AD84]" />
              <span className="text-xs font-semibold tracking-[0.12em] uppercase">{activeNode.name}</span>
            </div>
            <div className="mt-0.5 text-[10px] text-white/70">
              {activeNode.subtitle} • Drag to Look 360° • WASD / Mouse Lean for 6-DoF Depth Parallax
            </div>
          </div>
        )}

        {/* Live 3D 360° <-> AI Photoreal 360° Crossfade Pill */}
        {activeNode?.aiPanoUrl && (
          <div className="absolute top-4 right-4 z-20 flex items-center gap-2.5 rounded-full border border-[#C7AD84]/60 bg-black/75 px-3.5 py-1.5 text-[10px] font-semibold tracking-wider text-white backdrop-blur-md">
            <span className={compareBlend < 0.5 ? 'text-[#F5EAD6]' : 'text-white/55'}>
              {activeNode.isCustomPhoto ? 'FLAT PROJ' : '3D 360°'}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(compareBlend * 100)}
              onChange={(e) => setCompareBlend(Number(e.target.value) / 100)}
              className="w-24 accent-[#C7AD84]"
            />
            <span className={compareBlend >= 0.5 ? 'text-[#F5EAD6]' : 'text-white/55'}>AI PHOTOREAL</span>
          </div>
        )}

        {/* Bottom-Left Interactive Floor-Plan 360° Radar with Rotating Vision Cone */}
        {villaRooms.length > 0 && !activeNode?.isCustomPhoto && (
          <div className="absolute bottom-4 left-4 z-20 w-44 rounded-xl border border-white/20 bg-black/75 p-2.5 text-white backdrop-blur-md">
            <div className="mb-1.5 flex items-center justify-between text-[9px] font-semibold tracking-[0.16em] text-[#C7AD84]">
              <span>FLOOR PLAN RADAR</span>
              <span>360°</span>
            </div>
            <div className="relative h-28 w-full rounded-lg border border-white/15 bg-[#151a22]">
              {/* Simplified villa footprint outline */}
              <svg viewBox="0 0 100 100" className="h-full w-full">
                <rect x="14" y="24" width="72" height="44" rx="3" fill="rgba(199,173,132,0.12)" stroke="rgba(199,173,132,0.45)" strokeWidth="1.2" />
                <rect x="44" y="70" width="32" height="14" rx="2" fill="rgba(56,189,248,0.25)" stroke="rgba(56,189,248,0.65)" strokeWidth="1" />
                <line x1="6" y1="10" x2="94" y2="10" stroke="rgba(255,255,255,0.22)" strokeWidth="3" />
                {/* Active room FOV vision cone */}
                {activeNode && (
                  <g
                    transform={`translate(${activeNode.mapXY[0] * 100}, ${activeNode.mapXY[1] * 100}) rotate(${(cameraYawRad * 180) / Math.PI})`}
                  >
                    <path d="M 0 0 L -11 -22 A 24 24 0 0 1 11 -22 Z" fill="rgba(199,173,132,0.38)" />
                  </g>
                )}
              </svg>
              {villaRooms.map((rm) => {
                const isSel = activeNode?.id === rm.id;
                return (
                  <button
                    key={rm.id}
                    type="button"
                    title={rm.name}
                    onClick={() => {
                      setActiveNodeId(rm.id);
                      setCompareBlend(rm.aiPanoUrl ? 1 : 0);
                    }}
                    style={{ left: `${rm.mapXY[0] * 100}%`, top: `${rm.mapXY[1] * 100}%` }}
                    className={`absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border transition ${
                      isSel
                        ? 'scale-125 border-white bg-[#C7AD84] shadow-[0_0_10px_#C7AD84]'
                        : rm.aiPanoUrl
                          ? 'border-emerald-300 bg-emerald-500/80 hover:scale-125'
                          : 'border-white/70 bg-white/40 hover:scale-125'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
