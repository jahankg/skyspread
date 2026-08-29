/**
 * GET /api/history/:item/:range
 *
 * Tries our own data first, best resolution first:
 *
 *   1. recorder (D1):  minute ticks for the ~30 items the Cron Worker tracks
 *   2. archive (R2):   ~5 minute samples for every item, from the collector
 *   3. Coflnet:        proxied, since it has no CORS headers
 *
 * Each source only answers if it covers enough of the range. The
 * `x-history-source` header says which one did. Month only exists in the
 * archive. Responses are cached for a minute.
 */
import { r2BindingStore, type R2BucketLike } from '../../../../collector/store'
import { readArchive } from '../../../../server/archive'
import type { D1Database } from '../../../../server/d1'
import { readHistory } from '../../../../server/history'
import type { HistoryRange, HistorySource } from '../../../../src/lib/history'

const UPSTREAM = 'https://sky.coflnet.com/api/bazaar'
const RANGES = new Set(['hour', 'day', 'week', 'month'])
const COFLNET_RANGES = new Set(['hour', 'day', 'week'])
const ITEM_ID = /^[A-Z0-9_:.-]{1,64}$/
const CACHE_SECONDS = 60

interface Ctx {
  params: Record<string, string | string[]>
  /** both bindings are optional, see README for setting them up */
  env?: { DB?: D1Database; ARCHIVE?: R2BucketLike }
}

function json(body: unknown, source: HistorySource) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    headers: {
      'content-type': 'application/json',
      'cache-control': `public, max-age=${CACHE_SECONDS}`,
      'x-history-source': source,
    },
  })
}

/** Returns the Coflnet URL, or null if the params look wrong or Coflnet doesn't have that range. */
export function upstreamUrl(item: string, range: string): string | null {
  if (!ITEM_ID.test(item) || !COFLNET_RANGES.has(range)) return null
  return `${UPSTREAM}/${encodeURIComponent(item)}/history/${range}`
}

/** Runs a source, treating errors as "no answer" so one broken store can't take the chart down. */
async function attempt<T>(name: string, fn: () => Promise<T | null>): Promise<T | null> {
  try {
    return await fn()
  } catch (e) {
    console.error(`${name} read failed`, e)
    return null
  }
}

export async function onRequestGet({ params, env }: Ctx, fetchFn: typeof fetch = fetch): Promise<Response> {
  const item = String(params.item)
  const range = String(params.range)
  if (!ITEM_ID.test(item) || !RANGES.has(range)) return Response.json({ error: 'bad item or range' }, { status: 400 })
  const r = range as HistoryRange

  if (env?.DB) {
    const recorded = await attempt('recorder', () => readHistory(env.DB!, item, r))
    if (recorded) return json(recorded, 'recorder')
  }
  if (env?.ARCHIVE) {
    const archived = await attempt('archive', () => readArchive(r2BindingStore(env.ARCHIVE!), item, r))
    if (archived) return json(archived, 'archive')
  }

  const url = upstreamUrl(item, range)
  if (!url) return json([], 'archive') // month with no archive data

  let upstream: Response
  try {
    // `cf` is a Cloudflare extension to RequestInit, ignored everywhere else
    upstream = await fetchFn(url, { cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true } } as RequestInit)
  } catch {
    return Response.json({ error: 'upstream unreachable' }, { status: 502 })
  }
  if (!upstream.ok) return Response.json({ error: `upstream ${upstream.status}` }, { status: 502 })

  return json(await upstream.text(), 'coflnet')
}
