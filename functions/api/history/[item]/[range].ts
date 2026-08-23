/**
 * GET /api/history/:item/:range
 *
 * Proxies Coflnet's bazaar history, since it has no CORS headers. Responses
 * are cached for a minute.
 */
const UPSTREAM = 'https://sky.coflnet.com/api/bazaar'
const RANGES = new Set(['hour', 'day', 'week'])
const ITEM_ID = /^[A-Z0-9_:.-]{1,64}$/
const CACHE_SECONDS = 60

interface Ctx {
  params: Record<string, string | string[]>
}

/** Returns the Coflnet URL, or null if the params look wrong. */
export function upstreamUrl(item: string, range: string): string | null {
  if (!ITEM_ID.test(item) || !RANGES.has(range)) return null
  return `${UPSTREAM}/${encodeURIComponent(item)}/history/${range}`
}

export async function onRequestGet({ params }: Ctx, fetchFn: typeof fetch = fetch): Promise<Response> {
  const url = upstreamUrl(String(params.item), String(params.range))
  if (!url) return Response.json({ error: 'bad item or range' }, { status: 400 })

  let upstream: Response
  try {
    // `cf` is a Cloudflare extension to RequestInit, ignored everywhere else
    upstream = await fetchFn(url, { cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true } } as RequestInit)
  } catch {
    return Response.json({ error: 'upstream unreachable' }, { status: 502 })
  }
  if (!upstream.ok) return Response.json({ error: `upstream ${upstream.status}` }, { status: 502 })

  return new Response(upstream.body, {
    headers: {
      'content-type': 'application/json',
      'cache-control': `public, max-age=${CACHE_SECONDS}`,
    },
  })
}
