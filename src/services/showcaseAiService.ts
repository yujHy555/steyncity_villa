import type { ArchPlanShowcaseManifest } from '../types/showcase';

export type ShowcaseAiProvider = 'auto' | 'nano-banana' | 'nano-banana-pro' | 'gemini' | 'fal' | 'demo';

export interface ShowcaseRenderRequest {
  viewpointId: string;
  lighting: string;
  materialSummary: string;
  customPrompt: string;
  stylePreset?: string;
  targetWidth?: number;
  targetHeight?: number;
  provider: ShowcaseAiProvider;
  geminiKey?: string;
  falKey?: string;
  referenceImageUrl?: string;
  normalImageUrl?: string;
  cameraMeta?: {
    focalLengthMm: number;
    aspectRatio: string;
    cameraHeightM: number;
  };
}

export interface ShowcaseRenderResult {
  imageUrl: string;
  providerUsed: 'nano-banana' | 'nano-banana-pro' | 'gemini' | 'fal' | 'demo';
  prompt: string;
  note?: string;
}

export interface ShowcaseVideoRequest {
  prompt: string;
  lighting: 'daylight' | 'overcast' | 'dusk';
  startImageUrl: string;
  provider: ShowcaseAiProvider;
  geminiKey?: string;
  falKey?: string;
  aspectRatio?: '16:9' | '1:1' | '9:16';
  targetWidth?: number;
  targetHeight?: number;
}

export interface ShowcaseVideoResult {
  videoUrl: string;
  providerUsed: 'fal' | 'demo';
  note?: string;
}

async function imageUrlToBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  const res = await fetch(url);
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Failed to encode reference image'));
    r.readAsDataURL(blob);
  });
  const m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  return { mimeType: m?.[1] ?? 'image/jpeg', base64: m?.[2] ?? '' };
}

async function toFullColorSnapBase64(url: string, maxSide = 1280): Promise<{ base64: string; mimeType: string }> {
  if (typeof document === 'undefined') return imageUrlToBase64(url);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width || 1280, img.height || 720));
    const w = Math.max(256, Math.round((img.width || 1280) * scale));
    const h = Math.max(256, Math.round((img.height || 720) * scale));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    // Compact high-quality JPEG (~200KB vs 4MB PNG) so Vercel serverless body limit (4.5MB) is never hit and uploads are 10x faster!
    const dataUrl = cv.toDataURL('image/jpeg', 0.9);
    return { mimeType: 'image/jpeg', base64: dataUrl.split(',')[1] ?? '' };
  } catch {
    return imageUrlToBase64(url);
  }
}

export function buildShowcaseRenderPrompt(
  manifest: ArchPlanShowcaseManifest,
  req: ShowcaseRenderRequest,
): string {
  const vp = manifest.renderStudio.viewpoints.find((v) => v.id === req.viewpointId) ?? manifest.renderStudio.viewpoints[0];
  const camDesc = req.cameraMeta
    ? `EXACT 1:1 pixel-aligned camera match (${req.cameraMeta.focalLengthMm}mm lens, ${req.cameraMeta.aspectRatio} frame, ${req.cameraMeta.cameraHeightM.toFixed(1)}m height)`
    : vp.promptHint;
  const hasNormal = Boolean(req.normalImageUrl);
  return [
    `STRICT 1:1 PIXEL-LOCKED PHOTOGRAPHIC RE-RENDER OF ${manifest.property.title}.`,
    hasNormal
      ? 'INPUT IMAGES: Image 1 is the EXACT 3D viewport camera snapshot to re-photograph in place. Image 2 is its EXACT 3D surface normal geometry map locking every edge, wall, window, shrub, and crop 1:1.'
      : 'INPUT IMAGE: The attached image is the EXACT 3D viewport camera snapshot to re-photograph in place.',
    'ABSOLUTE FRAMING & SEMANTIC PIXEL LOCK (EDIT-IN-PLACE PHOTOGRAPHIC RELIGHTING ONLY): Treat Image 1 as an immutable real-world camera plate whose layout, camera position, zoom, crop, focal length, and objects CANNOT change. Every surface and region MUST keep its exact original semantic class at its exact pixel location: asphalt road with lane markings stays asphalt road, concrete curb stays curb, front grass lawn stays grass lawn, concrete driveway stays concrete driveway, wooden garage doors stay garage doors, exterior walls stay walls, stone cladding stays stone cladding, glass windows stay glass windows, timber soffits stay timber soffits, trees stay trees, and shrubs stay shrubs. Keep all foreground ground surfaces exactly as shown in Image 1 — do not replace roads, driveways, or lawns with any other structures or objects, and do not add any new foreground objects or furniture not already visible at that exact pixel location in Image 1. Remove any faint white 1m ground grid lines.',
    'CONDITIONAL BACKGROUND RULE: ONLY where empty distant horizon or bare sky/hillside is actually visible in Image 1, seamlessly populate that far background beyond the property boundary with lush distant estate tree lines, wooded rolling hills, and authentic photographic clouds with soft atmospheric haze. If Image 1 is a tight close-up without distant horizon, keep that exact tight close-up framing.',
    'CANDID REAL-WORLD PHOTOGRAPHY ONLY (ZERO CGI / ZERO 3D RENDER LOOK): Completely replace all WebGL/3D shading on the visible surfaces so the output is 100% indistinguishable from an unedited Architectural Digest photograph shot on a Hasselblad X2D 100C / Leica SL3 — rich natural global illumination, soft real contact ambient occlusion, subtle natural weathering and micro-imperfections on concrete/plaster and asphalt, tactile hand-laid dry-stacked limestone & sandstone with deep mortar crevices where stone appears, warm oiled cedar grain where timber appears, crisp physical Fresnel glass reflections where glass appears, organic tufted grass blades and translucent sunlit botanical leaves where foliage appears, natural exposure roll-off, subtle optical lens depth, and fine organic camera sensor grain.',
    `Camera: ${camDesc}.`,
    req.stylePreset ? `Photographic Style: ${req.stylePreset}.` : '',
    `Natural Lighting & Atmosphere: ${req.lighting}.`,
    `Surface Finishes: ${req.materialSummary}.`,
    req.customPrompt.trim() ? `Lighting/Mood Direction (apply ONLY to visible elements in Image 1 without changing the camera angle): ${req.customPrompt.trim()}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export async function generateShowcaseRender(
  manifest: ArchPlanShowcaseManifest,
  req: ShowcaseRenderRequest,
): Promise<ShowcaseRenderResult> {
  const vp = manifest.renderStudio.viewpoints.find((v) => v.id === req.viewpointId) ?? manifest.renderStudio.viewpoints[0];
  const prompt = buildShowcaseRenderPrompt(manifest, req);

  const wantsNano =
    req.provider === 'nano-banana' ||
    req.provider === 'nano-banana-pro' ||
    req.provider === 'gemini' ||
    req.provider === 'auto';
  const hasClientGemini = Boolean(req.geminiKey?.trim());
  const hasClientFal = Boolean(req.falKey?.trim());
  const needsServerProxy =
    req.provider !== 'demo' &&
    ((wantsNano && !hasClientGemini && (req.provider !== 'auto' || !hasClientFal)) ||
      (req.provider === 'fal' && !hasClientFal));

  let proxyFailureNote: string | null = null;
  let geminiFailureNote: string | null = null;

  // 1. Try Serverless Vercel Proxy (`/api/ai`) whenever no browser-stored key is present for the selected engine!
  if (needsServerProxy) {
    try {
      const imgData = await toFullColorSnapBase64(req.referenceImageUrl ?? vp.dayUrl, 1280);
      const normalData = req.normalImageUrl ? await toFullColorSnapBase64(req.normalImageUrl, 1024) : null;
      const apiRes = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'render-image',
          provider: req.provider,
          prompt,
          referenceBase64: imgData.base64,
          mimeType: imgData.mimeType,
          ...(normalData ? { normalBase64: normalData.base64, normalMimeType: normalData.mimeType } : {}),
        }),
      });
      const contentType = apiRes.headers.get('content-type') ?? '';
      if (apiRes.ok && contentType.includes('application/json')) {
        const json = (await apiRes.json()) as {
          imageUrl?: string;
          providerUsed?: 'nano-banana' | 'nano-banana-pro' | 'gemini' | 'fal';
          reason?: string;
        };
        if (json.imageUrl) {
          return { imageUrl: json.imageUrl, providerUsed: json.providerUsed ?? 'nano-banana', prompt };
        }
        if (json.reason) proxyFailureNote = json.reason;
      } else if (apiRes.status >= 400 && apiRes.status !== 404 && apiRes.status !== 405) {
        const errTxt = (await apiRes.text().catch(() => '')).slice(0, 140);
        proxyFailureNote = `Vercel /api/ai returned HTTP ${apiRes.status}${errTxt ? ` (${errTxt})` : ''}`;
      }
    } catch {
      // Static vite preview without /api falls through gracefully to direct key / Studio Demo Preview
    }
  }

  // 2. Direct Nano Banana / Nano Banana Pro (Google Gemini Native Image Generation)
  if (wantsNano && hasClientGemini) {
    const imgData = await toFullColorSnapBase64(req.referenceImageUrl ?? vp.dayUrl, 1280);
    const normalData = req.normalImageUrl ? await toFullColorSnapBase64(req.normalImageUrl, 1024) : null;
    const modelOrder =
      req.provider === 'nano-banana-pro'
        ? ['gemini-3-pro-image-preview', 'gemini-2.5-flash-image']
        : ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview'];
    const requestParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { inlineData: { mimeType: imgData.mimeType, data: imgData.base64 } },
      ...(normalData ? [{ inlineData: { mimeType: normalData.mimeType, data: normalData.base64 } }] : []),
      { text: prompt },
    ];
    for (const model of modelOrder) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': req.geminiKey!.trim(),
            },
            body: JSON.stringify({
              contents: [{ parts: requestParts }],
              generationConfig: { responseModalities: ['IMAGE', 'TEXT'], temperature: 0.32 },
            }),
          },
        );
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: { content?: { parts?: { inlineData?: { data: string; mimeType: string }; inline_data?: { data: string; mime_type: string } }[] } }[];
          };
          for (const part of json.candidates?.[0]?.content?.parts ?? []) {
            const inline = part.inlineData ?? part.inline_data;
            if (inline?.data) {
              const mime = ('mimeType' in inline ? inline.mimeType : inline.mime_type) ?? 'image/png';
              return {
                imageUrl: `data:${mime};base64,${inline.data}`,
                providerUsed: model.includes('3-pro') ? 'nano-banana-pro' : 'nano-banana',
                prompt,
              };
            }
          }
          geminiFailureNote = `Gemini (${model}) responded without an image part.`;
        } else {
          const errTxt = (await res.text().catch(() => '')).slice(0, 140);
          geminiFailureNote = `Gemini (${model}) returned HTTP ${res.status}${errTxt ? ` (${errTxt})` : ''}.`;
        }
      } catch (e) {
        geminiFailureNote = `Gemini network error: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
  }

  // 3. Fal.ai Flux Photoreal ControlNet / High-Resynthesis Render
  let falFailureNote: string | null = null;
  if ((req.provider === 'fal' || req.provider === 'auto') && req.falKey?.trim()) {
    const imgData = await toFullColorSnapBase64(req.referenceImageUrl ?? vp.dayUrl);
    const normalData = req.normalImageUrl ? await toFullColorSnapBase64(req.normalImageUrl) : null;
    const falHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Key ${req.falKey.trim()}`,
    };
    const negativePrompt =
      '3D render, CGI, SketchUp, Blender, Three.js, Unreal Engine, architectural scale model, plastic, low-poly trees, flat walls, fake grass, grid lines, cartoon, illustration';

    // 3a. Try Flux-General + Normal ControlNet (high strength 0.85 for genuine photography)
    if (normalData) {
      try {
        const cnRes = await fetch('/api/fal-sync/fal-ai/flux-general', {
          method: 'POST',
          headers: falHeaders,
          body: JSON.stringify({
            prompt,
            negative_prompt: negativePrompt,
            image_url: `data:${imgData.mimeType};base64,${imgData.base64}`,
            strength: 0.85,
            guidance_scale: 4.0,
            num_inference_steps: 30,
            controlnets: [
              {
                path: 'Shakker-Labs/FLUX.1-dev-ControlNet-Union-Pro',
                control_image_url: `data:${normalData.mimeType};base64,${normalData.base64}`,
                conditioning_scale: 0.62,
              },
            ],
          }),
        });
        if (cnRes.ok) {
          const data = (await cnRes.json()) as { images?: { url: string }[] };
          if (data.images?.[0]?.url) {
            return { imageUrl: data.images[0].url, providerUsed: 'fal', prompt };
          }
        } else {
          const errTxt = (await cnRes.text().catch(() => '')).slice(0, 140);
          falFailureNote = `Fal.ai returned HTTP ${cnRes.status}${cnRes.status === 401 ? ' (invalid Fal API key — Fal keys use key_id:key_secret format)' : errTxt ? ` (${errTxt})` : ''}.`;
        }
      } catch (e) {
        falFailureNote = `Fal.ai network error: ${e instanceof Error ? e.message : String(e)}`;
      }
    }

    // 3b. Fallback to Flux Dev high-resynthesis image-to-image (only if not an auth failure)
    if (!falFailureNote || !falFailureNote.includes('HTTP 401')) {
      try {
        const res = await fetch('/api/fal-sync/fal-ai/flux/dev/image-to-image', {
          method: 'POST',
          headers: falHeaders,
          body: JSON.stringify({
            image_url: `data:${imgData.mimeType};base64,${imgData.base64}`,
            prompt,
            strength: 0.8,
            guidance_scale: 4.0,
            num_inference_steps: 30,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { images?: { url: string }[] };
          if (data.images?.[0]?.url) {
            return { imageUrl: data.images[0].url, providerUsed: 'fal', prompt };
          }
        } else {
          const errTxt = (await res.text().catch(() => '')).slice(0, 140);
          falFailureNote = `Fal.ai returned HTTP ${res.status}${res.status === 401 ? ' (invalid Fal API key — Fal keys use key_id:key_secret format)' : errTxt ? ` (${errTxt})` : ''}.`;
        }
      } catch (e) {
        falFailureNote = `Fal.ai network error: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
  } else if (req.provider === 'fal') {
    falFailureNote = 'No Fal.ai API key configured in Key Settings (key_id:key_secret).';
  }

  // 4. Studio Interactive Relighting Compositor (renders directly over the client's exact 3D camera snapshot when supplied!)
  const fallbackUrl =
    req.referenceImageUrl ??
    (req.lighting.toLowerCase().includes('dusk') ||
    req.lighting.toLowerCase().includes('night') ||
    req.lighting.toLowerCase().includes('sunset')
      ? vp.duskUrl
      : req.lighting.toLowerCase().includes('overcast')
        ? vp.overcastUrl
        : vp.dayUrl);

  try {
    const composited = await composeRelitRender(fallbackUrl, req);
    const activeErr = falFailureNote ?? geminiFailureNote ?? proxyFailureNote;
    return {
      imageUrl: composited,
      providerUsed: 'demo',
      prompt,
      note: activeErr
        ? `⚠ ${activeErr} · Showing local 3D filter preview — add your Gemini/Fal API key via the Key icon or set GEMINI_API_KEY in Vercel Environment Variables.`
        : req.referenceImageUrl
          ? `Geometry-Locked 3D Render Preview (${req.lighting}${req.stylePreset ? ` • ${req.stylePreset}` : ''}) over your exact 3D camera shot • Add Gemini/Fal key via the Key icon (or GEMINI_API_KEY on Vercel) for live cloud diffusion.`
          : `Studio Photoreal Composite rendered (${req.lighting}) • Connect Gemini/Fal key in Key icon (or GEMINI_API_KEY on Vercel) for bespoke cloud diffusion.`,
    };
  } catch {
    return {
      imageUrl: fallbackUrl,
      providerUsed: 'demo',
      prompt,
      note: 'Instant Studio Preview active (connect Gemini or Fal.ai API key for bespoke live AI regeneration).',
    };
  }
}

async function composeRelitRender(imageUrl: string, req: ShowcaseRenderRequest): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return imageUrl;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image load failed'));
    el.src = imageUrl;
  });
  const w = req.targetWidth ?? (img.naturalWidth || 1600);
  const h = req.targetHeight ?? (img.naturalHeight || 900);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const lower = req.lighting.toLowerCase();
  if (lower.includes('night')) {
    ctx.filter = 'brightness(0.76) contrast(1.18) saturate(1.12) hue-rotate(-6deg)';
  } else if (lower.includes('sunset')) {
    ctx.filter = 'brightness(0.98) contrast(1.12) saturate(1.32) sepia(0.16)';
  } else if (lower.includes('dusk')) {
    ctx.filter = 'brightness(0.92) contrast(1.14) saturate(1.22)';
  } else if (lower.includes('overcast')) {
    ctx.filter = 'brightness(1.0) contrast(0.98) saturate(0.84)';
  } else {
    ctx.filter = 'brightness(1.06) contrast(1.06) saturate(1.08)';
  }
  // Center-crop / cover fit so different chosen aspect ratios (16:9, 1:1, 9:16) never stretch or distort the villa!
  const srcRatio = (img.naturalWidth || w) / Math.max(1, img.naturalHeight || h);
  const dstRatio = w / Math.max(1, h);
  let sx = 0, sy = 0, sw = img.naturalWidth || w, sh = img.naturalHeight || h;
  if (srcRatio > dstRatio) {
    sw = sh * dstRatio;
    sx = ((img.naturalWidth || w) - sw) / 2;
  } else if (srcRatio < dstRatio) {
    sh = sw / dstRatio;
    sy = ((img.naturalHeight || h) - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  ctx.filter = 'none';

  // Subtle architectural grading vignette + subtle light atmosphere tint
  if (lower.includes('sunset') || lower.includes('dusk')) {
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    g.addColorStop(0, lower.includes('sunset') ? 'rgba(255, 138, 61, 0.22)' : 'rgba(56, 78, 135, 0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  return canvas.toDataURL('image/jpeg', 0.92);
}

export async function generateShowcaseVideo(req: ShowcaseVideoRequest): Promise<ShowcaseVideoResult> {
  const cinemaPrompt = `Real-world live-action architectural cinema drone footage shot on ARRI Alexa (indistinguishable from real video, NOT CGI or 3D animation, natural rippling water and wind in real trees). ${req.prompt}. Keep exact architectural geometry and smooth cinema gimbal camera motion.`;

  if (req.provider !== 'demo' && !req.falKey?.trim()) {
    try {
      const imgData = await toFullColorSnapBase64(req.startImageUrl, 1280);
      const apiRes = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'render-video',
          provider: req.provider,
          prompt: cinemaPrompt,
          referenceBase64: imgData.base64,
          mimeType: imgData.mimeType,
          aspectRatio: req.aspectRatio ?? '16:9',
        }),
      });
      if (apiRes.ok && (apiRes.headers.get('content-type') ?? '').includes('application/json')) {
        const json = (await apiRes.json()) as { videoUrl?: string; providerUsed?: 'fal' };
        if (json.videoUrl) {
          return { videoUrl: json.videoUrl, providerUsed: 'fal' };
        }
      }
    } catch {
      // fall through
    }
  }

  if ((req.provider === 'fal' || req.provider === 'auto') && req.falKey?.trim()) {
    const imgData = await toFullColorSnapBase64(req.startImageUrl, 1280);
    const res = await fetch('/api/fal-sync/fal-ai/kling-video/v1.6/standard/image-to-video', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${req.falKey.trim()}`,
      },
      body: JSON.stringify({
        prompt: cinemaPrompt,
        image_url: `data:${imgData.mimeType};base64,${imgData.base64}`,
        duration: '5',
        aspect_ratio: req.aspectRatio ?? '16:9',
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { video?: { url?: string } };
      if (json.video?.url) {
        return { videoUrl: json.video.url, providerUsed: 'fal' };
      }
    }
  }

  return {
    videoUrl: '',
    providerUsed: 'demo',
    note: 'Simulated 3D-tracked architectural drone sweep running with live 3D object detection telemetry.',
  };
}
