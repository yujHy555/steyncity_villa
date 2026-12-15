import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Columns2,
  Download,
  Film,
  Image as ImageIcon,
  KeyRound,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { generateShowcaseRender, generateShowcaseVideo, type ShowcaseAiProvider } from '../services/showcaseAiService';
import type { ZoneMaterialsState } from '../three/CourtyardVillaScene';
import type { ArchPlanShowcaseManifest, Captured3DCameraShot } from '../types/showcase';
import { ResizablePanel } from './ResizablePanel';

interface Props {
  manifest: ArchPlanShowcaseManifest;
  zoneMaterials: ZoneMaterialsState;
  geminiKey: string;
  falKey: string;
  onUpdateKeys: (gemini: string, fal: string) => void;
  capturedShot?: Captured3DCameraShot | null;
  savedShots?: Captured3DCameraShot[];
  autoRenderNonce?: number;
  onSelectSavedShot?: (shot: Captured3DCameraShot) => void;
  onJumpToCameraMode?: () => void;
}

const WEB_PROMPT_CHIPS = [
  'Golden sunset glow & glass reflections',
  'Warm glowing interior chandeliers',
  'Lush olive trees & lavender',
  'Crisp natural architectural sunlight',
];

const LIGHTING_PRESETS = [
  'Golden Hour / Dusk',
  'Bright Daylight',
  'Night Architectural',
  'Overcast Dawn',
  'Sunset Glow',
];

const STYLE_PRESETS = [
  'Photoreal Architectural Photography',
  'Editorial Luxury Magazine',
  'Warm Mediterranean Twilight',
  'Crisp Minimalist Daylight',
];

const WEB_IMAGE_RESOLUTIONS = [
  { id: '1280x720', label: 'HD 720p (1280 × 720 · 16:9)', width: 1280, height: 720 },
  { id: '1920x1080', label: 'Full HD 1080p (1920 × 1080 · 16:9)', width: 1920, height: 1080 },
  { id: '2560x1440', label: '2K QHD (2560 × 1440 · 16:9)', width: 2560, height: 1440 },
  { id: '3840x2160', label: '4K UHD (3840 × 2160 · 16:9)', width: 3840, height: 2160 },
  { id: '1024x1024', label: 'Square (1024 × 1024 · 1:1)', width: 1024, height: 1024 },
  { id: '1080x1920', label: 'Vertical Story (1080 × 1920 · 9:16)', width: 1080, height: 1920 },
];

const WEB_VIDEO_RESOLUTIONS: { id: string; label: string; width: number; height: number; aspectRatio: '16:9' | '1:1' | '9:16' }[] = [
  { id: '1280x720', label: '720p HD Video (1280 × 720 · 16:9)', width: 1280, height: 720, aspectRatio: '16:9' },
  { id: '1920x1080', label: '1080p Full HD (1920 × 1080 · 16:9)', width: 1920, height: 1080, aspectRatio: '16:9' },
  { id: '1080x1080', label: 'Square Social (1080 × 1080 · 1:1)', width: 1080, height: 1080, aspectRatio: '1:1' },
  { id: '1080x1920', label: 'Vertical Reel (1080 × 1920 · 9:16)', width: 1080, height: 1920, aspectRatio: '9:16' },
];

export const RenderStudioSection: React.FC<Props> = ({
  manifest,
  zoneMaterials,
  geminiKey,
  falKey,
  onUpdateKeys,
  capturedShot,
  savedShots = [],
  autoRenderNonce = 0,
  onSelectSavedShot,
  onJumpToCameraMode,
}) => {
  const viewpoints = manifest.renderStudio.viewpoints;
  const [outputMode, setOutputMode] = useState<'still' | 'video'>('still');
  const [aiEngine, setAiEngine] = useState<ShowcaseAiProvider>('nano-banana');
  const [imageResId, setImageResId] = useState<string>('1920x1080');
  const [videoResId, setVideoResId] = useState<string>('1920x1080');
  const [use3dCapture, setUse3dCapture] = useState(false);

  const activeImageRes = WEB_IMAGE_RESOLUTIONS.find((r) => r.id === imageResId) ?? WEB_IMAGE_RESOLUTIONS[1];
  const activeVideoRes = WEB_VIDEO_RESOLUTIONS.find((r) => r.id === videoResId) ?? WEB_VIDEO_RESOLUTIONS[1];
  const [selectedViewpointId, setSelectedViewpointId] = useState(viewpoints[0]?.id ?? 'rear-poolside');
  const [selectedLighting, setSelectedLighting] = useState(LIGHTING_PRESETS[0]);
  const [selectedStyle, setSelectedStyle] = useState(STYLE_PRESETS[0]);
  const [materialStyle, setMaterialStyle] = useState(
    `${zoneMaterials['timber-soffit'].name} & ${zoneMaterials['stone-piers'].name}`,
  );
  const [customPrompt, setCustomPrompt] = useState('');
  const [sliderPct, setSliderPct] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [beforeUrl, setBeforeUrl] = useState<string>(viewpoints[0]?.dayUrl ?? manifest.slides[0]?.imageUrl);
  const [renderedUrl, setRenderedUrl] = useState<string>(viewpoints[0]?.duskUrl ?? manifest.slides[1]?.imageUrl);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoBlend, setVideoBlend] = useState(0);
  const [isRendering, setIsRendering] = useState(false);
  const [statusNote, setStatusNote] = useState<string>('Frame any angle in 04 / 3D Inspector Camera Mode or choose a preset below.');
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [popupRender, setPopupRender] = useState<{
    imageUrl: string;
    beforeUrl: string;
    width: number;
    height: number;
    providerLabel: string;
    lightingLabel: string;
  } | null>(null);
  const [popupVideo, setPopupVideo] = useState<{
    videoUrl?: string;
    previewFrames?: string[];
    width: number;
    height: number;
    durationSec: number;
    providerLabel: string;
    lightingLabel: string;
  } | null>(null);
  const [popupFitMode, setPopupFitMode] = useState<'actual' | 'fit'>('actual');
  const [popupShowBefore, setPopupShowBefore] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const popupPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const decodedPreviewImgsRef = useRef<HTMLImageElement[]>([]);
  const previewProgressRef = useRef<number>(0);
  const previewPlayingRef = useRef<boolean>(false);
  previewPlayingRef.current = videoPlaying;

  useEffect(() => {
    if (!popupRender && !popupVideo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopupRender(null);
        setPopupVideo(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [popupRender, popupVideo]);

  const latestShotRef = useRef<Captured3DCameraShot | null>(capturedShot ?? null);
  latestShotRef.current = capturedShot ?? null;
  const renderSeqRef = useRef(0);
  void autoRenderNonce;

  const activeVp = viewpoints.find((v) => v.id === selectedViewpointId) ?? viewpoints[0];

  const playRealityWipe = () => {
    setSliderPct(90);
    let step = 0;
    const total = 22;
    const timer = window.setInterval(() => {
      step++;
      const t = step / total;
      const eased = 1 - Math.pow(1 - t, 3);
      setSliderPct(Math.round(90 - eased * 52));
      if (step >= total) window.clearInterval(timer);
    }, 28);
  };

  // Auto-load exact 3D/Game snapshot sent from 04 / 3D Inspector or 05 / Game Mode!
  useEffect(() => {
    if (!capturedShot) return;
    // Invalidate any stale in-flight older render so the new snapshot is ALWAYS current!
    renderSeqRef.current++;
    setIsRendering(false);
    setUse3dCapture(true);
    setOutputMode(capturedShot.mode);
    setBeforeUrl(capturedShot.beautyDataUrl);
    setRenderedUrl(capturedShot.beautyDataUrl);
    setVideoUrl(null);
    previewProgressRef.current = 0;
    setVideoBlend(0);
    setVideoPlaying(capturedShot.mode === 'video' && Boolean(capturedShot.videoPreviewFrames && capturedShot.videoPreviewFrames.length > 1));
    setSliderPct(50);
    // Clear stale custom prompt from previous viewpoints so backyard cues never bleed onto front street shots
    setCustomPrompt('');
    setSelectedLighting(
      capturedShot.lighting === 'dusk'
        ? 'Golden Hour / Dusk'
        : capturedShot.lighting === 'overcast'
          ? 'Overcast Dawn'
          : 'Bright Daylight',
    );
    setStatusNote(
      capturedShot.mode === 'video'
        ? `Loaded 3D Video Path "${capturedShot.label}" (${capturedShot.endBeautyDataUrl ? 'Start + End keyframes' : 'Start frame'} · ${capturedShot.videoDurationSec ?? 5}s) — choose your Video Size, Style, Lighting & Prompt, then click GENERATE AI VIDEO.`
        : `Loaded 3D snapshot "${capturedShot.label}" (${capturedShot.focalLengthMm}mm • ${capturedShot.aspectRatio}) — choose your Engine, Resolution, Style, Lighting & Prompt, then click RENDER PHOTOREAL STILL.`,
    );
  }, [capturedShot]);

  // Pre-decode all captured 3D preview frames ONCE into memory for locked 60fps canvas playback (zero base64 stutter!)
  useEffect(() => {
    const seq = capturedShot?.videoPreviewFrames;
    if (!seq || seq.length === 0) {
      decodedPreviewImgsRef.current = [];
      return;
    }
    let cancelled = false;
    const imgs: HTMLImageElement[] = new Array(seq.length);
    seq.forEach((src, i) => {
      const im = new Image();
      im.onload = () => {
        if (cancelled) return;
        imgs[i] = im;
        if (i === 0) {
          decodedPreviewImgsRef.current = imgs;
          const drawFirst = (cv: HTMLCanvasElement | null) => {
            if (!cv) return;
            cv.width = im.naturalWidth || 960;
            cv.height = im.naturalHeight || 540;
            cv.getContext('2d')?.drawImage(im, 0, 0, cv.width, cv.height);
          };
          drawFirst(previewCanvasRef.current);
          drawFirst(popupPreviewCanvasRef.current);
        }
      };
      im.src = src;
    });
    decodedPreviewImgsRef.current = imgs;
    return () => {
      cancelled = true;
    };
  }, [capturedShot?.videoPreviewFrames]);

  // Silky 60fps zero-stutter canvas playback loop (draws pre-decoded frames directly without React re-renders per frame!)
  useEffect(() => {
    if (outputMode !== 'video' || videoUrl) return;
    const seqLen = capturedShot?.videoPreviewFrames?.length ?? 0;
    if (seqLen < 2) return;
    const durMs = Math.max(1000, (capturedShot?.videoDurationSec ?? 5) * 1000);
    let rafId = 0;
    let lastNow = performance.now();
    let uiTick = 0;

    const drawAtProgress = (p: number) => {
      const imgs = decodedPreviewImgsRef.current;
      if (!imgs.length) return;
      const idx = Math.min(imgs.length - 1, Math.max(0, Math.round(p * (imgs.length - 1))));
      const im = imgs[idx] ?? imgs[0];
      if (!im || !im.complete || !im.naturalWidth) return;
      for (const cv of [previewCanvasRef.current, popupPreviewCanvasRef.current]) {
        if (!cv) continue;
        if (cv.width !== im.naturalWidth || cv.height !== im.naturalHeight) {
          cv.width = im.naturalWidth;
          cv.height = im.naturalHeight;
        }
        cv.getContext('2d')?.drawImage(im, 0, 0, cv.width, cv.height);
      }
    };

    const loop = (now: number) => {
      rafId = window.requestAnimationFrame(loop);
      const dt = Math.min(80, now - lastNow);
      lastNow = now;
      if (previewPlayingRef.current) {
        let next = previewProgressRef.current + dt / durMs;
        if (next >= 1) next = 0;
        previewProgressRef.current = next;
      }
      drawAtProgress(previewProgressRef.current);
      uiTick++;
      if (uiTick % 4 === 0) {
        setVideoBlend(previewProgressRef.current);
      }
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [outputMode, videoUrl, capturedShot?.videoPreviewFrames, capturedShot?.videoDurationSec]);

  const handleRenderStill = async (shotOverride?: Captured3DCameraShot | null) => {
    const activeShot = shotOverride ?? (use3dCapture ? latestShotRef.current : null);
    const reqId = ++renderSeqRef.current;
    setIsRendering(true);
    if (activeShot) {
      setBeforeUrl(activeShot.beautyDataUrl);
    }
    setStatusNote(
      activeShot
        ? `Rendering ${activeImageRes.width}×${activeImageRes.height} 1:1 camera-locked photoreal AI view (${activeShot.label})…`
        : `Generating camera-locked ${activeImageRes.width}×${activeImageRes.height} architectural visualization...`,
    );
    try {
      const materialSummary = `${materialStyle}; Terrace: ${zoneMaterials.terrace.name}; Soffit: ${zoneMaterials['timber-soffit'].name}; Stone: ${zoneMaterials['stone-piers'].name}; Frames: ${zoneMaterials['metal-frames'].name}`;
      const res = await generateShowcaseRender(manifest, {
        viewpointId: selectedViewpointId,
        lighting: selectedLighting,
        stylePreset: selectedStyle,
        targetWidth: activeImageRes.width,
        targetHeight: activeImageRes.height,
        materialSummary,
        customPrompt,
        provider:
          aiEngine === 'auto'
            ? geminiKey
              ? 'nano-banana'
              : falKey
                ? 'fal'
                : 'auto'
            : aiEngine,
        geminiKey,
        falKey,
        ...(activeShot
          ? {
              referenceImageUrl: activeShot.beautyDataUrl,
              normalImageUrl: activeShot.normalDataUrl,
              cameraMeta: {
                focalLengthMm: activeShot.focalLengthMm,
                aspectRatio: activeShot.aspectRatio,
                cameraHeightM: activeShot.cameraHeightM,
              },
            }
          : {}),
      });
      // Ignore stale result if user snapped a newer camera view while this render was in flight!
      if (reqId !== renderSeqRef.current) return;
      const resolvedBeforeUrl = activeShot ? activeShot.beautyDataUrl : activeVp.dayUrl;
      setRenderedUrl(res.imageUrl);
      setBeforeUrl(resolvedBeforeUrl);
      playRealityWipe();
      setStatusNote(
        res.note ??
          `Rendered (${activeImageRes.width}×${activeImageRes.height}) via ${res.providerUsed.toUpperCase()} • Exact 1:1 3D Camera Locked • Ready to Download`,
      );
      setPopupFitMode('actual');
      setPopupShowBefore(false);
      setPopupRender({
        imageUrl: res.imageUrl,
        beforeUrl: resolvedBeforeUrl,
        width: activeImageRes.width,
        height: activeImageRes.height,
        providerLabel: res.providerUsed.toUpperCase(),
        lightingLabel: selectedLighting,
      });
    } catch (e) {
      if (reqId !== renderSeqRef.current) return;
      setStatusNote(e instanceof Error ? e.message : 'Render request failed');
    } finally {
      if (reqId === renderSeqRef.current) setIsRendering(false);
    }
  };

  const handleRenderVideo = async (shotOverride?: Captured3DCameraShot | null) => {
    const activeShot = shotOverride ?? (use3dCapture ? capturedShot : null);
    setIsRendering(true);
    setStatusNote(`Generating ${activeVideoRes.width}×${activeVideoRes.height} (${activeVideoRes.aspectRatio}) AI architectural video...`);
    try {
      const startImg = activeShot ? activeShot.beautyDataUrl : renderedUrl;
      const prompt = [
        `${manifest.property.title}, ${selectedStyle}, ${selectedLighting}.`,
        `Materials: ${materialStyle}.`,
        activeShot?.videoMotionSummary ? `Camera Move: ${activeShot.videoMotionSummary}.` : '',
        customPrompt.trim()
          ? `Client Prompt: ${customPrompt.trim()}.`
          : 'Smooth slow cinema gimbal move preserving exact 3D house geometry, cantilevered roofs, glazing mullions, and water ripples.',
      ]
        .filter(Boolean)
        .join(' ');
      const res = await generateShowcaseVideo({
        prompt,
        lighting: selectedLighting.toLowerCase().includes('dusk') || selectedLighting.toLowerCase().includes('night') ? 'dusk' : 'daylight',
        startImageUrl: startImg,
        endImageUrl: activeShot?.endBeautyDataUrl,
        durationSec: activeShot?.videoDurationSec ?? 5,
        aspectRatio: activeVideoRes.aspectRatio,
        targetWidth: activeVideoRes.width,
        targetHeight: activeVideoRes.height,
        provider: falKey ? 'fal' : 'auto',
        keyframeEngine: aiEngine,
        manifest,
        stylePreset: selectedStyle,
        lightingLabel: selectedLighting,
        materialSummary: materialStyle,
        geminiKey,
        falKey,
        onProgress: (msg) => setStatusNote(msg),
      });
      if (res.videoUrl) {
        setVideoUrl(res.videoUrl);
        const engineLabel =
          aiEngine === 'nano-banana-pro'
            ? 'NANO BANANA 3 PRO + VEO 3.1 FAST'
            : aiEngine === 'nano-banana'
              ? 'NANO BANANA 2.5 + VEO 3.1 FAST'
              : 'VEO 3.1 FAST / KLING 2.1 PRO';
        setStatusNote(res.note ? `${res.note} • Ready to Save!` : `Live AI Video ready (${engineLabel})!`);
        setPopupFitMode('actual');
        setPopupVideo({
          videoUrl: res.videoUrl,
          width: activeVideoRes.width,
          height: activeVideoRes.height,
          durationSec: activeShot?.videoDurationSec ?? 5,
          providerLabel: engineLabel,
          lightingLabel: selectedLighting,
        });
      } else {
        setVideoUrl(null);
        setVideoPlaying(true);
        setStatusNote(
          res.note ??
            `3D Camera Preview (${activeVideoRes.width}×${activeVideoRes.height} · ${activeVideoRes.aspectRatio}) playing.`,
        );
      }
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : 'Video generation notice');
    } finally {
      setIsRendering(false);
    }
  };

  const handleSave3DPreviewClip = async () => {
    const imgs = decodedPreviewImgsRef.current.filter((im) => im && im.complete && im.naturalWidth);
    if (imgs.length < 2 || typeof MediaRecorder === 'undefined') return;
    const durSec = capturedShot?.videoDurationSec ?? 5;
    setStatusNote('Recording smooth 3D camera preview clip (.webm)…');
    const cv = document.createElement('canvas');
    cv.width = imgs[0].naturalWidth || 960;
    cv.height = imgs[0].naturalHeight || 540;
    const ctx = cv.getContext('2d')!;
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const recorder = new MediaRecorder(cv.captureStream(30), { mimeType: mime });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    const done = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });
    recorder.start();
    const frameMs = Math.max(33, Math.round((durSec * 1000) / imgs.length));
    for (const im of imgs) {
      ctx.drawImage(im, 0, 0, cv.width, cv.height);
      await new Promise((r) => window.setTimeout(r, frameMs));
    }
    recorder.stop();
    const blob = await done;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ArchPlan_3D_Camera_Preview_${durSec}s.webm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    setStatusNote(`Saved 3D camera preview clip (${a.download})!`);
  };

  const handleDownloadVideo = async (urlToSave?: string) => {
    const src = urlToSave ?? videoUrl;
    if (!src) return;
    const filename = `ArchPlan_AI_Video_${activeVideoRes.id}_${selectedLighting.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.mp4`;
    try {
      const resp = await fetch(src);
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch {
      const link = document.createElement('a');
      link.href = src;
      link.download = filename;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };

  const handleDownloadRender = () => {
    const link = document.createElement('a');
    link.href = renderedUrl;
    link.download = `ArchPlan_AI_Render_${use3dCapture ? '3D_Camera' : activeVp.id}_${activeImageRes.id}_${selectedLighting.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.jpg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <section className="relative flex h-full w-full flex-shrink-0 flex-col overflow-hidden bg-[#F6F3EC] text-[#1C1B18] lg:flex-row">
      {/* Left Control Column (horizontally resizable & adaptive) */}
      <ResizablePanel
        storageKey="render-studio-left"
        defaultWidth={385}
        minWidth={280}
        maxWidth={600}
        handleSide="right"
        className="relative flex w-full flex-col justify-between overflow-y-auto border-b border-[#DED7C8] bg-[#FAF8F3] p-5 lg:border-r lg:border-b-0 lg:p-6"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold tracking-[0.14em] text-[#1C1B18]">06 / AI RENDER STUDIO</h2>
              <p className="text-xs text-[#6F6A5F]">3D-Locked Photorealistic Stills &amp; AI Video Over Your Exact Frame</p>
            </div>
            <button
              onClick={() => setShowKeyModal((v) => !v)}
              title="Configure Live AI Provider Keys"
              className="rounded border border-[#DED7C8] bg-white p-1.5 text-[#5A554B] hover:border-[#8C7758]"
            >
              <KeyRound className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* STILL PHOTO | AI VIDEO Mode Switch */}
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#DED7C8] bg-white p-1">
            <button
              type="button"
              data-testid="render-mode-still"
              onClick={() => setOutputMode('still')}
              className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-[11px] font-semibold tracking-wider transition ${
                outputMode === 'still' ? 'bg-[#8C7758] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" /> STILL PHOTO
            </button>
            <button
              type="button"
              data-testid="render-mode-video"
              onClick={() => setOutputMode('video')}
              className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-[11px] font-semibold tracking-wider transition ${
                outputMode === 'video' ? 'bg-[#8C7758] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
              }`}
            >
              <Film className="h-3.5 w-3.5" /> AI VIDEO
            </button>
          </div>

          {showKeyModal && (
            <div className="space-y-2 rounded-lg border border-[#8C7758]/40 bg-white p-3 text-xs">
              <div className="font-semibold text-[#1C1B18]">Optional Live Cloud AI Keys (Gemini / Fal.ai)</div>
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => onUpdateKeys(e.target.value, falKey)}
                placeholder="Gemini API Key (AIza...)"
                className="w-full rounded border border-[#DED7C8] px-2.5 py-1.5 text-xs outline-none focus:border-[#8C7758]"
              />
              <input
                type="password"
                value={falKey}
                onChange={(e) => onUpdateKeys(geminiKey, e.target.value)}
                placeholder="Fal.ai Key (for Flux / Kling AI Video)"
                className="w-full rounded border border-[#DED7C8] px-2.5 py-1.5 text-xs outline-none focus:border-[#8C7758]"
              />
            </div>
          )}

          {/* 3D CAMERA SNAPSHOT SOURCE CARD */}
          <div className="rounded-lg border border-[#8C7758]/50 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold tracking-[0.14em] text-[#8C7758]">
                {capturedShot ? '● LIVE 3D CAMERA CAPTURE LOCKED' : '3D CAMERA CAPTURE BRIDGE'}
              </span>
              {onJumpToCameraMode && (
                <button
                  type="button"
                  onClick={onJumpToCameraMode}
                  className="inline-flex items-center gap-1 rounded border border-[#8C7758] px-2 py-0.5 text-[10px] font-semibold text-[#8C7758] hover:bg-[#8C7758] hover:text-white"
                >
                  <Camera className="h-3 w-3" /> {capturedShot ? 'Reframe 3D' : 'Open 3D Camera'}
                </button>
              )}
            </div>
            {capturedShot ? (
              <div className="mt-2 space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="relative flex-shrink-0">
                    <img
                      src={capturedShot.beautyDataUrl}
                      alt="Captured 3D Camera Start"
                      className="h-14 w-20 rounded border border-[#DED7C8] object-cover"
                    />
                    {capturedShot.endBeautyDataUrl && (
                      <span className="absolute bottom-0.5 left-0.5 rounded bg-emerald-900/85 px-1 font-mono-tech text-[8px] font-bold text-emerald-200">
                        START
                      </span>
                    )}
                  </div>
                  {capturedShot.endBeautyDataUrl && (
                    <div className="relative flex-shrink-0">
                      <img
                        src={capturedShot.endBeautyDataUrl}
                        alt="Captured 3D Camera End"
                        className="h-14 w-20 rounded border border-[#DED7C8] object-cover"
                      />
                      <span className="absolute bottom-0.5 left-0.5 rounded bg-sky-900/85 px-1 font-mono-tech text-[8px] font-bold text-sky-200">
                        END · {capturedShot.videoDurationSec ?? 5}s
                      </span>
                    </div>
                  )}
                  <div className="min-w-0 flex-1 text-[10.5px] text-[#4B473E]">
                    <div className="font-semibold text-[#1C1B18] truncate">{capturedShot.label}</div>
                    <div className="font-mono-tech text-[9.5px] text-[#8C7758]">
                      {capturedShot.focalLengthMm}mm • {capturedShot.aspectRatio} • {capturedShot.cameraHeightM.toFixed(1)}m H
                    </div>
                    <label className="mt-1 inline-flex items-center gap-1.5 text-[10px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={use3dCapture}
                        onChange={(e) => setUse3dCapture(e.target.checked)}
                      />
                      <span>Render over exact 3D snapshot</span>
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] text-[#6F6A5F]">
                Go to <strong>04 / 3D Inspector → Camera Mode</strong> to frame any custom angle &amp; send it here for geometry-locked AI rendering.
              </p>
            )}
          </div>

          {/* PRESET VIEWPOINTS (when not using custom 3D capture) */}
          {!use3dCapture && (
            <div>
              <div className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#5A554B]">PRESET VIEWPOINTS</div>
              <div className="flex flex-wrap gap-1.5">
                {viewpoints.map((vp) => {
                  const active = vp.id === selectedViewpointId;
                  return (
                    <button
                      key={vp.id}
                      onClick={() => {
                        setSelectedViewpointId(vp.id);
                        setBeforeUrl(vp.dayUrl);
                        setRenderedUrl(
                          selectedLighting.toLowerCase().includes('dusk') || selectedLighting.toLowerCase().includes('night')
                            ? vp.duskUrl
                            : selectedLighting.toLowerCase().includes('overcast')
                              ? vp.overcastUrl
                              : vp.dayUrl,
                        );
                      }}
                      className={`rounded border px-2.5 py-1 text-[10.5px] font-medium transition ${
                        active
                          ? 'border-[#8C7758] bg-[#EDE6D8] text-[#1C1B18]'
                          : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
                      }`}
                    >
                      {vp.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* AI GENERATION ENGINE (NANO BANANA / NANO BANANA PRO / FLUX) */}
          <div className="border-t border-[#EDE8DC] pt-3">
            <div className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#5A554B]">
              AI GENERATION ENGINE
            </div>
            <select
              data-testid="web-ai-engine-select"
              value={aiEngine}
              onChange={(e) => setAiEngine(e.target.value as ShowcaseAiProvider)}
              className="w-full rounded border border-[#DED7C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] outline-none focus:border-[#8C7758]"
            >
              {outputMode === 'video' ? (
                <>
                  <option value="nano-banana-pro">Nano Banana 3 Pro Keyframes + Veo 3.1 Fast / Kling 2.1 Pro</option>
                  <option value="nano-banana">Nano Banana 2.5 Keyframes + Veo 3.1 Fast / Kling 2.1 Pro</option>
                  <option value="fal">Veo 3.1 Fast / Kling 2.1 Pro Direct (Start → End)</option>
                  <option value="auto">Auto Best Available (Photoreal Keyframes + Veo 3.1 Fast)</option>
                </>
              ) : (
                <>
                  <option value="nano-banana">Nano Banana (Gemini 2.5 Flash Image)</option>
                  <option value="nano-banana-pro">Nano Banana Pro (Gemini 3 Pro Image)</option>
                  <option value="fal">Fal.ai FLUX.1 Kontext Max (Photoreal)</option>
                  <option value="auto">Auto Best Available</option>
                </>
              )}
            </select>
          </div>

          {/* OUTPUT RESOLUTION & VIDEO SIZE SELECTOR */}
          <div className="border-t border-[#EDE8DC] pt-3">
            <div className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#5A554B]">
              {outputMode === 'video' ? 'VIDEO RESOLUTION & SIZE' : 'IMAGE OUTPUT RESOLUTION'}
            </div>
            <select
              data-testid="web-resolution-select"
              value={outputMode === 'video' ? videoResId : imageResId}
              onChange={(e) => (outputMode === 'video' ? setVideoResId(e.target.value) : setImageResId(e.target.value))}
              className="w-full rounded border border-[#DED7C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] outline-none focus:border-[#8C7758]"
            >
              {(outputMode === 'video' ? WEB_VIDEO_RESOLUTIONS : WEB_IMAGE_RESOLUTIONS).map((res) => (
                <option key={res.id} value={res.id}>
                  {res.label}
                </option>
              ))}
            </select>
          </div>

          {/* STYLE & LIGHTING CHOICES */}
          <div className="border-t border-[#EDE8DC] pt-3">
            <div className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#5A554B]">RENDER STYLE</div>
            <div className="grid grid-cols-2 gap-1.5">
              {STYLE_PRESETS.map((st) => (
                <button
                  key={st}
                  onClick={() => setSelectedStyle(st)}
                  className={`rounded border px-2 py-1.5 text-left text-[10px] font-medium transition ${
                    selectedStyle === st
                      ? 'border-[#8C7758] bg-[#EDE6D8] text-[#1C1B18]'
                      : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#EDE8DC] pt-3">
            <div className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#5A554B]">LIGHTING &amp; ATMOSPHERE</div>
            <div className="flex flex-wrap gap-1.5">
              {LIGHTING_PRESETS.map((preset) => (
                <button
                  key={preset}
                  onClick={() => setSelectedLighting(preset)}
                  className={`rounded border px-2.5 py-1 text-[10.5px] font-medium transition ${
                    selectedLighting === preset
                      ? 'border-[#8C7758] bg-[#EDE6D8] text-[#1C1B18]'
                      : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* MATERIAL SYNC */}
          <div className="border-t border-[#EDE8DC] pt-3">
            <div className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#5A554B]">
              MATERIALS (SYNCED WITH 3D MOODBOARD)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Limestone & Vertical Cedar',
                'Warm Travertine & Oak',
                'Architectural Concrete & Bronze',
                `${zoneMaterials['timber-soffit'].name} & ${zoneMaterials['stone-piers'].name}`,
              ].map((mat) => (
                <button
                  key={mat}
                  onClick={() => setMaterialStyle(mat)}
                  className={`rounded border px-2 py-1 text-[10px] font-medium transition ${
                    materialStyle === mat
                      ? 'border-[#8C7758] bg-[#EDE6D8] text-[#1C1B18]'
                      : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
                  }`}
                >
                  {mat}
                </button>
              ))}
            </div>
          </div>

          {/* CLIENT CUSTOM PROMPT + 1-CLICK MOOD CHIPS + RENDER ACTION */}
          <div className="space-y-2 rounded-lg border border-[#DED7C8] bg-white p-2.5">
            <div className="relative">
              <textarea
                rows={2}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Optional lighting/mood note (e.g. 'warm golden hour sunlight, glowing interior chandeliers, crisp shadows')..."
                className="w-full resize-none bg-transparent px-1 pr-10 text-xs outline-none placeholder:text-[#9B9488]"
              />
              {customPrompt.trim() && (
                <button
                  type="button"
                  onClick={() => setCustomPrompt('')}
                  className="absolute right-0.5 top-0.5 rounded border border-[#DED7C8] bg-[#FAF8F3] px-1.5 py-0.5 text-[9px] font-semibold text-[#6E5C42] hover:bg-[#EDE6D8]"
                  title="Clear prompt"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {WEB_PROMPT_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setCustomPrompt((prev) => (prev ? `${prev}, ${chip}` : chip))}
                  className="rounded-full border border-[#DED7C8] bg-[#FAF8F3] px-2 py-0.5 text-[9.5px] font-medium text-[#6E5C42] hover:border-[#8C7758]"
                >
                  + {chip}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-testid="web-ai-render-btn"
              onClick={() => (outputMode === 'still' ? void handleRenderStill() : void handleRenderVideo())}
              disabled={isRendering}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-[#8C7758] px-3 py-2.5 text-[11px] font-semibold tracking-wider text-white transition hover:bg-[#6E5C42] disabled:opacity-60"
            >
              {outputMode === 'still' ? <Sparkles className="h-3.5 w-3.5" /> : <Film className="h-3.5 w-3.5" />}
              <span>
                {isRendering
                  ? outputMode === 'still'
                    ? 'RENDERING OVER 3D SCENE...'
                    : 'GENERATING AI VIDEO...'
                  : outputMode === 'still'
                    ? 'RENDER PHOTOREAL STILL'
                    : 'GENERATE AI VIDEO'}
              </span>
            </button>
          </div>
        </div>

        <div className="mt-4 border-t border-[#EDE8DC] pt-3 text-[11px] text-[#6F6A5F]">{statusNote}</div>
      </ResizablePanel>

      {/* Right Viewport: Exact 3D Snapshot vs Photoreal AI Render Compare Slider (or AI Video Player) */}
      <div className="relative min-h-[380px] flex-1 overflow-hidden bg-[#191D26]">
        {isRendering && (
          <div
            data-testid="web-ai-generating-overlay"
            className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#0d1118]/78 px-6 text-center backdrop-blur-md"
          >
            <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-[#C7AD84]/60 bg-[#141923]/95 px-8 py-6 shadow-2xl">
              <div className="relative flex h-14 w-14 items-center justify-center">
                <div className="absolute inset-0 animate-spin rounded-full border-4 border-[#C7AD84]/25 border-t-[#E5C585]" />
                <Sparkles className="h-6 w-6 animate-pulse text-[#E5C585]" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-bold tracking-[0.22em] text-[#E5C585]">
                  {outputMode === 'video' ? 'AI GENERATING CINEMA VIDEO…' : 'AI GENERATING PHOTOREAL IMAGE…'}
                </div>
                <div className="text-xs text-white/80">{statusNote}</div>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-[#8C7758] via-[#E5C585] to-[#8C7758]" />
              </div>
              <div className="font-mono-tech text-[10px] tracking-wider text-white/55">
                ENGINE: {aiEngine.toUpperCase()} • {outputMode === 'video' ? activeVideoRes.id : activeImageRes.id} • 1:1 3D LOCK ACTIVE
              </div>
            </div>
          </div>
        )}
        {outputMode === 'video' ? (
          <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#12161F]">
            {videoUrl ? (
              <div className="relative flex h-full w-full items-center justify-center overflow-auto bg-[#0c1018] p-4">
                <video
                  src={videoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  style={{ width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '100%', display: 'block', borderRadius: 6 }}
                />
                <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPopupFitMode('actual');
                      setPopupVideo({
                        videoUrl,
                        width: activeVideoRes.width,
                        height: activeVideoRes.height,
                        durationSec: capturedShot?.videoDurationSec ?? 5,
                        providerLabel: aiEngine.toUpperCase(),
                        lightingLabel: selectedLighting,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-black/75 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-white backdrop-blur-md hover:border-[#C7AD84] hover:bg-[#8C7758]"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>POPUP VIDEO</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadVideo(videoUrl)}
                    className="inline-flex items-center gap-1.5 rounded bg-[#8C7758] px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-white shadow-md hover:bg-[#756247]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>SAVE VIDEO (.MP4)</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative flex h-full w-full items-center justify-center overflow-auto bg-[#0e121a] p-4">
                {(() => {
                  const seq = capturedShot?.videoPreviewFrames;
                  const hasReal3DSeq = Boolean(seq && seq.length > 1);
                  const durSec = capturedShot?.videoDurationSec ?? 5;
                  return (
                    <>
                      {hasReal3DSeq ? (
                        <canvas
                          ref={previewCanvasRef}
                          style={{ width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '100%', display: 'block', borderRadius: 6 }}
                        />
                      ) : (
                        <img
                          src={renderedUrl}
                          alt="Exact 3D Camera Animation Frame"
                          style={{ width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '100%', display: 'block', borderRadius: 6 }}
                        />
                      )}
                      <div className="pointer-events-none absolute top-4 left-4 z-20 rounded-full border border-white/25 bg-black/75 px-3 py-1 font-mono-tech text-[10px] font-semibold tracking-[0.14em] text-[#F5EAD6] backdrop-blur-xs">
                        {hasReal3DSeq
                          ? `EXACT 3D CAMERA PREVIEW • ${seq!.length} FRAMES • ${durSec}s`
                          : 'START FRAME PREVIEW • SET START & END IN 3D CAMERA MODE FOR FULL MOVE'}
                      </div>
                      {hasReal3DSeq && (
                        <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPopupFitMode('fit');
                              setPopupVideo({
                                previewFrames: seq,
                                width: activeVideoRes.width,
                                height: activeVideoRes.height,
                                durationSec: durSec,
                                providerLabel: '3D CAMERA PREVIEW',
                                lightingLabel: selectedLighting,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-black/75 px-3 py-1.5 text-[10px] font-semibold tracking-wider text-white backdrop-blur-md hover:border-[#C7AD84] hover:bg-[#8C7758]"
                          >
                            <Maximize2 className="h-3 w-3" />
                            <span>POPUP CLIP</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSave3DPreviewClip()}
                            className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-black/75 px-3 py-1.5 text-[10px] font-semibold tracking-wider text-[#F5EAD6] backdrop-blur-md hover:border-[#C7AD84] hover:bg-[#8C7758]"
                          >
                            <Download className="h-3 w-3" />
                            <span>SAVE 3D CLIP</span>
                          </button>
                        </div>
                      )}
                      <div className="absolute bottom-5 left-1/2 z-20 flex w-[min(92%,560px)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/25 bg-black/80 px-4 py-2.5 text-xs text-white shadow-2xl backdrop-blur-md">
                        <button
                          type="button"
                          onClick={() => setVideoPlaying((v) => !v)}
                          className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full bg-[#8C7758] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#a68d68]"
                        >
                          {videoPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                          <span>{videoPlaying ? 'Pause' : 'Play'}</span>
                        </button>
                        <div className="relative flex flex-1 items-center">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#C7AD84] to-[#38BDF8]"
                              style={{ width: `${Math.round(videoBlend * 100)}%` }}
                            />
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1000}
                            value={Math.round(videoBlend * 1000)}
                            onChange={(e) => {
                              const next = Number(e.target.value) / 1000;
                              setVideoPlaying(false);
                              previewProgressRef.current = next;
                              setVideoBlend(next);
                            }}
                            aria-label="Scrub 3D video preview timeline"
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                          />
                        </div>
                        <span className="flex-shrink-0 font-mono-tech text-[10.5px] text-white/85">
                          {(durSec * videoBlend).toFixed(1)}s / {durSec.toFixed(1)}s
                        </span>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* RIGHT SIDE (AFTER): Photorealistic AI Render */}
            <img
              src={renderedUrl}
              alt="Photorealistic AI Render"
              className="h-full w-full object-cover transition-transform duration-300"
              style={{ transform: `scale(${zoom})` }}
            />

            {/* LEFT SIDE (BEFORE): Exact 3D Viewport Snapshot (pixel-aligned even when sidebar is resized!) */}
            <div
              className="pointer-events-none absolute inset-0 overflow-hidden bg-[#191D26]"
              style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
            >
              <img
                src={use3dCapture && capturedShot ? capturedShot.beautyDataUrl : beforeUrl}
                alt="3D Viewport Snapshot"
                className="h-full w-full object-cover transition-transform duration-300"
                style={{
                  transform: `scale(${zoom})`,
                  ...(use3dCapture ? {} : { filter: 'grayscale(85%) contrast(150%) brightness(115%)' }),
                }}
              />
            </div>

            {/* Draggable Split Bar & Circle Handle */}
            <div
              className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.55)]"
              style={{ left: `${sliderPct}%` }}
            >
              <div className="absolute top-1/2 -left-4 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#DED7C8] bg-white text-xs font-bold text-[#1C1B18] shadow-md">
                &lt;&gt;
              </div>
            </div>

            <input
              type="range"
              min={5}
              max={95}
              value={sliderPct}
              onChange={(e) => setSliderPct(Number(e.target.value))}
              aria-label="Compare 3D Viewport Snapshot and Photoreal AI Render"
              className="absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0"
            />

            {/* Clear Top Labels: BEFORE (3D Viewport Snapshot) vs AFTER (Photoreal AI Render) */}
            <div className="pointer-events-none absolute top-4 left-4 z-10 rounded-full border border-white/25 bg-black/70 px-3 py-1 text-[10px] font-semibold tracking-[0.14em] text-white backdrop-blur-xs">
              {use3dCapture && capturedShot
                ? `BEFORE · 3D VIEWPORT SNAPSHOT (${capturedShot.focalLengthMm}mm)`
                : 'BEFORE · BASE 3D ARCHITECTURE'}
            </div>
            <div className="pointer-events-none absolute top-4 right-4 z-10 rounded-full border border-[#C7AD84]/60 bg-black/70 px-3 py-1 text-[10px] font-semibold tracking-[0.14em] text-[#F5EAD6] backdrop-blur-xs">
              AFTER · PHOTOREAL AI RENDER ({selectedLighting.toUpperCase()})
            </div>

            {/* Bottom Controls + Saved 3D Camera Roll Filmstrip */}
            <div className="absolute bottom-4 left-4 z-30 flex flex-col items-start gap-2">
              {savedShots.length > 0 && (
                <div className="flex items-center gap-1.5 rounded-xl border border-white/25 bg-black/75 p-1.5 backdrop-blur-md">
                  <span className="px-1 text-[9px] font-bold tracking-wider text-[#F5EAD6]">3D ROLL</span>
                  {savedShots.map((shot) => (
                    <button
                      key={shot.id}
                      type="button"
                      onClick={() => onSelectSavedShot?.(shot)}
                      className={`relative overflow-hidden rounded border transition ${
                        capturedShot?.id === shot.id ? 'border-[#C7AD84] ring-1 ring-[#C7AD84]' : 'border-white/25 hover:border-white'
                      }`}
                    >
                      <img src={shot.beautyDataUrl} alt={shot.label} className="h-9 w-14 object-cover" />
                      <span className="absolute inset-x-0 bottom-0 bg-black/70 text-[8px] font-mono-tech text-white">
                        {shot.focalLengthMm}mm
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2 rounded-full border border-[#DED7C8] bg-white/95 px-3 py-1.5 text-[10px] font-medium text-[#1C1B18] shadow-md">
                <Columns2 className="h-3.5 w-3.5 text-[#8C7758]" />
                <span>DRAG SLIDER TO COMPARE 3D SNAPSHOT ↔ PHOTOREAL AI RENDER ({activeImageRes.id})</span>
              </div>
            </div>

            <div className="absolute right-4 bottom-4 z-30 flex items-center gap-2">
              <div className="flex items-center gap-1 rounded border border-[#DED7C8] bg-white/95 p-1 text-[#1C1B18] shadow-sm">
                <button onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))} className="rounded p-1 hover:bg-[#EDE8DC]">
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => setZoom((z) => Math.max(1, Number((z - 0.1).toFixed(2))))} className="rounded p-1 hover:bg-[#EDE8DC]">
                  <Minus className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPopupFitMode('actual');
                  setPopupShowBefore(false);
                  setPopupRender({
                    imageUrl: renderedUrl,
                    beforeUrl: use3dCapture && capturedShot ? capturedShot.beautyDataUrl : beforeUrl,
                    width: activeImageRes.width,
                    height: activeImageRes.height,
                    providerLabel: aiEngine.toUpperCase(),
                    lightingLabel: selectedLighting,
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[#DED7C8] bg-white/95 px-3 py-2 text-[10.5px] font-semibold tracking-wider text-[#1C1B18] shadow-md hover:border-[#8C7758] hover:text-[#8C7758]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>POPUP ({activeImageRes.id})</span>
              </button>
              <button
                onClick={handleDownloadRender}
                className="inline-flex items-center gap-1.5 rounded bg-[#1C1B18] px-3.5 py-2 text-[10.5px] font-semibold tracking-wider text-white shadow-md hover:bg-[#8C7758]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>DOWNLOAD ({activeImageRes.id})</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Auto-Opening Full-Size AI Video Lightbox Window (with Save / Download & Exact Size Toggle!) */}
      {popupVideo &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex flex-col bg-black/90 backdrop-blur-md"
            onClick={() => setPopupVideo(null)}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#121210]/95 px-5 py-3 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5">
                <Film className="h-4 w-4 text-[#C7AD84]" />
                <span className="text-xs font-semibold tracking-[0.14em] uppercase">
                  AI Video Output · {popupVideo.width} × {popupVideo.height} · {popupVideo.durationSec}s
                </span>
                <span className="rounded-full border border-[#C7AD84]/50 bg-[#C7AD84]/15 px-2.5 py-0.5 font-mono-tech text-[10px] text-[#F5EAD6]">
                  {popupVideo.providerLabel}
                </span>
                <span className="hidden text-[11px] text-white/60 sm:inline">{popupVideo.lightingLabel}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPopupFitMode((m) => (m === 'actual' ? 'fit' : 'actual'))}
                  className="rounded border border-white/25 bg-white/10 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-white hover:bg-white/20"
                >
                  {popupFitMode === 'actual' ? '1:1 ORIGINAL SIZE (NO UPSCALE)' : 'CONTAIN IN SCREEN (NO UPSCALE)'}
                </button>
                {popupVideo.videoUrl ? (
                  <>
                    <a
                      href={popupVideo.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded border border-white/25 bg-white/10 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-white hover:bg-white/20"
                    >
                      OPEN IN TAB
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDownloadVideo(popupVideo.videoUrl)}
                      className="inline-flex items-center gap-1.5 rounded bg-[#8C7758] px-3.5 py-1.5 text-[10.5px] font-semibold tracking-wider text-white hover:bg-[#756247]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>SAVE VIDEO (.MP4)</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setVideoPlaying((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-white hover:bg-white/20"
                    >
                      {videoPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{videoPlaying ? 'PAUSE' : 'PLAY'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSave3DPreviewClip()}
                      className="inline-flex items-center gap-1.5 rounded bg-[#8C7758] px-3.5 py-1.5 text-[10.5px] font-semibold tracking-wider text-white hover:bg-[#756247]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>SAVE 3D CLIP (.WEBM)</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setPopupVideo(null)}
                  className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/15 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-white hover:bg-red-500/80"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>CLOSE</span>
                </button>
              </div>
            </div>
            <div className="flex flex-1 overflow-auto p-6" onClick={() => setPopupVideo(null)}>
              <div className="relative m-auto shadow-[0_24px_80px_rgba(0,0,0,0.8)]" onClick={(e) => e.stopPropagation()}>
                {popupVideo.videoUrl ? (
                  <video
                    src={popupVideo.videoUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    style={
                      popupFitMode === 'actual'
                        ? {
                            width: 'auto',
                            height: 'auto',
                            maxWidth: 'none',
                            maxHeight: 'none',
                            display: 'block',
                            borderRadius: '8px',
                            border: '1px solid rgba(255,255,255,0.2)',
                            background: '#000',
                          }
                        : {
                            width: 'auto',
                            height: 'auto',
                            maxWidth: '92vw',
                            maxHeight: '82vh',
                            display: 'block',
                            borderRadius: '8px',
                            border: '1px solid rgba(255,255,255,0.2)',
                            background: '#000',
                          }
                    }
                  />
                ) : (
                  <canvas
                    ref={popupPreviewCanvasRef}
                    style={
                      popupFitMode === 'actual'
                        ? {
                            width: 'auto',
                            height: 'auto',
                            maxWidth: 'none',
                            maxHeight: 'none',
                            display: 'block',
                            borderRadius: '8px',
                            border: '1px solid rgba(255,255,255,0.2)',
                            background: '#000',
                          }
                        : {
                            width: 'auto',
                            height: 'auto',
                            maxWidth: '92vw',
                            maxHeight: '82vh',
                            display: 'block',
                            borderRadius: '8px',
                            border: '1px solid rgba(255,255,255,0.2)',
                            background: '#000',
                          }
                    }
                  />
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Auto-Opening Full-Size AI Render Lightbox Window (displays at exact chosen render dimensions!) */}
      {popupRender &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex flex-col bg-black/88 backdrop-blur-md"
            onClick={() => setPopupRender(null)}
          >
            {/* Top Bar */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#121210]/95 px-5 py-3 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-[#C7AD84]" />
                <span className="text-xs font-semibold tracking-[0.14em] uppercase">
                  AI Render Output · {popupRender.width} × {popupRender.height}
                </span>
                <span className="rounded-full border border-[#C7AD84]/50 bg-[#C7AD84]/15 px-2.5 py-0.5 font-mono-tech text-[10px] text-[#F5EAD6]">
                  {popupRender.providerLabel}
                </span>
                <span className="hidden text-[11px] text-white/60 sm:inline">
                  {popupRender.lightingLabel}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPopupFitMode((m) => (m === 'actual' ? 'fit' : 'actual'))}
                  className="rounded border border-white/25 bg-white/10 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-white hover:bg-white/20"
                >
                  {popupFitMode === 'actual'
                    ? `1:1 EXACT SIZE (${popupRender.width}×${popupRender.height})`
                    : 'FIT TO SCREEN'}
                </button>
                <button
                  type="button"
                  onClick={() => setPopupShowBefore((v) => !v)}
                  className={`rounded border px-3 py-1.5 text-[10.5px] font-semibold tracking-wider transition ${
                    popupShowBefore
                      ? 'border-[#C7AD84] bg-[#8C7758] text-white'
                      : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {popupShowBefore ? 'SHOWING 3D SNAPSHOT' : 'COMPARE 3D'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRender}
                  className="inline-flex items-center gap-1.5 rounded bg-[#8C7758] px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-white hover:bg-[#756247]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>DOWNLOAD</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPopupRender(null)}
                  className="inline-flex items-center gap-1 rounded border border-white/30 bg-white/15 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-white hover:bg-red-500/80"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>CLOSE</span>
                </button>
              </div>
            </div>

            {/* Image Canvas (exact chosen pixel size with smooth scrolling, or Fit to Screen) */}
            <div
              className="flex flex-1 overflow-auto p-6"
              onClick={() => setPopupRender(null)}
            >
              <div
                className="relative m-auto shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
                onClick={(e) => e.stopPropagation()}
              >
                <img
                  src={popupShowBefore ? popupRender.beforeUrl : popupRender.imageUrl}
                  alt="Generated Photorealistic AI Render"
                  style={
                    popupFitMode === 'actual'
                      ? {
                          width: `${popupRender.width}px`,
                          height: `${popupRender.height}px`,
                          maxWidth: 'none',
                          maxHeight: 'none',
                          objectFit: 'cover',
                        }
                      : {
                          maxWidth: '92vw',
                          maxHeight: '82vh',
                          width: 'auto',
                          height: 'auto',
                          objectFit: 'contain',
                        }
                  }
                  className="block rounded-lg border border-white/20 bg-[#15181F]"
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
};
