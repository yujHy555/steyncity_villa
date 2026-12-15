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
    subtitle: 'South Garden Opening Facing Villa & Pool',
    floor: 1,
    worldPos: [0.0, 1.75, 12.45],
    mapXY: [0.5, 0.9],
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
export async function healEquirectangularSeam(panoUrl: string, outW = 4096, outH = 2048): Promise<string> {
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
 * Runs 4× Photoreal AI Super-Resolution (Fal AuraSR v2 overlapping tiles / Real-ESRGAN fallback)
 * to upgrade any 360° panorama to tack-sharp 4K (4096×2048) for ultrawide & 4K displays!
 */
export async function upscale360Panorama4K(opts: {
  panoUrl: string;
  falKey?: string;
}): Promise<{ panoUrl: string; upscaled: boolean; note?: string }> {
  const cleanFal = (opts.falKey ?? '').replace(/[\r\n\s]+/g, '').trim();
  const isHttp = /^https?:\/\//i.test(opts.panoUrl);

  const prepSource = async (): Promise<{ base64?: string; mimeType?: string; url?: string }> => {
    if (isHttp) return { url: opts.panoUrl };
    try {
      const img = await loadImageEl(opts.panoUrl);
      const maxW = 1536;
      const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth || maxW));
      const cv = document.createElement('canvas');
      cv.width = Math.max(256, Math.round((img.naturalWidth || maxW) * scale));
      cv.height = Math.max(128, Math.round((img.naturalHeight || 768) * scale));
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      const jpeg = cv.toDataURL('image/jpeg', 0.9);
      const m = /^data:([^;]+);base64,(.*)$/.exec(jpeg);
      return m ? { mimeType: m[1], base64: m[2] } : {};
    } catch {
      const m = /^data:([^;]+);base64,(.*)$/.exec(opts.panoUrl);
      return m ? { mimeType: m[1] || 'image/jpeg', base64: m[2] } : {};
    }
  };

  if (!cleanFal) {
    try {
      const src = await prepSource();
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upscale-pano',
          ...(src.url ? { referenceUrl: src.url } : { referenceBase64: src.base64, mimeType: src.mimeType }),
        }),
      });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
        const json = (await res.json()) as { imageUrl?: string; providerUsed?: string; reason?: string };
        if (json.imageUrl) {
          const healed4K = await healEquirectangularSeam(json.imageUrl, 4096, 2048);
          return { panoUrl: healed4K, upscaled: true, note: `Upscaled to crisp 4K (4096×2048) via ${json.providerUsed}` };
        }
        if (json.reason) return { panoUrl: opts.panoUrl, upscaled: false, note: json.reason };
      }
    } catch (e) {
      return { panoUrl: opts.panoUrl, upscaled: false, note: e instanceof Error ? e.message : '4K upscale error' };
    }
  } else if (cleanFal.length >= 20) {
    try {
      const src = await prepSource();
      const imageUrl = src.url || `data:${src.mimeType || 'image/jpeg'};base64,${src.base64}`;
      const res = await fetch('/api/fal-sync/fal-ai/aura-sr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Key ${cleanFal}` },
        body: JSON.stringify({
          image_url: imageUrl,
          upscaling_factor: 4,
          overlapping_tiles: true,
          checkpoint: 'v2',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { image?: { url?: string } };
        if (data.image?.url) {
          const healed4K = await healEquirectangularSeam(data.image.url, 4096, 2048);
          return { panoUrl: healed4K, upscaled: true, note: 'Upscaled to crisp 4K (4096×2048) via AuraSR v2' };
        }
      }
    } catch (e) {
      return { panoUrl: opts.panoUrl, upscaled: false, note: e instanceof Error ? e.message : '4K upscale error' };
    }
  }

  return { panoUrl: opts.panoUrl, upscaled: false, note: '4K upscaler unavailable.' };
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
  autoUpscale4K?: boolean;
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
          imageSize: opts.provider === 'nano-banana-pro' ? '4K' : '2K',
        }),
      });
      if (apiRes.ok && (apiRes.headers.get('content-type') ?? '').includes('application/json')) {
        const json = (await apiRes.json()) as { imageUrl?: string; providerUsed?: string; reason?: string };
        if (json.imageUrl) {
          let finalUrl = await healEquirectangularSeam(json.imageUrl, 4096, 2048);
          let upNote: string | undefined;
          if (opts.autoUpscale4K) {
            const up = await upscale360Panorama4K({ panoUrl: finalUrl, falKey: opts.falKey });
            if (up.upscaled) {
              finalUrl = up.panoUrl;
              upNote = `Generated via ${(json.providerUsed ?? 'AI').toUpperCase()} + 4K AI Super-Res (4096×2048)!`;
            }
          }
          return { panoUrl: finalUrl, providerUsed: json.providerUsed ?? 'ai', ...(upNote ? { note: upNote } : {}) };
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
            generationConfig: {
              responseModalities: ['IMAGE', 'TEXT'],
              temperature: 0.6,
              ...(model.includes('3-pro') ? { imageConfig: { imageSize: '4K' } } : {}),
            },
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
              let finalUrl = await healEquirectangularSeam(`data:${mime};base64,${inline.data}`, 4096, 2048);
              if (opts.autoUpscale4K) {
                const up = await upscale360Panorama4K({ panoUrl: finalUrl, falKey: opts.falKey });
                if (up.upscaled) finalUrl = up.panoUrl;
              }
              return { panoUrl: finalUrl, providerUsed: model.includes('3-pro') ? 'nano-banana-pro' : 'nano-banana' };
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
            let finalUrl = await healEquirectangularSeam(data.images[0].url, 4096, 2048);
            if (opts.autoUpscale4K) {
              const up = await upscale360Panorama4K({ panoUrl: finalUrl, falKey: opts.falKey });
              if (up.upscaled) finalUrl = up.panoUrl;
            }
            return { panoUrl: finalUrl, providerUsed: 'fal' };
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
    type: THREE.HalfFloatType,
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
  const exposure = Math.max(0.55, (renderer.toneMappingExposure || 0.85) * 1.08);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tCube: { value: cubeRT.texture },
      uExposure: { value: exposure },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform samplerCube tCube;
      uniform float uExposure;
      varying vec2 vUv;
      const float PI = 3.14159265359;

      vec3 acesToneMap(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      vec3 linearToSrgb(vec3 c) {
        vec3 lo = c * 12.92;
        vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
        return mix(lo, hi, step(vec3(0.0031308), c));
      }

      void main() {
        // u=0.5 faces North (-Z), u=0.75 faces East (+X), u=0.25 faces West (-X), u=0/1 faces South (+Z)
        float theta = (vUv.x - 0.5) * 2.0 * PI;
        float phi = (vUv.y - 0.5) * PI;
        vec3 dir = vec3(
          sin(theta) * cos(phi),
          sin(phi),
          -cos(theta) * cos(phi)
        );
        vec3 hdr = textureCube(tCube, dir).rgb * uExposure;
        vec3 mapped = acesToneMap(hdr);
        vec3 srgb = linearToSrgb(mapped);
        gl_FragColor = vec4(srgb, 1.0);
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

/**
 * Packages any 360° equirectangular panorama (+ optional depth map) into a 100% self-contained,
 * zero-dependency interactive HTML5 WebGL 360° Viewer file that anyone can double-click or host
 * as a browser link (works offline & on mobile/desktop Chrome, Safari, Edge).
 */
export async function buildStandalonePanoramaHtml(opts: {
  panoUrl: string;
  depthMapUrl?: string;
  title: string;
  subtitle?: string;
}): Promise<string> {
  const embedAsJpeg = async (url: string, maxW: number, quality: number): Promise<string> => {
    try {
      const img = await loadImageEl(url);
      const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth || maxW));
      const w = Math.max(64, Math.round((img.naturalWidth || maxW) * scale));
      const h = Math.max(32, Math.round((img.naturalHeight || Math.round(maxW / 2)) * scale));
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      return cv.toDataURL('image/jpeg', quality);
    } catch {
      return url;
    }
  };

  const embeddedPano = await embedAsJpeg(opts.panoUrl, 4096, 0.9);
  const embeddedDepth = opts.depthMapUrl ? await embedAsJpeg(opts.depthMapUrl, 512, 0.8) : '';
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const safeTitle = esc(opts.title || '360° Architectural Panorama');
  const safeSub = esc(opts.subtitle || 'Drag to look 360° • Scroll to zoom • Interactive WebGL Panorama');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<title>${safeTitle} — Interactive 360° Panorama</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
  html,body{width:100%;height:100dvh;overflow:hidden;background:#0a0e16;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f8fafc;user-select:none;-webkit-user-select:none;overscroll-behavior:none;touch-action:none}
  canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none}
  canvas:active{cursor:grabbing}
  .hud-top{position:fixed;top:12px;left:12px;right:12px;z-index:10;background:rgba(10,14,22,0.72);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(10px);padding:9px 12px;border-radius:12px;max-width:420px;pointer-events:none}
  .hud-title{font-size:12px;font-weight:700;letter-spacing:0.11em;text-transform:uppercase;color:#f5ead6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hud-sub{font-size:10.5px;color:rgba(248,250,252,0.72);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hud-bar{position:fixed;bottom:calc(14px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);z-index:10;display:flex;align-items:center;gap:6px;background:rgba(10,14,22,0.82);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(10px);padding:6px 10px;border-radius:999px;max-width:calc(100vw - 16px)}
  .btn{background:rgba(255,255,255,0.1);color:#f8fafc;border:1px solid rgba(255,255,255,0.18);border-radius:999px;padding:6px 11px;min-height:32px;font-size:11px;font-weight:600;letter-spacing:0.05em;cursor:pointer;transition:background .15s;white-space:nowrap}
  .btn:hover{background:rgba(199,173,132,0.35);border-color:#c7ad84}
  .btn.active{background:#8c7758;border-color:#c7ad84;color:#fff}
  .btn.icon{padding:6px 10px;min-width:32px}
  .hint{font-size:10px;color:rgba(248,250,252,0.62);padding:0 6px;white-space:nowrap}
  @media(max-width:720px){.hint{display:none}}
</style>
</head>
<body>
<canvas id="gl"></canvas>
<div class="hud-top">
  <div class="hud-title">${safeTitle}</div>
  <div class="hud-sub">${safeSub}</div>
</div>
<div class="hud-bar">
  <button id="btnZoomOut" class="btn icon" type="button" aria-label="Zoom out">−</button>
  <button id="btnZoomIn" class="btn icon" type="button" aria-label="Zoom in">+</button>
  <button id="btnGyro" class="btn" type="button" style="display:none">Gyro</button>
  <button id="btnSpin" class="btn active" type="button">Spin: ON</button>
  <button id="btnReset" class="btn" type="button">Reset</button>
  <button id="btnFs" class="btn" type="button">Fullscreen</button>
  <span class="hint">Drag 360° • Pinch / Scroll Zoom • F Fullscreen</span>
</div>
<script>
(function(){
  var PANO_SRC = ${JSON.stringify(embeddedPano)};
  var DEPTH_SRC = ${JSON.stringify(embeddedDepth)};
  var isTouch = window.innerWidth < 900 || (navigator.maxTouchPoints || 0) > 0;
  var canvas = document.getElementById('gl');
  var gl = canvas.getContext('webgl', { antialias: !isTouch, alpha: false }) || canvas.getContext('experimental-webgl');
  if (!gl) { document.body.innerHTML = '<img src="' + PANO_SRC + '" style="width:100%;height:100%;object-fit:contain" />'; return; }

  var vsSrc = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  var fsSrc = [
    'precision highp float;',
    'uniform sampler2D uPano;',
    'uniform sampler2D uDepth;',
    'uniform float uHasDepth;',
    'uniform vec2 uRes;',
    'uniform float uYaw;',
    'uniform float uPitch;',
    'uniform float uFov;',
    'uniform vec2 uLean;',
    'varying vec2 vUv;',
    'const float PI = 3.14159265359;',
    'vec2 dirToUv(vec3 d){',
    '  float lon = atan(d.x, -d.z);',
    '  float lat = asin(clamp(d.y, -1.0, 1.0));',
    '  return vec2(fract(lon / (2.0 * PI) + 0.5), 0.5 - lat / PI);',
    '}',
    'void main(){',
    '  vec2 ndc = vUv * 2.0 - 1.0;',
    '  float aspect = uRes.x / max(1.0, uRes.y);',
    '  float tanHalf = tan(radians(uFov) * 0.5);',
    '  vec3 ray = normalize(vec3(ndc.x * aspect * tanHalf, ndc.y * tanHalf, -1.0));',
    '  float cp = cos(uPitch), sp = sin(uPitch);',
    '  ray = vec3(ray.x, ray.y * cp - ray.z * sp, ray.y * sp + ray.z * cp);',
    '  float cy = cos(uYaw), sy = sin(uYaw);',
    '  ray = vec3(ray.x * cy + ray.z * sy, ray.y, -ray.x * sy + ray.z * cy);',
    '  vec2 uv = dirToUv(ray);',
    '  if (uHasDepth > 0.5) {',
    '    float d = texture2D(uDepth, uv).r;',
    '    vec2 shift = uLean * (d - 0.35) * 0.018;',
    '    uv = vec2(fract(uv.x + shift.x), clamp(uv.y + shift.y, 0.002, 0.998));',
    '  }',
    '  gl_FragColor = texture2D(uPano, uv);',
    '}'
  ].join('\\n');

  function compile(type, src){
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s;
  }
  var prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog); gl.useProgram(prog);

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
  var locPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(locPos);
  gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

  function loadTex(unit, src, cb){
    var tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20,24,32,255]));
    if (!src) return tex;
    var img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = function(){
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (cb) cb();
    };
    img.src = src;
    return tex;
  }

  var hasDepth = 0.0;
  loadTex(0, PANO_SRC);
  if (!isTouch) loadTex(1, DEPTH_SRC, function(){ hasDepth = 1.0; });
  gl.uniform1i(gl.getUniformLocation(prog, 'uPano'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'uDepth'), 1);

  var uRes = gl.getUniformLocation(prog, 'uRes');
  var uYaw = gl.getUniformLocation(prog, 'uYaw');
  var uPitch = gl.getUniformLocation(prog, 'uPitch');
  var uFov = gl.getUniformLocation(prog, 'uFov');
  var uLean = gl.getUniformLocation(prog, 'uLean');
  var uHasDepth = gl.getUniformLocation(prog, 'uHasDepth');

  var yaw = 0, targetYaw = 0, pitch = 0.02, targetPitch = 0.02, fov = 74, targetFov = 74;
  var velYaw = 0, velPitch = 0;
  var leanX = 0, leanY = 0, targetLeanX = 0, targetLeanY = 0;
  var autoSpin = true, gyroOn = false, gBaseA = null, gBaseB = null;
  var ptrs = {};
  var lastPinch = null;
  var lastW = 0, lastH = 0;

  function drawNow(){
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uYaw, yaw);
    gl.uniform1f(uPitch, pitch);
    gl.uniform1f(uFov, fov);
    gl.uniform2f(uLean, leanX, leanY);
    gl.uniform1f(uHasDepth, hasDepth);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function resize(){
    var dpr = Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2);
    var nw = Math.max(1, Math.floor(window.innerWidth * dpr));
    var nh = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (Math.abs(nw - lastW) < 2 && Math.abs(nh - lastH) < 2) return;
    lastW = nw; lastH = nh;
    canvas.width = nw; canvas.height = nh;
    gl.viewport(0, 0, nw, nh);
    drawNow();
  }
  window.addEventListener('resize', resize); resize();

  function pinchDist(){
    var ks = Object.keys(ptrs);
    if (ks.length < 2) return null;
    var a = ptrs[ks[0]], b = ptrs[ks[1]];
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  canvas.addEventListener('pointerdown', function(e){
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    velYaw = 0; velPitch = 0;
    lastPinch = pinchDist();
    try { canvas.setPointerCapture(e.pointerId); } catch(err){}
  });
  function ptrEnd(e){ delete ptrs[e.pointerId]; lastPinch = pinchDist(); }
  canvas.addEventListener('pointerup', ptrEnd);
  canvas.addEventListener('pointercancel', ptrEnd);
  canvas.addEventListener('pointermove', function(e){
    if (e.pointerType === 'mouse' && Object.keys(ptrs).length === 0) {
      targetLeanX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      targetLeanY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      return;
    }
    var prevP = ptrs[e.pointerId];
    if (!prevP) return;
    var dx = e.clientX - prevP.x, dy = e.clientY - prevP.y;
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (Object.keys(ptrs).length >= 2) {
      var d = pinchDist();
      if (d !== null && lastPinch !== null) targetFov = Math.max(36, Math.min(104, targetFov + (lastPinch - d) * 0.14));
      lastPinch = d;
      return;
    }
    var sens = e.pointerType === 'touch' ? 0.0054 : 0.0046;
    var dyaw = -dx * sens, dpitch = dy * (sens * 0.82);
    targetYaw += dyaw;
    targetPitch = Math.max(-1.42, Math.min(1.42, targetPitch + dpitch));
    velYaw = dyaw * 0.85; velPitch = dpitch * 0.85;
  });
  canvas.addEventListener('wheel', function(e){
    e.preventDefault();
    targetFov = Math.max(36, Math.min(104, targetFov + e.deltaY * 0.04));
  }, { passive: false });

  window.addEventListener('deviceorientation', function(e){
    if (!gyroOn || e.alpha == null || e.beta == null) { gBaseA = null; gBaseB = null; return; }
    if (gBaseA === null) gBaseA = e.alpha;
    if (gBaseB === null) gBaseB = e.beta;
    var da = e.alpha - gBaseA; while (da > 180) da -= 360; while (da < -180) da += 360;
    targetYaw = -(da * Math.PI) / 180;
    targetPitch = Math.max(-1.2, Math.min(1.2, ((e.beta - gBaseB) * Math.PI) / 180));
  });

  var btnGyro = document.getElementById('btnGyro');
  if (isTouch && typeof DeviceOrientationEvent !== 'undefined') {
    btnGyro.style.display = 'inline-block';
    btnGyro.onclick = function(){
      if (gyroOn) { gyroOn = false; btnGyro.classList.remove('active'); btnGyro.textContent = 'Gyro'; return; }
      var enable = function(){ gyroOn = true; autoSpin = false; btnSpin.classList.remove('active'); btnSpin.textContent = 'Spin: OFF'; btnGyro.classList.add('active'); btnGyro.textContent = 'Gyro ON'; };
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        DeviceOrientationEvent.requestPermission().then(function(r){ if (r === 'granted') enable(); }).catch(function(){});
      } else { enable(); }
    };
  }
  document.getElementById('btnZoomOut').onclick = function(){ targetFov = Math.min(102, targetFov + 10); };
  document.getElementById('btnZoomIn').onclick = function(){ targetFov = Math.max(36, targetFov - 10); };

  var btnSpin = document.getElementById('btnSpin');
  btnSpin.onclick = function(){
    gyroOn = false; btnGyro.classList.remove('active'); btnGyro.textContent = 'Gyro';
    autoSpin = !autoSpin;
    btnSpin.textContent = autoSpin ? 'Spin: ON' : 'Spin: OFF';
    btnSpin.classList.toggle('active', autoSpin);
  };
  document.getElementById('btnReset').onclick = function(){ gyroOn = false; targetYaw = 0; targetPitch = 0.02; targetFov = 74; };
  function toggleFs(){
    if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    else document.exitFullscreen && document.exitFullscreen();
  }
  var btnFs = document.getElementById('btnFs');
  if (!document.documentElement.requestFullscreen) btnFs.style.display = 'none';
  btnFs.onclick = toggleFs;
  window.addEventListener('keydown', function(e){ if (e.key.toLowerCase() === 'f') toggleFs(); });

  var prev = performance.now();
  function frame(now){
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    var active = Object.keys(ptrs).length > 0;
    if (!active && !gyroOn) {
      if (Math.abs(velYaw) > 0.0001 || Math.abs(velPitch) > 0.0001) {
        targetYaw += velYaw;
        targetPitch = Math.max(-1.42, Math.min(1.42, targetPitch + velPitch));
        var decay = Math.pow(0.06, dt);
        velYaw *= decay; velPitch *= decay;
      } else if (autoSpin) {
        targetYaw += dt * 0.12;
      }
    }
    yaw += (targetYaw - yaw) * Math.min(1, dt * 11);
    pitch += (targetPitch - pitch) * Math.min(1, dt * 11);
    fov += (targetFov - fov) * Math.min(1, dt * 9);
    leanX += (targetLeanX - leanX) * Math.min(1, dt * 5);
    leanY += (targetLeanY - leanY) * Math.min(1, dt * 5);
    drawNow();
  }
  requestAnimationFrame(frame);
})();
</script>
</body>
</html>`;
}
