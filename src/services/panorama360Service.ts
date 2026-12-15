import * as THREE from 'three';
import type { ShowcaseAiProvider } from './showcaseAiService';

export interface TourHotspot {
  targetNodeId: string;
  label: string;
  /** Compass yaw in radians relative to North (-Z = 0, +X = +PI/2) */
  yawRad: number;
  /** Distance in meters to target room */
  distanceM: number;
}

export interface TourRoomNode {
  id: string;
  name: string;
  subtitle: string;
  floor: 1 | 2;
  /** Real-world 3D position in Courtyard Villa coordinates (meters) */
  worldPos: [number, number, number];
  /** Normalized 2D floorplan radar coordinates (0..1) */
  mapXY: [number, number];
  /** Base 360° equirectangular panorama (2:1) — from 3D CubeCamera or Flat Photo projection */
  basePanoUrl: string;
  /** Optional AI-upgraded photorealistic 360° equirectangular panorama (2:1) */
  aiPanoUrl?: string;
  /** 360° equirectangular grayscale depth map (bright = near, dark = far) for 6-DoF parallax */
  depthMapUrl: string;
  /** True when created from a user-uploaded flat photo */
  isCustomPhoto?: boolean;
  hotspots: TourHotspot[];
}

export const VILLA_360_ROOM_PRESETS: Array<{
  id: string;
  name: string;
  subtitle: string;
  floor: 1 | 2;
  worldPos: [number, number, number];
  mapXY: [number, number];
  neighbors: string[];
}> = [
  {
    id: 'pool-terrace',
    name: 'Pool Terrace & Courtyard',
    subtitle: 'South Outdoor Living & Infinity Pool',
    floor: 1,
    worldPos: [1.8, 1.65, 5.2],
    mapXY: [0.6, 0.78],
    neighbors: ['central-atrium', 'west-lounge', 'east-kitchen'],
  },
  {
    id: 'central-atrium',
    name: 'Central Double-Height Atrium',
    subtitle: 'Floating Oak Stairs & Glass Gallery',
    floor: 1,
    worldPos: [0.0, 1.65, -0.8],
    mapXY: [0.5, 0.52],
    neighbors: ['pool-terrace', 'west-lounge', 'east-kitchen', 'north-arrival', 'master-suite'],
  },
  {
    id: 'west-lounge',
    name: 'West Living Lounge',
    subtitle: 'Limestone & Cedar Architectural Salon',
    floor: 1,
    worldPos: [-4.8, 1.65, 0.8],
    mapXY: [0.25, 0.58],
    neighbors: ['central-atrium', 'pool-terrace'],
  },
  {
    id: 'east-kitchen',
    name: 'East Kitchen & Dining Pavilion',
    subtitle: 'Open-Plan Dining & Entertaining Wing',
    floor: 1,
    worldPos: [4.8, 1.65, -0.5],
    mapXY: [0.75, 0.52],
    neighbors: ['central-atrium', 'pool-terrace'],
  },
  {
    id: 'master-suite',
    name: 'Level 2 Master Suite',
    subtitle: 'Cantilevered Upper Suite & North/South Balconies',
    floor: 2,
    worldPos: [-4.8, 4.95, 0.2],
    mapXY: [0.25, 0.44],
    neighbors: ['central-atrium'],
  },
  {
    id: 'north-arrival',
    name: 'North Street Arrival Forecourt',
    subtitle: 'House 55 Entry & Double Timber Garage',
    floor: 1,
    worldPos: [0.6, 1.75, -10.2],
    mapXY: [0.52, 0.16],
    neighbors: ['central-atrium'],
  },
];

function loadImageEl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = url;
  });
}

/**
 * Projects a standard flat rectilinear photograph onto the front face of a 2:1 equirectangular
 * 360° panorama canvas (preserving exact perspective geometry inside the camera frustum,
 * and filling the outer 360° canvas with smooth sky/horizon/ground cues extrapolated from the photo).
 */
export async function projectFlatPhotoToEquirect(
  photoUrl: string,
  hfovDeg = 82,
  outW = 1600,
  outH = 800,
): Promise<string> {
  const img = await loadImageEl(photoUrl);
  const srcW = img.naturalWidth || img.width || 1280;
  const srcH = img.naturalHeight || img.height || 720;

  // Read source pixels
  const srcCv = document.createElement('canvas');
  srcCv.width = srcW;
  srcCv.height = srcH;
  const srcCtx = srcCv.getContext('2d')!;
  srcCtx.drawImage(img, 0, 0, srcW, srcH);
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  // Sample average sky (top 12%), horizon/walls (middle 25%), and ground/floor (bottom 14%) colors for smooth outer fill
  const sampleBand = (y0Frac: number, y1Frac: number): [number, number, number] => {
    let r = 0, g = 0, b = 0, c = 0;
    const y0 = Math.floor(srcH * y0Frac);
    const y1 = Math.max(y0 + 1, Math.floor(srcH * y1Frac));
    const stepX = Math.max(1, Math.floor(srcW / 48));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 16));
    for (let y = y0; y < y1; y += stepY) {
      for (let x = 0; x < srcW; x += stepX) {
        const idx = (y * srcW + x) * 4;
        r += srcData[idx];
        g += srcData[idx + 1];
        b += srcData[idx + 2];
        c++;
      }
    }
    return c > 0 ? [r / c, g / c, b / c] : [160, 160, 160];
  };

  const skyCol = sampleBand(0.02, 0.14);
  const midCol = sampleBand(0.38, 0.62);
  const gndCol = sampleBand(0.84, 0.98);

  const outCv = document.createElement('canvas');
  outCv.width = outW;
  outCv.height = outH;
  const outCtx = outCv.getContext('2d')!;
  const outImg = outCtx.createImageData(outW, outH);
  const out = outImg.data;

  const hfovRad = (Math.max(45, Math.min(115, hfovDeg)) * Math.PI) / 180;
  const tanHalfH = Math.tan(hfovRad / 2);
  const aspect = srcW / Math.max(1, srcH);
  const tanHalfV = tanHalfH / Math.max(0.45, Math.min(2.4, aspect));

  for (let py = 0; py < outH; py++) {
    const v = (py + 0.5) / outH; // 0 = zenith (+Y), 1 = nadir (-Y)
    const phi = (0.5 - v) * Math.PI; // +PI/2 .. -PI/2
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    // Ambient extrapolated backdrop color for pixels outside the flat photo frustum
    let bgR: number, bgG: number, bgB: number;
    if (v < 0.48) {
      const t = Math.pow(v / 0.48, 1.35);
      bgR = skyCol[0] * (1 - t) + midCol[0] * t;
      bgG = skyCol[1] * (1 - t) + midCol[1] * t;
      bgB = skyCol[2] * (1 - t) + midCol[2] * t;
    } else {
      const t = Math.pow((v - 0.48) / 0.52, 0.85);
      bgR = midCol[0] * (1 - t) + gndCol[0] * t;
      bgG = midCol[1] * (1 - t) + gndCol[1] * t;
      bgB = midCol[2] * (1 - t) + gndCol[2] * t;
    }

    for (let px = 0; px < outW; px++) {
      const u = (px + 0.5) / outW; // 0.5 = front center (yaw 0)
      const theta = (u - 0.5) * Math.PI * 2; // -PI .. +PI
      const dx = Math.sin(theta) * cosPhi;
      const dy = sinPhi;
      const dz = Math.cos(theta) * cosPhi;

      const oIdx = (py * outW + px) * 4;
      if (dz > 0.05) {
        const nx = dx / dz / tanHalfH; // -1 .. +1
        const ny = -dy / dz / tanHalfV; // -1 .. +1
        if (Math.abs(nx) <= 1.0 && Math.abs(ny) <= 1.0) {
          const sx = (nx * 0.5 + 0.5) * (srcW - 1);
          const sy = (ny * 0.5 + 0.5) * (srcH - 1);
          const x0 = Math.floor(sx);
          const y0 = Math.floor(sy);
          const x1 = Math.min(srcW - 1, x0 + 1);
          const y1 = Math.min(srcH - 1, y0 + 1);
          const fx = sx - x0;
          const fy = sy - y0;

          const i00 = (y0 * srcW + x0) * 4;
          const i10 = (y0 * srcW + x1) * 4;
          const i01 = (y1 * srcW + x0) * 4;
          const i11 = (y1 * srcW + x1) * 4;

          const r =
            (srcData[i00] * (1 - fx) + srcData[i10] * fx) * (1 - fy) +
            (srcData[i01] * (1 - fx) + srcData[i11] * fx) * fy;
          const g =
            (srcData[i00 + 1] * (1 - fx) + srcData[i10 + 1] * fx) * (1 - fy) +
            (srcData[i01 + 1] * (1 - fx) + srcData[i11 + 1] * fx) * fy;
          const b =
            (srcData[i00 + 2] * (1 - fx) + srcData[i10 + 2] * fx) * (1 - fy) +
            (srcData[i01 + 2] * (1 - fx) + srcData[i11 + 2] * fx) * fy;

          // Subtle 4% edge feather so AI outpainting transitions seamlessly off the photo border
          const edgeDist = Math.min(1 - Math.abs(nx), 1 - Math.abs(ny));
          const alpha = Math.min(1, edgeDist / 0.045);
          out[oIdx] = r * alpha + bgR * (1 - alpha);
          out[oIdx + 1] = g * alpha + bgG * (1 - alpha);
          out[oIdx + 2] = b * alpha + bgB * (1 - alpha);
          out[oIdx + 3] = 255;
          continue;
        }
      }

      // Subtle horizon wrap guidance lines outside frustum (very faint architectural gradient)
      out[oIdx] = bgR;
      out[oIdx + 1] = bgG;
      out[oIdx + 2] = bgB;
      out[oIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCv.toDataURL('image/jpeg', 0.92);
}

/**
 * Guarantees strict 2:1 equirectangular dimensions AND performs a smooth multi-pixel cosine
 * horizontal wrap blend across the 0° / 360° seam so spinning 360° in Three.js has ZERO visible line!
 */
export async function healEquirectangularSeam(panoUrl: string, outW = 2048, outH = 1024): Promise<string> {
  try {
    const img = await loadImageEl(panoUrl);
    const cv = document.createElement('canvas');
    cv.width = outW;
    cv.height = outH;
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);

    const imgData = ctx.getImageData(0, 0, outW, outH);
    const d = imgData.data;
    const seamHalfW = Math.max(12, Math.floor(outW * 0.022));

    // Mirror-blend left & right seam columns smoothly using a raised cosine curve
    const copy = new Uint8ClampedArray(d);
    for (let y = 0; y < outH; y++) {
      const row = y * outW;
      for (let k = 0; k < seamHalfW; k++) {
        // t = 0 at the seam edge (50/50 average), t = 1 at interior boundary (100% original)
        const t = 0.5 - 0.5 * Math.cos((Math.PI * k) / seamHalfW);
        const wSelf = 0.5 + 0.5 * t;
        const wOther = 1 - wSelf;

        const iL = (row + k) * 4;
        const iR = (row + (outW - 1 - k)) * 4;

        for (let c = 0; c < 3; c++) {
          d[iL + c] = Math.round(copy[iL + c] * wSelf + copy[iR + c] * wOther);
          d[iR + c] = Math.round(copy[iR + c] * wSelf + copy[iL + c] * wOther);
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return cv.toDataURL('image/jpeg', 0.92);
  } catch {
    return panoUrl;
  }
}

/**
 * Generates an instant, smooth architectural 360° depth map (bright = close floor/foreground,
 * dark = distant sky/horizon) so 6-DoF parallax works at 60 FPS even offline or before cloud depth arrives!
 */
export async function generateHeuristic360DepthMap(panoUrl: string, w = 512, h = 256): Promise<string> {
  try {
    const img = await loadImageEl(panoUrl);
    const srcCv = document.createElement('canvas');
    srcCv.width = w;
    srcCv.height = h;
    const srcCtx = srcCv.getContext('2d')!;
    srcCtx.drawImage(img, 0, 0, w, h);
    const src = srcCtx.getImageData(0, 0, w, h).data;

    const outCv = document.createElement('canvas');
    outCv.width = w;
    outCv.height = h;
    const outCtx = outCv.getContext('2d')!;
    const outImg = outCtx.createImageData(w, h);
    const out = outImg.data;

    for (let y = 0; y < h; y++) {
      const v = y / (h - 1); // 0 = zenith (sky/ceiling), 0.5 = horizon, 1 = nadir (floor directly underfoot)
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const lum = (src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114) / 255;
        const skyBlue = src[idx + 2] > src[idx] + 18 && v < 0.52 ? 1 : 0;

        // Spherical architectural distance prior: nadir floor is closest (bright), horizon mid, open sky farthest (dark)
        let nearness = 0.25;
        if (v >= 0.5) {
          // Floor / ground plane: 1/sin(elevation) -> smoothly closer near bottom
          const t = (v - 0.5) * 2; // 0..1
          nearness = 0.28 + Math.pow(t, 0.82) * 0.68;
        } else {
          // Upper walls / ceiling / sky
          const t = (0.5 - v) * 2; // 0..1
          nearness = skyBlue ? Math.max(0.03, 0.12 * (1 - t)) : 0.26 + Math.pow(t, 1.1) * 0.34;
        }
        // Subtle local contrast cue so darker architectural foreground frames pull slightly forward
        const val = Math.max(8, Math.min(248, Math.round((nearness * 0.88 + (1 - lum) * 0.12) * 255)));
        out[idx] = val;
        out[idx + 1] = val;
        out[idx + 2] = val;
        out[idx + 3] = 255;
      }
    }
    outCtx.putImageData(outImg, 0, 0);

    // Smooth Gaussian-style canvas blur so depth displacement is silky-smooth with zero tearing
    const blurCv = document.createElement('canvas');
    blurCv.width = w;
    blurCv.height = h;
    const bCtx = blurCv.getContext('2d')!;
    bCtx.filter = 'blur(5px)';
    bCtx.drawImage(outCv, 0, 0);
    return blurCv.toDataURL('image/png');
  } catch {
    const fallback = document.createElement('canvas');
    fallback.width = 64;
    fallback.height = 32;
    const fCtx = fallback.getContext('2d')!;
    const g = fCtx.createLinearGradient(0, 0, 0, 32);
    g.addColorStop(0, '#303030');
    g.addColorStop(0.5, '#686868');
    g.addColorStop(1, '#e8e8e8');
    fCtx.fillStyle = g;
    fCtx.fillRect(0, 0, 64, 32);
    return fallback.toDataURL('image/png');
  }
}

/**
 * Estimates a high-accuracy 360° depth map via Vercel `/api/ai` (Fal Depth Anything V2)
 * with instant fallback to our smooth architectural 360° depth heuristic.
 */
export async function estimate360DepthMap(panoUrl: string, falKey?: string): Promise<string> {
  try {
    const img = await loadImageEl(panoUrl);
    const cv = document.createElement('canvas');
    cv.width = 768;
    cv.height = 384;
    const ctx = cv.getContext('2d')!;
    ctx.drawImage(img, 0, 0, 768, 384);
    const dataUrl = cv.toDataURL('image/jpeg', 0.86);
    const base64 = dataUrl.split(',')[1] ?? '';

    const cleanFal = (falKey ?? '').replace(/[\r\n\s]+/g, '').trim();
    if (cleanFal.length >= 20 && (cleanFal.startsWith('fal_') || cleanFal.includes(':'))) {
      const res = await fetch('/api/fal-sync/fal-ai/image-preprocessors/depth-anything/v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Key ${cleanFal}` },
        body: JSON.stringify({ image_url: dataUrl }),
      });
      if (res.ok) {
        const json = (await res.json()) as { image?: { url?: string } };
        if (json.image?.url) return json.image.url;
      }
    } else {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'estimate-depth', referenceBase64: base64, mimeType: 'image/jpeg' }),
      });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
        const json = (await res.json()) as { depthUrl?: string };
        if (json.depthUrl) return json.depthUrl;
      }
    }
  } catch {
    // graceful fallback below
  }
  return generateHeuristic360DepthMap(panoUrl);
}

/**
 * Uses the Vercel `/api/ai` proxy or direct Gemini/Fal keys to turn either:
 *  - a flat-photo equirectangular projection into a seamless full 360° photoreal panorama, OR
 *  - a 3D Villa CubeCamera 360° equirectangular room capture into an Architectural Digest 360° photograph!
 */
export async function generateAi360Panorama(opts: {
  sourceEquirectUrl: string;
  mode: 'flat-photo-outpaint' | 'villa-3d-photoreal';
  roomLabel: string;
  lighting: string;
  stylePrompt?: string;
  provider: ShowcaseAiProvider;
  geminiKey?: string;
  falKey?: string;
}): Promise<{ panoUrl: string; providerUsed: string; note?: string }> {
  const img = await loadImageEl(opts.sourceEquirectUrl);
  const cv = document.createElement('canvas');
  cv.width = 1408;
  cv.height = 704;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, 1408, 704);
  const jpegUrl = cv.toDataURL('image/jpeg', 0.91);
  const base64 = jpegUrl.split(',')[1] ?? '';

  const prompt =
    opts.mode === 'flat-photo-outpaint'
      ? [
          'SEAMLESS 360-DEGREE EQUIRECTANGULAR PANORAMA PHOTOGRAPH (2:1 SPHERICAL PROJECTION, VR / MATTERPORT 3D TOUR READY).',
          'The center of this 2:1 equirectangular image contains the original real photograph. Keep the original photograph intact at the center and seamlessly outpaint and extend the entire surrounding 360-degree environment across the left, right, rear (180 degrees behind), floor/ground nadir, and ceiling/sky zenith so the entire image is one continuous, believable, ultra-photorealistic 360-degree equirectangular architectural photograph.',
          'Ensure the far left edge and far right edge wrap continuously with identical horizon height, matching materials, and consistent natural lighting.',
          `Scene / Space: ${opts.roomLabel}. Lighting & Atmosphere: ${opts.lighting}.`,
          opts.stylePrompt?.trim() ? `Style Direction: ${opts.stylePrompt.trim()}.` : '',
          'Shot on a calibrated 360-degree architectural HDR camera — razor-sharp real-world materials, natural global illumination, zero visible borders or rectangular frames, zero text or watermarks.',
        ]
          .filter(Boolean)
          .join(' ')
      : [
          `TRANSFORM THIS 360-DEGREE EQUIRECTANGULAR 3D ROOM CAPTURE OF "${opts.roomLabel}" INTO AN AUTHENTIC, ULTRA-PHOTOREALISTIC 360-DEGREE EQUIRECTANGULAR ARCHITECTURAL PHOTOGRAPH (2:1 SPHERICAL VR TOUR).`,
          'STRICT 360-DEGREE GEOMETRY LOCK: Keep every wall, floor, ceiling, window, sliding door, balcony, pool, timber soffit, stone cladding, furniture piece, and horizon angle at its exact spherical equirectangular coordinates 1:1. Ensure the far left and far right edges match seamlessly for a 360-degree wrap.',
          'ZERO 3D / ZERO CGI LOOK: Replace all WebGL shading with real-world Hasselblad architectural photography — chiseled dry-stacked sandstone/limestone masonry, oiled Western Red Cedar slats, finely troweled concrete plaster, real Fresnel glass reflections, lush living olive/acacia foliage, natural sky clouds, and rich bounced global illumination.',
          `Lighting & Mood: ${opts.lighting}.`,
          opts.stylePrompt?.trim() ? `Art Direction: ${opts.stylePrompt.trim()}.` : '',
        ]
          .filter(Boolean)
          .join(' ');

  const cleanGemini = (opts.geminiKey ?? '').replace(/[\r\n\s]+/g, '').trim();
  const cleanFal = (opts.falKey ?? '').replace(/[\r\n\s]+/g, '').trim();
  const wantsNano =
    opts.provider === 'nano-banana' ||
    opts.provider === 'nano-banana-pro' ||
    opts.provider === 'gemini' ||
    opts.provider === 'auto';

  const needsProxy =
    opts.provider !== 'demo' &&
    ((wantsNano && !cleanGemini && (opts.provider !== 'auto' || !cleanFal)) ||
      (opts.provider === 'fal' && !cleanFal));

  let lastReason: string | null = null;

  // 1. Serverless Vercel `/api/ai` proxy
  if (needsProxy) {
    try {
      const apiRes = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'render-image',
          provider: opts.provider,
          prompt,
          referenceBase64: base64,
          mimeType: 'image/jpeg',
          aspectRatio: '21:9',
        }),
      });
      if (apiRes.ok && (apiRes.headers.get('content-type') ?? '').includes('application/json')) {
        const json = (await apiRes.json()) as { imageUrl?: string; providerUsed?: string; reason?: string };
        if (json.imageUrl) {
          const healed = await healEquirectangularSeam(json.imageUrl, 2048, 1024);
          return { panoUrl: healed, providerUsed: json.providerUsed ?? 'ai' };
        }
        if (json.reason) lastReason = json.reason;
      }
    } catch {
      // fall through
    }
  }

  // 2. Direct Nano Banana / Gemini
  if (wantsNano && cleanGemini) {
    const models =
      opts.provider === 'nano-banana-pro'
        ? ['gemini-3-pro-image-preview', 'gemini-2.5-flash-image']
        : ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview'];
    for (const model of models) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanGemini },
          body: JSON.stringify({
            contents: [{ parts: [{ inlineData: { mimeType: 'image/jpeg', data: base64 } }, { text: prompt }] }],
            generationConfig: { responseModalities: ['IMAGE', 'TEXT'], temperature: 0.6 },
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: { content?: { parts?: { inlineData?: { data: string; mimeType: string }; inline_data?: { data: string; mime_type: string } }[] } }[];
          };
          for (const part of json.candidates?.[0]?.content?.parts ?? []) {
            const inline = part.inlineData ?? part.inline_data;
            if (inline?.data) {
              const mime = ('mimeType' in inline ? inline.mimeType : inline.mime_type) ?? 'image/png';
              const healed = await healEquirectangularSeam(`data:${mime};base64,${inline.data}`, 2048, 1024);
              return { panoUrl: healed, providerUsed: model.includes('3-pro') ? 'nano-banana-pro' : 'nano-banana' };
            }
          }
        } else {
          lastReason = `Gemini (${model}) HTTP ${res.status}`;
        }
      } catch (e) {
        lastReason = e instanceof Error ? e.message : String(e);
      }
    }
  }

  // 3. Direct Fal FLUX.1 Kontext Max
  if ((opts.provider === 'fal' || opts.provider === 'auto') && cleanFal.length >= 20) {
    for (const falModel of ['fal-ai/flux-pro/kontext/max', 'fal-ai/flux-pro/kontext']) {
      try {
        const res = await fetch(`/api/fal-sync/${falModel}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Key ${cleanFal}` },
          body: JSON.stringify({
            prompt,
            image_url: jpegUrl,
            guidance_scale: 3.8,
            aspect_ratio: '21:9',
            output_format: 'png',
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { images?: { url: string }[] };
          if (data.images?.[0]?.url) {
            const healed = await healEquirectangularSeam(data.images[0].url, 2048, 1024);
            return { panoUrl: healed, providerUsed: 'fal' };
          }
        } else {
          lastReason = `Fal (${falModel}) HTTP ${res.status}`;
        }
      } catch (e) {
        lastReason = e instanceof Error ? e.message : String(e);
      }
    }
  }

  // Graceful fallback: return healed equirectangular projection with notice
  const healed = await healEquirectangularSeam(opts.sourceEquirectUrl, 2048, 1024);
  return {
    panoUrl: healed,
    providerUsed: 'preview',
    note: lastReason
      ? `⚠ ${lastReason} — showing projected 360° preview.`
      : 'Showing projected 360° preview (connect Gemini or Fal key for live AI 360° completion).',
  };
}

/**
 * Captures true 360° equirectangular room bubbles directly from any Three.js scene using
 * `THREE.CubeCamera` + a GPU CubeMap→Equirectangular shader! Zero external dependencies.
 */
export function capture360EquirectFromScene(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  worldPos: [number, number, number],
  width = 1536,
  height = 768,
): string {
  const cubeRT = new THREE.WebGLCubeRenderTarget(512, {
    type: THREE.UnsignedByteType,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const cubeCam = new THREE.CubeCamera(0.15, 420, cubeRT);
  cubeCam.position.set(worldPos[0], worldPos[1], worldPos[2]);
  cubeCam.update(renderer, scene);

  const equirectRT = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tCube: { value: cubeRT.texture } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform samplerCube tCube;
      varying vec2 vUv;
      const float PI = 3.14159265359;
      void main() {
        // u=0.5 faces North (-Z), u=0.75 faces East (+X), u=0.25 faces West (-X), u=0/1 faces South (+Z)
        float theta = (vUv.x - 0.5) * 2.0 * PI;
        float phi = (vUv.y - 0.5) * PI;
        vec3 dir = vec3(
          sin(theta) * cos(phi),
          sin(phi),
          -cos(theta) * cos(phi)
        );
        gl_FragColor = textureCube(tCube, dir);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quadScene.add(quad);

  const prevTarget = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(equirectRT);
  renderer.render(quadScene, quadCam);
  renderer.setRenderTarget(prevTarget);
  renderer.toneMapping = prevTone;

  const pixels = new Uint8Array(width * height * 4);
  renderer.readRenderTargetPixels(equirectRT, 0, 0, width, height, pixels);

  // Flip Y into 2D canvas
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = height;
  const ctx = cv.getContext('2d')!;
  const imgData = ctx.createImageData(width, height);
  const dst = imgData.data;
  const rowBytes = width * 4;
  for (let y = 0; y < height; y++) {
    const srcOff = (height - 1 - y) * rowBytes;
    const dstOff = y * rowBytes;
    dst.set(pixels.subarray(srcOff, srcOff + rowBytes), dstOff);
  }
  ctx.putImageData(imgData, 0, 0);

  quad.geometry.dispose();
  mat.dispose();
  cubeRT.dispose();
  equirectRT.dispose();

  return cv.toDataURL('image/jpeg', 0.91);
}

/** Computes accurate compass bearing hotspots connecting neighboring rooms in the villa. */
export function buildVillaTourHotspots(
  roomId: string,
  presets = VILLA_360_ROOM_PRESETS,
): TourHotspot[] {
  const byId = new Map(presets.map((p) => [p.id, p]));
  const src = byId.get(roomId);
  if (!src) return [];
  const out: TourHotspot[] = [];
  for (const nid of src.neighbors) {
    const dst = byId.get(nid);
    if (!dst) continue;
    const dx = dst.worldPos[0] - src.worldPos[0];
    const dz = dst.worldPos[2] - src.worldPos[2];
    const dist = Math.hypot(dx, dz);
    // North (-Z) = 0 rad, East (+X) = +PI/2 rad
    const yawRad = Math.atan2(dx, -dz);
    out.push({
      targetNodeId: dst.id,
      label: dst.name,
      yawRad,
      distanceM: Number(dist.toFixed(1)),
    });
  }
  return out;
}
