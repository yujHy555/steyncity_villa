export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  const geminiKey = env.GEMINI_API_KEY;
  const falKey = env.FAL_KEY;

  try {
    const body = (await req.json()) as {
      action?: string;
      prompt?: string;
      referenceBase64?: string;
      mimeType?: string;
    };

    if (body.action === 'render-image' && geminiKey && body.prompt) {
      const parts: Record<string, unknown>[] = [{ text: body.prompt }];
      if (body.referenceBase64) {
        parts.push({
          inline_data: { mime_type: body.mimeType || 'image/jpeg', data: body.referenceBase64 },
        });
      }
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
          }),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { inlineData?: { data: string; mimeType: string } }[] } }[];
        };
        const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (part?.inlineData) {
          return new Response(
            JSON.stringify({
              imageUrl: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
              providerUsed: 'gemini',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
      }
    }

    if (falKey && body.prompt && body.referenceBase64) {
      const falRes = await fetch('https://fal.run/fal-ai/flux/dev/image-to-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Key ${falKey}` },
        body: JSON.stringify({
          image_url: `data:${body.mimeType || 'image/jpeg'};base64,${body.referenceBase64}`,
          prompt: body.prompt,
          strength: 0.45,
        }),
      });
      if (falRes.ok) {
        const data = (await falRes.json()) as { images?: { url: string }[] };
        if (data.images?.[0]?.url) {
          return new Response(JSON.stringify({ imageUrl: data.images[0].url, providerUsed: 'fal' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
    }

    return new Response(JSON.stringify({ fallback: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Server AI error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
}
