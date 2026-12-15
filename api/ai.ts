export const maxDuration = 60;

type ServerEnv = Record<string, string | undefined>;

function getServerEnv(): ServerEnv {
  return (globalThis as { process?: { env?: ServerEnv } }).process?.env ?? {};
}

function cleanKey(raw: string | undefined): string {
  return (raw ?? '').replace(/[\r\n\s]+/g, '').trim();
}

function redactSecret(msg: string, secret: string): string {
  if (!secret || secret.length < 6) return msg;
  let out = msg.split(secret).join('[REDACTED]');
  out = out.replace(/Key\s+[^\s"']+/gi, 'Key [REDACTED]');
  return out;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function isValidFalKeyFormat(key: string): boolean {
  return key.length >= 20 && (key.startsWith('fal_') || key.includes(':'));
}

async function uploadBase64ToFalCdn(
  base64: string,
  mimeType: string,
  falKey: string,
  prefix = 'archplan_media',
): Promise<string | null> {
  try {
    const ext = mimeType.includes('png') ? 'png' : 'jpg';
    const initRes = await fetch('https://rest.alpha.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${falKey}`,
      },
      body: JSON.stringify({
        file_name: `${prefix}_${Date.now()}.${ext}`,
        content_type: mimeType || 'image/jpeg',
      }),
    });
    if (!initRes.ok) return null;
    const { upload_url, file_url } = (await initRes.json()) as { upload_url?: string; file_url?: string };
    if (!upload_url || !file_url) return null;
    const binaryStr = atob(base64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
    const putRes = await fetch(upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType || 'image/jpeg' },
      body: bytes,
    });
    return putRes.ok ? file_url : null;
  } catch {
    return null;
  }
}

export async function GET(): Promise<Response> {
  const env = getServerEnv();
  const geminiKey = cleanKey(env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || env.GOOGLE_API_KEY);
  const falKey = cleanKey(env.FAL_KEY || env.FAL_API_KEY || env.VITE_FAL_API_KEY);
  return jsonResponse({
    ok: true,
    geminiConfigured: Boolean(geminiKey),
    falConfigured: Boolean(falKey),
    falKeyFormatValid: isValidFalKeyFormat(falKey),
  });
}

export async function POST(req: Request): Promise<Response> {
  const env = getServerEnv();
  const geminiKey = cleanKey(env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || env.GOOGLE_API_KEY);
  const falKey = cleanKey(env.FAL_KEY || env.FAL_API_KEY || env.VITE_FAL_API_KEY);

  try {
    const body = (await req.json()) as {
      action?: string;
      provider?: 'auto' | 'nano-banana' | 'nano-banana-pro' | 'gemini' | 'fal' | 'demo';
      prompt?: string;
      referenceBase64?: string;
      mimeType?: string;
      referenceUrl?: string;
      endReferenceBase64?: string;
      endMimeType?: string;
      endReferenceUrl?: string;
      durationSec?: number;
      aspectRatio?: string;
      resolution?: string;
      imageSize?: '1K' | '2K' | '4K';
      statusUrl?: string;
      responseUrl?: string;
    };

    const provider = body.provider ?? 'auto';
    const reasons: string[] = [];

    if (body.action === 'host-pano') {
      if (!falKey || !isValidFalKeyFormat(falKey)) {
        return jsonResponse({ fallback: true, reason: 'FAL_KEY not configured for cloud panorama hosting.' });
      }
      if (!body.referenceBase64) {
        return jsonResponse({ fallback: true, reason: 'Missing panorama image data.' }, 400);
      }
      const hosted = await uploadBase64ToFalCdn(
        body.referenceBase64,
        body.mimeType || 'image/jpeg',
        falKey,
        'archplan_360',
      );
      if (hosted) return jsonResponse({ url: hosted });
      return jsonResponse({ fallback: true, reason: 'Could not upload panorama to cloud CDN.' });
    }

    if (body.action === 'upscale-pano') {
      if (!falKey || !isValidFalKeyFormat(falKey)) {
        return jsonResponse({ fallback: true, reason: 'FAL_KEY not configured for 4K AI super-resolution upscaling.' });
      }
      let srcUrl = body.referenceUrl && /^https?:\/\//i.test(body.referenceUrl) ? body.referenceUrl : '';
      if (!srcUrl && body.referenceBase64) {
        srcUrl =
          (await uploadBase64ToFalCdn(body.referenceBase64, body.mimeType || 'image/jpeg', falKey, 'pano_src')) ||
          `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`;
      }
      if (!srcUrl) {
        return jsonResponse({ fallback: true, reason: 'Missing panorama image to upscale.' }, 400);
      }

      const upscalers: Array<{ model: string; payload: Record<string, unknown> }> = [
        {
          model: 'fal-ai/aura-sr',
          payload: {
            image_url: srcUrl,
            upscaling_factor: 4,
            overlapping_tiles: true,
            checkpoint: 'v2',
          },
        },
        {
          model: 'fal-ai/esrgan',
          payload: {
            image_url: srcUrl,
            scale: 4,
            model: 'RealESRGAN_x4plus',
            output_format: 'jpeg',
          },
        },
      ];

      let lastErr = '';
      for (const up of upscalers) {
        try {
          const res = await fetch(`https://fal.run/${up.model}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Key ${falKey}` },
            body: JSON.stringify(up.payload),
          });
          if (res.ok) {
            const data = (await res.json()) as { image?: { url?: string }; images?: { url?: string }[] };
            const outUrl = data.image?.url || data.images?.[0]?.url;
            if (outUrl) {
              return jsonResponse({ imageUrl: outUrl, providerUsed: up.model });
            }
          } else {
            const errTxt = (await res.text().catch(() => '')).slice(0, 140);
            lastErr = redactSecret(`${up.model} HTTP ${res.status}${errTxt ? `: ${errTxt}` : ''}`, falKey);
            if (res.status === 401 || res.status === 402 || res.status === 403) break;
          }
        } catch (e) {
          lastErr = redactSecret(`${up.model} error: ${e instanceof Error ? e.message : String(e)}`, falKey);
        }
      }
      return jsonResponse({ fallback: true, reason: lastErr || '4K AI upscaler unavailable.' });
    }

    if (body.action === 'estimate-depth') {
      if (!falKey || !isValidFalKeyFormat(falKey)) {
        return jsonResponse({ fallback: true, reason: 'FAL_KEY not configured for cloud Depth Anything V2.' });
      }
      if (!body.referenceBase64) {
        return jsonResponse({ fallback: true, reason: 'Missing image for depth estimation.' });
      }
      try {
        const depthRes = await fetch('https://fal.run/fal-ai/image-preprocessors/depth-anything/v2', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Key ${falKey}` },
          body: JSON.stringify({
            image_url: `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`,
          }),
        });
        if (depthRes.ok) {
          const data = (await depthRes.json()) as { image?: { url?: string } };
          if (data.image?.url) {
            return jsonResponse({ depthUrl: data.image.url, providerUsed: 'fal-depth-v2' });
          }
        }
      } catch {
        // graceful fallback to client-side architectural depth heuristic
      }
      return jsonResponse({ fallback: true, reason: 'Depth Anything V2 unavailable; using instant architectural depth map.' });
    }

    if (body.action === 'video-submit') {
      if (!falKey) {
        return jsonResponse({
          fallback: true,
          reason: 'Server FAL_KEY is not configured in Vercel Environment Variables (or enter your Fal.ai key in the Key icon).',
        });
      }
      if (!isValidFalKeyFormat(falKey)) {
        return jsonResponse({
          fallback: true,
          reason: 'Vercel FAL_KEY has an invalid format — create a key at fal.ai/dashboard/keys and paste the full key.',
        });
      }
      // Upload base64 frames to Fal CDN first so every video model receives crisp public HTTPS URLs (never chokes on 2MB data URIs!)
      let startUri =
        body.referenceUrl && /^https?:\/\//i.test(body.referenceUrl) ? body.referenceUrl : '';
      if (!startUri && body.referenceBase64) {
        startUri =
          (await uploadBase64ToFalCdn(body.referenceBase64, body.mimeType || 'image/jpeg', falKey, 'video_start')) ||
          `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`;
      }
      if (!body.prompt || !startUri) {
        return jsonResponse({ fallback: true, reason: 'Missing start image or prompt for AI video generation.' });
      }
      let tailUri =
        body.endReferenceUrl && /^https?:\/\//i.test(body.endReferenceUrl) ? body.endReferenceUrl : undefined;
      if (!tailUri && body.endReferenceBase64) {
        tailUri =
          (await uploadBase64ToFalCdn(body.endReferenceBase64, body.endMimeType || 'image/jpeg', falKey, 'video_end')) ||
          `data:${body.endMimeType || 'image/jpeg'};base64,${body.endReferenceBase64}`;
      }

      const durNum = body.durationSec ?? 5;
      const veoDuration = durNum <= 4 ? '4s' : durNum <= 6 ? '6s' : '8s';
      const veoAspect = body.aspectRatio === '9:16' ? '9:16' : body.aspectRatio === '16:9' ? '16:9' : 'auto';
      const veoRes = body.resolution === '1080p' ? '1080p' : '720p';
      const klingDuration = durNum >= 8 ? '10' : '5';

      // Fastest & highest-realism Start→End video pipeline: Google Veo 3.1 Fast first, then Kling 2.1 Pro!
      const queueCandidates: Array<{ model: string; label: string; payload: Record<string, unknown> }> = tailUri
        ? [
            {
              model: 'fal-ai/veo3.1/fast/first-last-frame-to-video',
              label: 'Google Veo 3.1 Fast (Start → End)',
              payload: {
                prompt: body.prompt,
                first_frame_url: startUri,
                last_frame_url: tailUri,
                duration: veoDuration,
                aspect_ratio: veoAspect,
                resolution: veoRes,
                generate_audio: false,
              },
            },
            {
              model: 'fal-ai/kling-video/v2.1/pro/image-to-video',
              label: 'Kling 2.1 Pro (Start → End)',
              payload: {
                prompt: body.prompt,
                image_url: startUri,
                tail_image_url: tailUri,
                duration: klingDuration,
                cfg_scale: 0.5,
              },
            },
            {
              model: 'fal-ai/kling-video/v2.1/standard/image-to-video',
              label: 'Kling 2.1 Standard',
              payload: {
                prompt: body.prompt,
                image_url: startUri,
                duration: klingDuration,
                cfg_scale: 0.5,
              },
            },
          ]
        : [
            {
              model: 'fal-ai/veo3.1/fast/image-to-video',
              label: 'Google Veo 3.1 Fast',
              payload: {
                prompt: body.prompt,
                image_url: startUri,
                duration: veoDuration,
                aspect_ratio: veoAspect,
                resolution: veoRes,
                generate_audio: false,
              },
            },
            {
              model: 'fal-ai/kling-video/v2.1/standard/image-to-video',
              label: 'Kling 2.1 Standard',
              payload: {
                prompt: body.prompt,
                image_url: startUri,
                duration: klingDuration,
                cfg_scale: 0.5,
              },
            },
          ];

      let lastStatus = 500;
      let lastErrTxt = '';
      for (const candidate of queueCandidates) {
        const res = await fetch(`https://queue.fal.run/${candidate.model}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Key ${falKey}` },
          body: JSON.stringify(candidate.payload),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            request_id?: string;
            status_url?: string;
            response_url?: string;
            video?: { url?: string };
          };
          if (data.video?.url) {
            return jsonResponse({
              status: 'COMPLETED',
              videoUrl: data.video.url,
              providerUsed: 'fal',
              model: candidate.model,
              modelLabel: candidate.label,
            });
          }
          if (data.request_id || data.status_url) {
            return jsonResponse({
              status: 'IN_QUEUE',
              requestId: data.request_id,
              statusUrl: data.status_url || `https://queue.fal.run/${candidate.model}/requests/${data.request_id}/status`,
              responseUrl: data.response_url || `https://queue.fal.run/${candidate.model}/requests/${data.request_id}`,
              model: candidate.model,
              modelLabel: candidate.label,
            });
          }
        } else {
          lastStatus = res.status;
          lastErrTxt = (await res.text().catch(() => '')).slice(0, 180);
          if (res.status === 401 || res.status === 402 || res.status === 403) break;
        }
      }
      return jsonResponse({
        fallback: true,
        reason: redactSecret(`Fal.ai video submit returned HTTP ${lastStatus}${lastErrTxt ? `: ${lastErrTxt}` : ''}`, falKey),
      });
    }

    if (body.action === 'video-status') {
      if (!falKey) {
        return jsonResponse({ status: 'FAILED', reason: 'Server FAL_KEY is not configured.' });
      }
      const statusUrl = body.statusUrl ?? '';
      const responseUrl = body.responseUrl ?? '';
      if (!statusUrl.startsWith('https://queue.fal.run/') || !responseUrl.startsWith('https://queue.fal.run/')) {
        return jsonResponse({ status: 'FAILED', reason: 'Invalid Fal queue status URL.' }, 400);
      }
      const stRes = await fetch(statusUrl, {
        headers: { Authorization: `Key ${falKey}` },
      });
      if (!stRes.ok) {
        const errTxt = (await stRes.text().catch(() => '')).slice(0, 160);
        return jsonResponse({
          status: 'FAILED',
          reason: redactSecret(`Fal queue status HTTP ${stRes.status}${errTxt ? `: ${errTxt}` : ''}`, falKey),
        });
      }
      const st = (await stRes.json()) as { status?: string; queue_position?: number; error?: string };
      if (st.status === 'FAILED') {
        return jsonResponse({ status: 'FAILED', reason: st.error || 'Fal.ai video generation failed.' });
      }
      if (st.status === 'COMPLETED') {
        const outRes = await fetch(responseUrl, {
          headers: { Authorization: `Key ${falKey}` },
        });
        if (!outRes.ok) {
          const errTxt = (await outRes.text().catch(() => '')).slice(0, 160);
          return jsonResponse({
            status: 'FAILED',
            reason: redactSecret(`Fal video fetch HTTP ${outRes.status}${errTxt ? `: ${errTxt}` : ''}`, falKey),
          });
        }
        const out = (await outRes.json()) as {
          video?: { url?: string };
          data?: { video?: { url?: string } };
          video_url?: string;
        };
        const finalVideoUrl = out.video?.url || out.data?.video?.url || out.video_url;
        if (finalVideoUrl) {
          return jsonResponse({ status: 'COMPLETED', videoUrl: finalVideoUrl, providerUsed: 'fal' });
        }
        return jsonResponse({ status: 'FAILED', reason: 'Fal.ai completed but returned no video URL.' });
      }
      return jsonResponse({
        status: st.status || 'IN_PROGRESS',
        queuePosition: st.queue_position,
      });
    }

    if (body.action === 'render-video') {
      if (!falKey) {
        return jsonResponse({
          fallback: true,
          reason: 'Server FAL_KEY is not configured in Vercel Environment Variables (or enter your Fal.ai key in the Key icon).',
        });
      }
      if (!isValidFalKeyFormat(falKey)) {
        return jsonResponse({
          fallback: true,
          reason: 'Vercel FAL_KEY has an invalid format — create a key with "+ Add key" at fal.ai/dashboard/keys and paste the full single-line key.',
        });
      }
      if (!body.prompt || !body.referenceBase64) {
        return jsonResponse({ fallback: true, reason: 'Missing start image or prompt for AI video generation.' });
      }
      const klingDuration = (body.durationSec ?? 5) >= 8 ? '10' : '5';
      const startUri = `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`;
      const tailUri = body.endReferenceBase64
        ? `data:${body.endMimeType || 'image/jpeg'};base64,${body.endReferenceBase64}`
        : undefined;
      // Use Kling Pro when a Start + End keyframe pair is provided (supports tail_image_url), falling back cleanly to Standard!
      const videoCandidates: Array<{ url: string; payload: Record<string, unknown> }> = tailUri
        ? [
            {
              url: 'https://fal.run/fal-ai/kling-video/v1.6/pro/image-to-video',
              payload: {
                prompt: body.prompt,
                image_url: startUri,
                tail_image_url: tailUri,
                duration: klingDuration,
                aspect_ratio: body.aspectRatio || '16:9',
              },
            },
            {
              url: 'https://fal.run/fal-ai/kling-video/v1.6/standard/image-to-video',
              payload: {
                prompt: body.prompt,
                image_url: startUri,
                duration: klingDuration,
                aspect_ratio: body.aspectRatio || '16:9',
              },
            },
          ]
        : [
            {
              url: 'https://fal.run/fal-ai/kling-video/v1.6/standard/image-to-video',
              payload: {
                prompt: body.prompt,
                image_url: startUri,
                duration: klingDuration,
                aspect_ratio: body.aspectRatio || '16:9',
              },
            },
          ];

      let lastStatus = 500;
      let lastErrTxt = '';
      for (const candidate of videoCandidates) {
        const res = await fetch(candidate.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Key ${falKey}` },
          body: JSON.stringify(candidate.payload),
        });
        if (res.ok) {
          const data = (await res.json()) as { video?: { url?: string } };
          if (data.video?.url) {
            return jsonResponse({ videoUrl: data.video.url, providerUsed: 'fal' });
          }
        } else {
          lastStatus = res.status;
          lastErrTxt = (await res.text().catch(() => '')).slice(0, 180);
          if (res.status === 401 || res.status === 402 || res.status === 403) break;
        }
      }
      return jsonResponse({
        fallback: true,
        reason: redactSecret(`Fal.ai video returned HTTP ${lastStatus}${lastErrTxt ? `: ${lastErrTxt}` : ''}`, falKey),
      });
    }

    if (body.action === 'render-image' && body.prompt) {
      const wantsGemini =
        provider === 'nano-banana' ||
        provider === 'nano-banana-pro' ||
        provider === 'gemini' ||
        provider === 'auto';

      // 1. Google Gemini Native Image Generation (Nano Banana 2.5 / Nano Banana 3 Pro — single crisp color plate, higher photographic synthesis freedom!)
      if (wantsGemini && geminiKey) {
        const modelOrder =
          provider === 'nano-banana-pro'
            ? ['gemini-3-pro-image-preview', 'gemini-2.5-flash-image']
            : ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview'];

        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
        if (body.referenceBase64) {
          parts.push({ inlineData: { mimeType: body.mimeType || 'image/jpeg', data: body.referenceBase64 } });
        }
        parts.push({ text: body.prompt });

        for (const model of modelOrder) {
          try {
            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
                body: JSON.stringify({
                  contents: [{ parts }],
                  generationConfig: {
                    responseModalities: ['IMAGE', 'TEXT'],
                    temperature: 0.58,
                    ...(model.includes('3-pro') && body.imageSize
                      ? { imageConfig: { imageSize: body.imageSize } }
                      : {}),
                  },
                }),
              },
            );
            if (res.ok) {
              const json = (await res.json()) as {
                candidates?: {
                  content?: {
                    parts?: {
                      inlineData?: { data: string; mimeType: string };
                      inline_data?: { data: string; mime_type: string };
                    }[];
                  };
                }[];
              };
              for (const part of json.candidates?.[0]?.content?.parts ?? []) {
                const inline = part.inlineData ?? part.inline_data;
                if (inline?.data) {
                  const mime = ('mimeType' in inline ? inline.mimeType : inline.mime_type) ?? 'image/png';
                  return jsonResponse({
                    imageUrl: `data:${mime};base64,${inline.data}`,
                    providerUsed: model.includes('3-pro') ? 'nano-banana-pro' : 'nano-banana',
                  });
                }
              }
              reasons.push(`${model} returned no image data`);
            } else {
              const errTxt = (await res.text().catch(() => '')).slice(0, 180);
              reasons.push(redactSecret(`${model} HTTP ${res.status}${errTxt ? ` (${errTxt})` : ''}`, geminiKey));
            }
          } catch (e) {
            reasons.push(redactSecret(`${model} error: ${e instanceof Error ? e.message : String(e)}`, geminiKey));
          }
        }
      } else if (wantsGemini && !geminiKey) {
        reasons.push('GEMINI_API_KEY is not set in Vercel Environment Variables');
      }

      // 2. Fal.ai FLUX.1 Kontext Pro (1:1 Geometry-Locked Photoreal Architectural Re-Photography) + Flux Dev fallback
      const wantsFal = provider === 'fal' || provider === 'auto';
      if (wantsFal && falKey && body.referenceBase64) {
        if (!isValidFalKeyFormat(falKey)) {
          reasons.push(
            'Vercel FAL_KEY has an invalid format — click "+ Add key" at fal.ai/dashboard/keys, copy the full single-line key from the popup, paste it into Vercel Settings → Environment Variables, and redeploy',
          );
        } else {
          const falHeaders = { 'Content-Type': 'application/json', Authorization: `Key ${falKey}` };
          const dataUri = `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`;

          // 2a. Primary: FLUX.1 Kontext MAX — flagship highest-fidelity 1:1 pixel-locked DSLR architectural photography!
          const validRatios = new Set(['21:9', '16:9', '4:3', '3:2', '1:1', '2:3', '3:4', '9:16', '9:21']);
          const aspectRatio = body.aspectRatio && validRatios.has(body.aspectRatio) ? body.aspectRatio : undefined;
          for (const falModel of ['fal-ai/flux-pro/kontext/max', 'fal-ai/flux-pro/kontext']) {
            try {
              const kontextRes = await fetch(`https://fal.run/${falModel}`, {
                method: 'POST',
                headers: falHeaders,
                body: JSON.stringify({
                  prompt: body.prompt,
                  image_url: dataUri,
                  guidance_scale: 3.8,
                  output_format: 'png',
                  ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
                }),
              });
              if (kontextRes.ok) {
                const data = (await kontextRes.json()) as { images?: { url: string }[] };
                if (data.images?.[0]?.url) {
                  return jsonResponse({ imageUrl: data.images[0].url, providerUsed: 'fal' });
                }
              } else {
                const errTxt = (await kontextRes.text().catch(() => '')).slice(0, 180);
                reasons.push(redactSecret(`${falModel} HTTP ${kontextRes.status}${errTxt ? ` (${errTxt})` : ''}`, falKey));
                if (kontextRes.status === 401 || kontextRes.status === 402 || kontextRes.status === 403) break;
              }
            } catch (e) {
              reasons.push(redactSecret(`${falModel} error: ${e instanceof Error ? e.message : String(e)}`, falKey));
            }
          }

          // 2b. Fallback: FLUX.1 Dev image-to-image (skip if auth/billing failure 401/402/403)
          const isAuthOrBillingErr = reasons.some((r) => /HTTP (401|402|403)/.test(r));
          if (!isAuthOrBillingErr) {
            try {
              const falRes = await fetch('https://fal.run/fal-ai/flux/dev/image-to-image', {
                method: 'POST',
                headers: falHeaders,
                body: JSON.stringify({
                  image_url: dataUri,
                  prompt: body.prompt,
                  strength: 0.68,
                  guidance_scale: 3.8,
                  num_inference_steps: 28,
                  output_format: 'jpeg',
                }),
              });
              if (falRes.ok) {
                const data = (await falRes.json()) as { images?: { url: string }[] };
                if (data.images?.[0]?.url) {
                  return jsonResponse({ imageUrl: data.images[0].url, providerUsed: 'fal' });
                }
              } else {
                const errTxt = (await falRes.text().catch(() => '')).slice(0, 180);
                reasons.push(redactSecret(`Fal Flux-Dev HTTP ${falRes.status}${errTxt ? ` (${errTxt})` : ''}`, falKey));
              }
            } catch (e) {
              reasons.push(redactSecret(`Fal Flux-Dev error: ${e instanceof Error ? e.message : String(e)}`, falKey));
            }
          }
        }
      } else if (provider === 'fal' && !falKey) {
        reasons.push('FAL_KEY is not set in Vercel Environment Variables');
      }
    }

    return jsonResponse({
      fallback: true,
      reason: reasons.length > 0 ? reasons.join(' · ') : 'No AI provider key configured on Vercel server.',
    });
  } catch (err) {
    return jsonResponse(
      { fallback: true, reason: err instanceof Error ? err.message : 'Server AI error' },
      500,
    );
  }
}
