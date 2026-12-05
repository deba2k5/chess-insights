/**
 * Visitor counter, stored in Upstash Redis. Only two numbers are kept: how many browsers have
 * visited (each counts once) and how many times the page was opened. No IP address, cookie or
 * other identifying data is stored.
 */
export const dynamic = 'force-dynamic';

const URL_ = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const PREFIX = 'chess-insights:';

/** Runs Redis commands in one round trip and returns their results. */
async function redis(commands: string[][]): Promise<number[]> {
  const res = await fetch(`${URL_}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  const replies: { result?: string | number | null; error?: string }[] = await res.json();
  return replies.map((r) => {
    if (r.error) throw new Error(r.error);
    return Number(r.result ?? 0);
  });
}

async function respond(commands: string[][]) {
  if (!URL_ || !TOKEN) return Response.json({ error: 'Counter not configured' }, { status: 503 });
  try {
    const [visitors, views] = await redis(commands);
    return Response.json({ visitors, views }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Counter unavailable' }, { status: 502 });
  }
}

/** Read the totals. */
export function GET() {
  return respond([
    ['GET', `${PREFIX}visitors`],
    ['GET', `${PREFIX}views`],
  ]);
}

/** Count a page view; `{ "first": true }` also counts a new visitor. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const first = body?.first === true;
  return respond([
    first ? ['INCR', `${PREFIX}visitors`] : ['GET', `${PREFIX}visitors`],
    ['INCR', `${PREFIX}views`],
  ]);
}
