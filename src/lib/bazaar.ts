import type { BazaarSnapshot, Product, RawBazaarResponse, RawProduct } from './types'

export const BAZAAR_URL = 'https://api.hypixel.net/v2/skyblock/bazaar'
export const ITEMS_URL = 'https://api.hypixel.net/v2/resources/skyblock/items'

const NAMES_CACHE_KEY = 'skyspread:names:v1'
const NAMES_TTL_MS = 24 * 60 * 60 * 1000

/**
 * Turns an id like ENCHANTED_RAW_BEEF into "Enchanted Raw Beef".
 * Only used when the items endpoint doesn't know the product (mostly essences
 * and a few event items).
 */
export function prettifyId(id: string): string {
  return id
    .split(/[_:]/)
    .filter(Boolean)
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ')
}

/** Maps a raw Hypixel product onto our {@link Product} shape. */
export function normalizeProduct(raw: RawProduct, names: Record<string, string> = {}): Product {
  const q = raw.quick_status
  return {
    id: raw.product_id,
    name: names[raw.product_id] ?? prettifyId(raw.product_id),
    bid: raw.sell_summary[0]?.pricePerUnit ?? 0,
    ask: raw.buy_summary[0]?.pricePerUnit ?? 0,
    bids: raw.sell_summary,
    asks: raw.buy_summary,
    bidDepth: q.sellVolume,
    askDepth: q.buyVolume,
    bidOrderCount: q.sellOrders,
    askOrderCount: q.buyOrders,
    instaBuysWeek: q.buyMovingWeek,
    instaSellsWeek: q.sellMovingWeek,
  }
}

export function parseBazaar(res: RawBazaarResponse, names: Record<string, string> = {}): BazaarSnapshot {
  if (!res.success) throw new Error('Hypixel returned success: false')
  return {
    updatedAt: res.lastUpdated,
    products: Object.values(res.products).map((p) => normalizeProduct(p, names)),
  }
}

export async function fetchBazaar(
  names: Record<string, string> = {},
  fetchFn: typeof fetch = fetch,
): Promise<BazaarSnapshot> {
  // Hypixel sends max-age=60, so without this the browser keeps reusing its
  // own copy for a minute. no-cache still goes through their CDN cache, it
  // just checks it's current.
  const res = await fetchFn(BAZAAR_URL, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`bazaar request failed (${res.status})`)
  return parseBazaar(await res.json(), names)
}

/** Strips Minecraft formatting codes like §6 out of a display name. */
export function stripColorCodes(s: string): string {
  return s.replace(/§./g, '')
}

/**
 * Fetches id -> display name. The items endpoint is ~5MB so the result is
 * cached in localStorage for a day. Failing here is fine, we just fall back
 * to prettified ids.
 */
export async function fetchItemNames(fetchFn: typeof fetch = fetch): Promise<Record<string, string>> {
  try {
    const cached = JSON.parse(localStorage.getItem(NAMES_CACHE_KEY) ?? 'null')
    if (cached && Date.now() - cached.savedAt < NAMES_TTL_MS) return cached.names
  } catch {
    // ignore bad cache / storage disabled
  }

  try {
    const res = await fetchFn(ITEMS_URL)
    if (!res.ok) return {}
    const data: { items: { id: string; name: string }[] } = await res.json()
    const names: Record<string, string> = {}
    for (const item of data.items) names[item.id] = stripColorCodes(item.name)
    try {
      localStorage.setItem(NAMES_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), names }))
    } catch {
      // storage full or blocked, not a big deal
    }
    return names
  } catch {
    return {}
  }
}
