export const maxDuration = 60;

type ServerEnv = Record<string, string | undefined>;

function getServerEnv(): ServerEnv {
  return (globalThis as { process?: { env?: ServerEnv } }).process?.env ?? {};
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function GET(): Promise<Response> {
  const env = getServerEnv();
  const geminiConfigured = Boolean(env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || env.GOOGLE_API_KEY);
  const falConfigured = Boolean(env.FAL_KEY || env.FAL_API_KEY || env.VITE_FAL_API_KEY);
  return jsonResponse({ ok: true, geminiConfigured, falConfigured });
}

export async function POST(req: Request): Promise<Response> {
  const env = getServerEnv();
  const geminiKey = (env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || env.GOOGLE_API_KEY || '').trim();
  const falKey = (env.FAL_KEY || env.FAL_API_KEY || env.VITE_FAL_API_KEY || '').trim();

  try {
    const body = (await req.json()) as {
      action?: string;
      provider?: 'auto' | 'nano-banana' | 'nano-banana-pro' | 'gemini' | 'fal' | 'demo';
      prompt?: string;
      referenceBase64?: string;
      mimeType?: string;
      normalBase64?: string;
      normalMimeType?: string;
      aspectRatio?: string;
    };

    const provider = body.provider ?? 'auto';
    const reasons: string[] = [];

    if (body.action === 'render-video') {
      if (!falKey) {
        return jsonResponse({
          fallback: true,
          reason: 'Server FAL_KEY is not configured in Vercel Environment Variables (or enter your Fal.ai key in the Key icon).',
        });
      }
      if (!body.prompt || !body.referenceBase64) {
        return jsonResponse({ fallback: true, reason: 'Missing start image or prompt for AI video generation.' });
      }
      const res = await fetch('https://fal.run/fal-ai/kling-video/v1.6/standard/image-to-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Key ${falKey}` },
        body: JSON.stringify({
          prompt: body.prompt,
          image_url: `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`,
          duration: '5',
          aspect_ratio: body.aspectRatio || '16:9',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { video?: { url?: string } };
        if (data.video?.url) {
          return jsonResponse({ videoUrl: data.video.url, providerUsed: 'fal' });
        }
      }
      const errTxt = (await res.text().catch(() => '')).slice(0, 180);
      return jsonResponse({ fallback: true, reason: `Fal.ai video returned HTTP ${res.status}${errTxt ? `: ${errTxt}` : ''}` });
    }

    if (body.action === 'render-image' && body.prompt) {
      const wantsGemini =
        provider === 'nano-banana' ||
        provider === 'nano-banana-pro' ||
        provider === 'gemini' ||
        provider === 'auto';

      // 1. Google Gemini Native Image Generation (Nano Banana 2.5 / Nano Banana 3 Pro)
      if (wantsGemini && geminiKey) {
        const modelOrder =
          provider === 'nano-banana-pro'
            ? ['gemini-3-pro-image-preview', 'gemini-2.5-flash-image']
            : ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview'];

        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
        if (body.referenceBase64) {
          parts.push({ inlineData: { mimeType: body.mimeType || 'image/jpeg', data: body.referenceBase64 } });
        }
        if (body.normalBase64) {
          parts.push({ inlineData: { mimeType: body.normalMimeType || 'image/jpeg', data: body.normalBase64 } });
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
                  generationConfig: { responseModalities: ['IMAGE', 'TEXT'], temperature: 0.32 },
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
              reasons.push(`${model} HTTP ${res.status}${errTxt ? ` (${errTxt})` : ''}`);
            }
          } catch (e) {
            reasons.push(`${model} error: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
      } else if (wantsGemini && !geminiKey) {
        reasons.push('GEMINI_API_KEY is not set in Vercel Environment Variables');
      }

      // 2. Fal.ai Flux Photoreal ControlNet / High-Resynthesis
      const wantsFal = provider === 'fal' || provider === 'auto';
      if (wantsFal && falKey && body.referenceBase64) {
        const falHeaders = { 'Content-Type': 'application/json', Authorization: `Key ${falKey}` };
        const negativePrompt =
          '3D render, CGI, SketchUp, Blender, Three.js, Unreal Engine, architectural scale model, plastic, low-poly trees, flat walls, fake grass, grid lines, cartoon, illustration';

        if (body.normalBase64) {
          try {
            const cnRes = await fetch('https://fal.run/fal-ai/flux-general', {
              method: 'POST',
              headers: falHeaders,
              body: JSON.stringify({
                prompt: body.prompt,
                negative_prompt: negativePrompt,
                image_url: `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`,
                strength: 0.85,
                guidance_scale: 4.0,
                num_inference_steps: 30,
                controlnets: [
                  {
                    path: 'Shakker-Labs/FLUX.1-dev-ControlNet-Union-Pro',
                    control_image_url: `data:${body.normalMimeType || 'image/jpeg'};base64,${body.normalBase64}`,
                    conditioning_scale: 0.62,
                  },
                ],
              }),
            });
            if (cnRes.ok) {
              const data = (await cnRes.json()) as { images?: { url: string }[] };
              if (data.images?.[0]?.url) {
                return jsonResponse({ imageUrl: data.images[0].url, providerUsed: 'fal' });
              }
            } else {
              const errTxt = (await cnRes.text().catch(() => '')).slice(0, 160);
              reasons.push(`Fal Flux-General HTTP ${cnRes.status}${errTxt ? ` (${errTxt})` : ''}`);
            }
          } catch (e) {
            reasons.push(`Fal Flux-General error: ${e instanceof Error ? e.message : String(e)}`);
          }
        }

        try {
          const falRes = await fetch('https://fal.run/fal-ai/flux/dev/image-to-image', {
            method: 'POST',
            headers: falHeaders,
            body: JSON.stringify({
              image_url: `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`,
              prompt: body.prompt,
              strength: 0.8,
              guidance_scale: 4.0,
              num_inference_steps: 30,
            }),
          });
          if (falRes.ok) {
            const data = (await falRes.json()) as { images?: { url: string }[] };
            if (data.images?.[0]?.url) {
              return jsonResponse({ imageUrl: data.images[0].url, providerUsed: 'fal' });
            }
          } else {
            const errTxt = (await falRes.text().catch(() => '')).slice(0, 160);
            reasons.push(`Fal Flux-Dev HTTP ${falRes.status}${errTxt ? ` (${errTxt})` : ''}`);
          }
        } catch (e) {
          reasons.push(`Fal Flux-Dev error: ${e instanceof Error ? e.message : String(e)}`);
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
