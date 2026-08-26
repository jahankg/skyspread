import { fetchBazaar } from '../src/lib/bazaar'
import { DEFAULT_SETTINGS, scoreProduct } from '../src/lib/score'
import type { BazaarSnapshot, Product } from '../src/lib/types'
import type { D1Database } from './d1'

/**
 * Records minute-by-minute prices into D1 for a small set of items.
 *
 * Why not every item: D1's free tier allows 100k row writes a day. 30 items
 * x 1440 minutes is 43.2k inserts, plus the same again in deletes once the
 * retention window is full, which lands around 86k. Recording all ~2k
 * products would need the paid plan.
 */

export interface RecorderConfig {
  /** how many of the best-scoring items to track automatically */
  top: number
  /** item ids to always track, e.g. your regulars */
  always: string[]
  retentionDays: number
}

export const DEFAULT_RECORDER: RecorderConfig = { top: 30, always: [], retentionDays: 7 }

const SERIOUS = new Set(['no-book', 'negative', 'wide'])

/** Reads recorder settings from Worker env vars, falling back to defaults for anything missing or bad. */
export function configFromEnv(env: Record<string, unknown>): RecorderConfig {
  const top = Number(env.TRACK_TOP)
  const days = Number(env.RETENTION_DAYS)
  const always = String(env.TRACKED ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
  return {
    top: Number.isInteger(top) && top >= 0 ? top : DEFAULT_RECORDER.top,
    always,
    retentionDays: days > 0 ? days : DEFAULT_RECORDER.retentionDays,
  }
}

/** The `always` list plus the top N healthy items by score. No duplicates, `always` first. */
export function pickTracked(products: Product[], cfg: RecorderConfig): string[] {
  const exists = new Set(products.map((p) => p.id))
  const ids = cfg.always.filter((id) => exists.has(id))
  const limit = ids.length + cfg.top
  const best = products
    .map((p) => scoreProduct(p, DEFAULT_SETTINGS))
    .filter((r) => !r.flags.some((f) => SERIOUS.has(f)))
    .sort((a, b) => b.score - a.score)
  for (const r of best) {
    if (ids.length >= limit) break
    if (!ids.includes(r.product.id)) ids.push(r.product.id)
  }
  return ids
}

/** Floors a millisecond timestamp to the minute, in seconds. */
export function minuteOf(ms: number): number {
  return Math.floor(ms / 60_000) * 60
}

export type TickRow = [item: string, ts: number, bid: number, ask: number, buysWeek: number, sellsWeek: number]

export function tickRows(snap: BazaarSnapshot, ids: string[]): TickRow[] {
  const byId = new Map(snap.products.map((p) => [p.id, p]))
  const ts = minuteOf(snap.updatedAt)
  return ids.flatMap((id) => {
    const p = byId.get(id)
    if (!p || p.bid <= 0 || p.ask <= 0) return []
    return [[id, ts, p.bid, p.ask, p.instaBuysWeek, p.instaSellsWeek] as TickRow]
  })
}

const INSERT = 'INSERT OR REPLACE INTO ticks (item, ts, bid, ask, buys_week, sells_week) VALUES (?, ?, ?, ?, ?, ?)'

export async function writeTicks(db: D1Database, rows: TickRow[]): Promise<number> {
  if (!rows.length) return 0
  const stmt = db.prepare(INSERT)
  await db.batch(rows.map((r) => stmt.bind(...r)))
  return rows.length
}

export async function prune(db: D1Database, nowMs: number, retentionDays: number): Promise<void> {
  const cutoff = Math.floor(nowMs / 1000) - retentionDays * 86_400
  await db.prepare('DELETE FROM ticks WHERE ts < ?').bind(cutoff).run()
}

/**
 * One cron run: snapshot the bazaar, store the tracked items, and once an
 * hour drop rows older than the retention window.
 */
export async function recordOnce(
  db: D1Database,
  cfg: RecorderConfig,
  nowMs = Date.now(),
  fetchFn: typeof fetch = fetch,
): Promise<{ written: number; pruned: boolean }> {
  const snap = await fetchBazaar({}, fetchFn)
  const written = await writeTicks(db, tickRows(snap, pickTracked(snap.products, cfg)))
  const pruned = new Date(nowMs).getUTCMinutes() === 0
  if (pruned) await prune(db, nowMs, cfg.retentionDays)
  return { written, pruned }
}
