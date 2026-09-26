/** How many price levels per side to keep, enough to see who's ahead of a resting order. */
const LEVELS = 8

/**
 * Records live bazaar snapshots for a while so undercut behaviour can be
 * studied offline (see scripts/beatStudy.ts).
 *
 *   npm run watch-bazaar -- 20        # 20 minutes into .data/watch-<time>.json
 *
 * Each snapshot keeps only what the studies need: best prices, the top few
 * price levels, how many orders sit at and near the top, total orders, and
 * weekly insta volume.
 * The file is rewritten after every snapshot, so stopping early still
 * leaves usable data.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fetchBazaar } from '../src/lib/bazaar'
import { crowding } from '../src/lib/score'
import type { Product } from '../src/lib/types'

const SNAPSHOT_MS = 20_000
const LAG_MS = 1_500

export interface WatchedItem {
  id: string
  bid: number
  ask: number
  bidTop: number
  askTop: number
  bidCrowd: number
  askCrowd: number
  bidOrders: number
  askOrders: number
  instaSellsWeek: number
  instaBuysWeek: number
  /** top price levels as [price, units], for replaying a resting order */
  bidLevels?: [number, number][]
  askLevels?: [number, number][]
}

export interface WatchFile {
  snapshots: { updatedAt: number; items: WatchedItem[] }[]
}

export function compact(p: Product): WatchedItem {
  return {
    id: p.id,
    bid: p.bid,
    ask: p.ask,
    bidTop: p.bids[0]?.orders ?? 0,
    askTop: p.asks[0]?.orders ?? 0,
    bidCrowd: crowding(p.bids),
    askCrowd: crowding(p.asks),
    bidOrders: p.bidOrderCount,
    askOrders: p.askOrderCount,
    instaSellsWeek: p.instaSellsWeek,
    instaBuysWeek: p.instaBuysWeek,
    bidLevels: p.bids.slice(0, LEVELS).map((l) => [l.pricePerUnit, l.amount]),
    askLevels: p.asks.slice(0, LEVELS).map((l) => [l.pricePerUnit, l.amount]),
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const minutes = Number(process.argv[2] ?? 20)
  const until = Date.now() + minutes * 60_000
  mkdirSync('.data', { recursive: true })
  const path = `.data/watch-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  const file: WatchFile = { snapshots: [] }
  let last = 0

  while (Date.now() < until) {
    try {
      const snap = await fetchBazaar()
      if (snap.updatedAt !== last) {
        last = snap.updatedAt
        file.snapshots.push({ updatedAt: snap.updatedAt, items: snap.products.map(compact) })
        writeFileSync(path, JSON.stringify(file))
        console.log(`${new Date(snap.updatedAt).toISOString()}  ${file.snapshots.length} snapshots`)
        await sleep(Math.max(1000, last + SNAPSHOT_MS + LAG_MS - Date.now()))
        continue
      }
    } catch (e) {
      console.error('fetch failed', e)
    }
    await sleep(2000)
  }
  console.log(`saved ${path}`)
}

if (process.argv[1]?.endsWith('watchBazaar.ts')) main()
