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
  endImageUrl?: string;
  durationSec?: number;
  provider: ShowcaseAiProvider;
  keyframeEngine?: ShowcaseAiProvider;
  manifest?: ArchPlanShowcaseManifest;
  stylePreset?: string;
  lightingLabel?: string;
  materialSummary?: string;
  geminiKey?: string;
  falKey?: string;
  aspectRatio?: '16:9' | '1:1' | '9:16';
  targetWidth?: number;
  targetHeight?: number;
  onProgress?: (status: string) => void;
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

async function toFullColorSnapBase64(url: string, maxSide = 1280): Promise<{ base64: string; mimeType: string; aspectRatio: string }> {
  const nearestAspect = (w: number, h: number): string => {
    const r = w / Math.max(1, h);
    const opts: Array<[string, number]> = [
      ['21:9', 21 / 9],
      ['16:9', 16 / 9],
      ['3:2', 3 / 2],
      ['4:3', 4 / 3],
      ['1:1', 1],
      ['3:4', 3 / 4],
      ['2:3', 2 / 3],
      ['9:16', 9 / 16],
    ];
    let best = '16:9';
    let bestDiff = Infinity;
    for (const [label, val] of opts) {
      const diff = Math.abs(r - val);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = label;
      }
    }
    return best;
  };
  if (typeof document === 'undefined') {
    const raw = await imageUrlToBase64(url);
    return { ...raw, aspectRatio: '16:9' };
  }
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
    const dataUrl = cv.toDataURL('image/jpeg', 0.92);
    return { mimeType: 'image/jpeg', base64: dataUrl.split(',')[1] ?? '', aspectRatio: nearestAspect(w, h) };
  } catch {
    const raw = await imageUrlToBase64(url);
    return { ...raw, aspectRatio: '16:9' };
  }
}

export function buildShowcaseRenderPrompt(
  manifest: ArchPlanShowcaseManifest,
  req: ShowcaseRenderRequest,
): string {
  const vp = manifest.renderStudio.viewpoints.find((v) => v.id === req.viewpointId) ?? manifest.renderStudio.viewpoints[0];
  const camDesc = req.cameraMeta
    ? `${req.cameraMeta.focalLengthMm}mm tilt-shift architectural lens, ${req.cameraMeta.aspectRatio} frame, ${req.cameraMeta.cameraHeightM.toFixed(1)}m tripod height`
    : vp.promptHint;
  return [
    `Re-photograph this exact 3D architectural view of ${manifest.property.title} as an authentic, unedited real-world photograph shot on a Hasselblad X2D 100C medium-format camera for Architectural Digest.`,
    'STRICT 1:1 SCENE & SURFACE FIDELITY: Keep the exact camera angle, framing, perspective, architecture, roofline, cantilevered concrete boxes, windows, balconies, walls, trees, and every foreground ground surface in its exact pixel position and material type. Road stays dark weathered asphalt road, concrete curb and sidewalk stay brushed concrete sidewalk, paver driveway stays honed travertine pavers, lawn stays natural grass lawn, timber garage doors stay timber garage doors, and water appears ONLY where water already exists in the input image. Never invent a pool or backyard elements on a front street view, and never add, move, or remove any structures.',
    'HYPER-REAL DSLR PHOTOGRAPHY (ZERO 3D / ZERO CGI / ZERO WEBGL LOOK): Completely replace all synthetic 3D shading, flat polygons, and ground grid lines with ultra-crisp real-world photographic micro-detail:',
    '- Real poured architectural plaster and concrete with subtle trowel grain, natural weathering, and deep soft contact ambient occlusion at every edge and reveal.',
    '- Hand-laid dry-stacked South African sandstone and limestone masonry with sharp chiseled stone relief, natural color variation, and recessed mortar shadows.',
    '- Rich oiled Western Red Cedar timber soffits, slats, and doors with genuine wood grain, matte satin sheen, and warm bounced sunlight.',
    '- Physical multi-pane architectural glazing with true Fresnel sky and foliage reflections and softly lit realistic interior rooms behind the glass; matte black steel frames and frosted balcony balustrades.',
    '- Authentic real-world landscaping: replace flat 3D foliage with real multi-branched Mediterranean olive and Highveld acacia trees with rough bark and thousands of crisp translucent sunlit leaves casting intricate dappled shadows across walls, grass, and paving; real individual blades of lush kikuyu lawn grass with organic soil borders; textured natural asphalt and brushed concrete where streets/pavements appear; crystalline rippling water with subtle caustics ONLY where water is already present.',
    '- Natural medium-format optics: true physical sunlight and global illumination, realistic shadow penumbras, crisp high-frequency micro-contrast, natural highlight roll-off, authentic real photographic clouds with soft atmospheric haze on distant wooded hills, and subtle organic camera sensor grain.',
    `Camera: ${camDesc}.`,
    req.stylePreset ? `Editorial Style: ${req.stylePreset}.` : '',
    `Lighting & Atmosphere: ${req.lighting}.`,
    `Finishes: ${req.materialSummary}.`,
    req.customPrompt.trim() ? `Art Direction: ${req.customPrompt.trim()}.` : '',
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
      const imgData = await toFullColorSnapBase64(req.referenceImageUrl ?? vp.dayUrl, 1408);
      const apiRes = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'render-image',
          provider: req.provider,
          prompt,
          referenceBase64: imgData.base64,
          mimeType: imgData.mimeType,
          aspectRatio: req.cameraMeta?.aspectRatio || imgData.aspectRatio,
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

  // 2. Direct Nano Banana / Nano Banana Pro (Google Gemini Native Image Generation — single clean color plate!)
  if (wantsNano && hasClientGemini) {
    const imgData = await toFullColorSnapBase64(req.referenceImageUrl ?? vp.dayUrl, 1408);
    const modelOrder =
      req.provider === 'nano-banana-pro'
        ? ['gemini-3-pro-image-preview', 'gemini-2.5-flash-image']
        : ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview'];
    const requestParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { inlineData: { mimeType: imgData.mimeType, data: imgData.base64 } },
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
              'x-goog-api-key': req.geminiKey!.replace(/[\r\n\s]+/g, '').trim(),
            },
            body: JSON.stringify({
              contents: [{ parts: requestParts }],
              generationConfig: { responseModalities: ['IMAGE', 'TEXT'], temperature: 0.58 },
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

  // 3. Fal.ai FLUX.1 Kontext Pro (Photoreal 1:1 Re-Photography) + Flux Dev fallback
  let falFailureNote: string | null = null;
  if ((req.provider === 'fal' || req.provider === 'auto') && req.falKey?.trim()) {
    const cleanFal = req.falKey.replace(/[\r\n\s]+/g, '').trim();
    if (!(cleanFal.length >= 20 && (cleanFal.startsWith('fal_') || cleanFal.includes(':')))) {
      falFailureNote = 'Invalid Fal.ai key format — click "+ Add key" at fal.ai/dashboard/keys and copy the full single-line key.';
    } else {
    const imgData = await toFullColorSnapBase64(req.referenceImageUrl ?? vp.dayUrl, 1408);
    const falHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Key ${cleanFal}`,
    };
    const dataUri = `data:${imgData.mimeType};base64,${imgData.base64}`;

    // 3a. Primary: FLUX.1 Kontext MAX (flagship highest-fidelity 1:1 geometry-locked DSLR architectural photography!)
    for (const falModel of ['fal-ai/flux-pro/kontext/max', 'fal-ai/flux-pro/kontext']) {
      try {
        const kontextRes = await fetch(`/api/fal-sync/${falModel}`, {
          method: 'POST',
          headers: falHeaders,
          body: JSON.stringify({
            prompt,
            image_url: dataUri,
            guidance_scale: 3.8,
            output_format: 'png',
            aspect_ratio: req.cameraMeta?.aspectRatio || imgData.aspectRatio,
          }),
        });
        if (kontextRes.ok) {
          const data = (await kontextRes.json()) as { images?: { url: string }[] };
          if (data.images?.[0]?.url) {
            return { imageUrl: data.images[0].url, providerUsed: 'fal', prompt };
          }
        } else {
          const errTxt = (await kontextRes.text().catch(() => '')).slice(0, 160);
          falFailureNote = `Fal.ai (${falModel}) returned HTTP ${kontextRes.status}${kontextRes.status === 401 ? ' (invalid Fal API key)' : errTxt ? ` (${errTxt})` : ''}.`;
          if (kontextRes.status === 401 || kontextRes.status === 402 || kontextRes.status === 403) break;
        }
      } catch (e) {
        falFailureNote = `Fal.ai network error: ${e instanceof Error ? e.message : String(e)}`;
      }
    }

    // 3b. Fallback to Flux Dev image-to-image (only if not an auth/billing failure)
    if (!falFailureNote || !/HTTP (401|402|403)/.test(falFailureNote)) {
      try {
        const res = await fetch('/api/fal-sync/fal-ai/flux/dev/image-to-image', {
          method: 'POST',
          headers: falHeaders,
          body: JSON.stringify({
            image_url: dataUri,
            prompt,
            strength: 0.72,
            guidance_scale: 3.5,
            num_inference_steps: 28,
            output_format: 'jpeg',
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { images?: { url: string }[] };
          if (data.images?.[0]?.url) {
            return { imageUrl: data.images[0].url, providerUsed: 'fal', prompt };
          }
        } else {
          const errTxt = (await res.text().catch(() => '')).slice(0, 160);
          falFailureNote = `Fal.ai returned HTTP ${res.status}${res.status === 401 ? ' (invalid Fal API key — Fal keys use key_id:key_secret format)' : errTxt ? ` (${errTxt})` : ''}.`;
        }
      } catch (e) {
        falFailureNote = `Fal.ai network error: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    }
  } else if (req.provider === 'fal' && !proxyFailureNote) {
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
  const klingDuration = (req.durationSec ?? 5) >= 8 ? '10' : '5';

  let startFrameUrl = req.startImageUrl;
  let endFrameUrl = req.endImageUrl;

  // Step 1 (optional): When user chose Nano Banana 2.5 / Nano Banana 3 Pro, photorealize Start & End 3D plates first so the AI Video animates between photorealistic keyframes!
  const wantsPhotorealKeyframes =
    req.manifest &&
    (req.keyframeEngine === 'nano-banana' || req.keyframeEngine === 'nano-banana-pro' || req.keyframeEngine === 'auto');
  if (wantsPhotorealKeyframes && req.manifest) {
    try {
      req.onProgress?.(
        `Step 1/2: Photorealizing ${endFrameUrl ? 'Start & End' : 'Start'} keyframes with ${
          req.keyframeEngine === 'nano-banana-pro' ? 'Nano Banana 3 Pro' : 'Nano Banana 2.5'
        }…`,
      );
      const kfProvider = req.keyframeEngine === 'auto' ? 'nano-banana' : req.keyframeEngine!;
      const baseKfReq: ShowcaseRenderRequest = {
        viewpointId: req.manifest.renderStudio.viewpoints[0]?.id ?? 'rear-poolside',
        lighting: req.lightingLabel ?? (req.lighting === 'dusk' ? 'Golden Hour / Dusk' : 'Bright Daylight'),
        stylePreset: req.stylePreset ?? 'Photoreal Architectural Photography',
        materialSummary: req.materialSummary ?? 'Dry-stacked limestone, cedar timber, architectural concrete, black aluminum glazing',
        customPrompt: '',
        provider: kfProvider,
        geminiKey: req.geminiKey,
        falKey: req.falKey,
        cameraMeta: { focalLengthMm: 28, aspectRatio: req.aspectRatio ?? '16:9', cameraHeightM: 3.5 },
      };
      const [startKf, endKf] = await Promise.all([
        generateShowcaseRender(req.manifest, { ...baseKfReq, referenceImageUrl: startFrameUrl }),
        endFrameUrl ? generateShowcaseRender(req.manifest, { ...baseKfReq, referenceImageUrl: endFrameUrl }) : Promise.resolve(null),
      ]);
      if (startKf.providerUsed !== 'demo' && startKf.imageUrl) startFrameUrl = startKf.imageUrl;
      if (endKf && endKf.providerUsed !== 'demo' && endKf.imageUrl) endFrameUrl = endKf.imageUrl;
    } catch {
      // Proceed smoothly with original 3D frames if keyframe pass fails
    }
  }

  const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
  let lastErrorNote: string | null = null;

  // Step 2a: Server-proxied Async Queue via Vercel `/api/ai` (Google Veo 3.1 Fast → Kling 2.1 Pro, ZERO 60s timeouts!)
  if (req.provider !== 'demo' && !req.falKey?.trim()) {
    try {
      req.onProgress?.('Step 2/2: Uploading photoreal keyframes & starting Veo 3.1 Fast / Kling 2.1 Pro video…');
      const startIsHttp = /^https?:\/\//i.test(startFrameUrl);
      const endIsHttp = Boolean(endFrameUrl && /^https?:\/\//i.test(endFrameUrl));
      const imgData = startIsHttp ? null : await toFullColorSnapBase64(startFrameUrl, 1280);
      const endData = endFrameUrl && !endIsHttp ? await toFullColorSnapBase64(endFrameUrl, 1280) : null;
      const targetResLabel = (req.targetHeight ?? 720) >= 1080 ? '1080p' : '720p';

      const submitRes = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'video-submit',
          provider: 'fal',
          prompt: cinemaPrompt,
          ...(startIsHttp
            ? { referenceUrl: startFrameUrl }
            : { referenceBase64: imgData?.base64, mimeType: imgData?.mimeType }),
          ...(endFrameUrl
            ? endIsHttp
              ? { endReferenceUrl: endFrameUrl }
              : { endReferenceBase64: endData?.base64, endMimeType: endData?.mimeType }
            : {}),
          durationSec: req.durationSec ?? 5,
          aspectRatio: req.aspectRatio ?? '16:9',
          resolution: targetResLabel,
        }),
      });

      if (submitRes.ok && (submitRes.headers.get('content-type') ?? '').includes('application/json')) {
        const subJson = (await submitRes.json()) as {
          status?: string;
          videoUrl?: string;
          statusUrl?: string;
          responseUrl?: string;
          modelLabel?: string;
          reason?: string;
        };
        const activeModelLabel = subJson.modelLabel || 'Veo 3.1 Fast / Kling 2.1 Pro';
        if (subJson.videoUrl) {
          return { videoUrl: subJson.videoUrl, providerUsed: 'fal', note: `Generated via ${activeModelLabel}` };
        }
        if (subJson.statusUrl && subJson.responseUrl) {
          const startedAt = Date.now();
          let consecutivePollErrors = 0;
          for (let attempt = 0; attempt < 95; attempt++) {
            await sleep(2500);
            const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
            req.onProgress?.(`Rendering Photoreal AI Video via ${activeModelLabel} (${elapsedSec}s elapsed)…`);
            const pollRes = await fetch('/api/ai', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'video-status',
                statusUrl: subJson.statusUrl,
                responseUrl: subJson.responseUrl,
              }),
            });
            if (!pollRes.ok) {
              consecutivePollErrors++;
              const errTxt = (await pollRes.text().catch(() => '')).slice(0, 140);
              if (consecutivePollErrors >= 5) {
                lastErrorNote = `Status poll HTTP ${pollRes.status}${errTxt ? `: ${errTxt}` : ''}`;
                break;
              }
              continue;
            }
            consecutivePollErrors = 0;
            const st = (await pollRes.json()) as { status?: string; videoUrl?: string; reason?: string; queuePosition?: number };
            if (st.status === 'COMPLETED' && st.videoUrl) {
              return { videoUrl: st.videoUrl, providerUsed: 'fal', note: `Generated via ${activeModelLabel} in ${elapsedSec}s` };
            }
            if (st.status === 'FAILED') {
              lastErrorNote = st.reason || `${activeModelLabel} video generation failed.`;
              break;
            }
            if (typeof st.queuePosition === 'number') {
              req.onProgress?.(`${activeModelLabel} queued (#${st.queuePosition + 1} · ${elapsedSec}s)…`);
            } else if (st.status) {
              req.onProgress?.(`${activeModelLabel}: ${st.status} (${elapsedSec}s elapsed)…`);
            }
          }
          if (!lastErrorNote) lastErrorNote = `${activeModelLabel} timed out after 4 minutes in Fal queue.`;
        } else if (subJson.reason) {
          lastErrorNote = subJson.reason;
        }
      } else {
        const errTxt = (await submitRes.text().catch(() => '')).slice(0, 140);
        lastErrorNote = `Video API returned HTTP ${submitRes.status}${errTxt ? `: ${errTxt}` : ''}`;
      }
    } catch (e) {
      lastErrorNote = e instanceof Error ? e.message : 'Network error submitting AI video.';
    }
  }

  // Step 2b: Direct client-key Fal.ai Async Queue
  if ((req.provider === 'fal' || req.provider === 'auto') && req.falKey?.trim()) {
    try {
      req.onProgress?.('Submitting Start → End keyframes to Fal.ai Kling Pro…');
      const imgData = await toFullColorSnapBase64(startFrameUrl, 1280);
      const endData = endFrameUrl ? await toFullColorSnapBase64(endFrameUrl, 1280) : null;
      const startUri = `data:${imgData.mimeType};base64,${imgData.base64}`;
      const tailUri = endData ? `data:${endData.mimeType};base64,${endData.base64}` : undefined;
      const endpoint = tailUri
        ? '/api/fal-sync/fal-ai/kling-video/v1.6/pro/image-to-video'
        : '/api/fal-sync/fal-ai/kling-video/v1.6/standard/image-to-video';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Key ${req.falKey.trim()}`,
        },
        body: JSON.stringify({
          prompt: cinemaPrompt,
          image_url: startUri,
          ...(tailUri ? { tail_image_url: tailUri } : {}),
          duration: klingDuration,
          aspect_ratio: req.aspectRatio ?? '16:9',
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { video?: { url?: string } };
        if (json.video?.url) {
          return { videoUrl: json.video.url, providerUsed: 'fal' };
        }
      } else {
        const errTxt = (await res.text().catch(() => '')).slice(0, 160);
        lastErrorNote = `Fal.ai video HTTP ${res.status}${errTxt ? `: ${errTxt}` : ''}`;
      }
    } catch (e) {
      lastErrorNote = e instanceof Error ? e.message : 'Fal.ai direct video request failed.';
    }
  }

  return {
    videoUrl: '',
    providerUsed: 'demo',
    note: lastErrorNote
      ? `⚠ AI Video notice: ${lastErrorNote}`
      : '3D camera preview active — configure FAL_KEY to render cloud AI video.',
  };
}
