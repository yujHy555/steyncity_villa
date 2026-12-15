export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }
  try {
    const payload = (await req.json()) as Record<string, unknown>;
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
    const webhook = env.ENQUIRY_WEBHOOK_URL;
    if (webhook) {
      await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'archplan-client-portal', receivedAt: new Date().toISOString(), ...payload }),
      });
    }
    return new Response(
      JSON.stringify({
        ok: true,
        referenceCode: `ARCH-${Math.floor(100000 + Math.random() * 900000)}`,
        receivedAt: new Date().toISOString(),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Failed to submit enquiry' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
}
