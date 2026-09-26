/**
 * Does "net fill rate" predict whether an order you never relist fills?
 *
 *   npm run resting-orders                      # newest .data/watch-*.json
 *   npm run resting-orders -- .data/watch-x.json
 *
 * Replays a recording from watchBazaar.ts. Beat rates and jumped-ahead
 * volume are measured on the first half. In the second half a pretend
 * 1-unit order is placed one tick better than the best price every few
 * minutes and left alone. It counts as filled once the market trades through
 * its price: every order at or better than it is gone, which means trades
 * reached it, since it was first in line at its price.
 *
 * Then: did the items the model calls buried really not fill, and does net
 * fill rate predict fill time better than raw volume or beat count?
 */
import { readFileSync, readdirSync } from 'node:fs'
import { netFillRate } from '../src/lib/score'
import { median, spearman } from '../src/lib/quant/stats'
import { beatsPerHour, recordSnapshot, type BeatLog } from '../src/lib/undercuts'
import type { OrderLevel } from '../src/lib/types'
import type { WatchFile, WatchedItem } from './watchBazaar'

const TICK = 0.1
const START_EVERY_S = 120
const MIN_FLOW = 20
const MAX_FLOW = 3000

const levels = (ls: [number, number][] | undefined): OrderLevel[] =>
  (ls ?? []).map(([pricePerUnit, amount]) => ({ pricePerUnit, amount, orders: 1 }))

/** Beat log built from a stretch of the recording, with the price levels jumped-ahead volume needs. */
export function measureBeats(snaps: WatchFile['snapshots']): BeatLog {
  let log: BeatLog = {}
  const toSnap = (s: WatchFile['snapshots'][number]) => ({
    updatedAt: s.updatedAt,
    products: s.items.map((i) => ({
      id: i.id,
      bid: i.bid,
      ask: i.ask,
      bids: levels(i.bidLevels),
      asks: levels(i.askLevels),
    })),
  })
  for (let i = 1; i < snaps.length; i++) log = recordSnapshot(log, toSnap(snaps[i - 1]), toSnap(snaps[i]))
  return log
}

export interface Trial {
  id: string
  side: 'bid' | 'ask'
  /** seconds until traded through, or null if it hadn't filled by the end */
  filledAfter: number | null
  waited: number
}

type Indexed = { updatedAt: number; byId: Map<string, WatchedItem> }[]

export const indexSnapshots = (snaps: WatchFile['snapshots']): Indexed =>
  snaps.map((s) => ({ updatedAt: s.updatedAt, byId: new Map(s.items.map((i) => [i.id, i])) }))

/** Places a pretend order one tick better than the best price at `start` and watches it. */
export function restingOrder(snaps: Indexed, start: number, id: string, side: 'bid' | 'ask'): Trial | null {
  const first = snaps[start].byId.get(id)
  if (!first || first.bid <= 0 || first.ask <= 0) return null
  const price = side === 'bid' ? first.bid + TICK : first.ask - TICK
  if (side === 'bid' ? price >= first.ask : price <= first.bid) return null
  for (let i = start + 1; i < snaps.length; i++) {
    const it = snaps[i].byId.get(id)
    if (!it) continue
    const through = side === 'bid' ? it.bid > 0 && it.bid < price : it.ask > price
    if (through) return { id, side, filledAfter: (snaps[i].updatedAt - snaps[start].updatedAt) / 1000, waited: 0 }
  }
  return { id, side, filledAfter: null, waited: (snaps.at(-1)!.updatedAt - snaps[start].updatedAt) / 1000 }
}

const flowOf = (it: WatchedItem, side: 'bid' | 'ask') => (side === 'bid' ? it.instaSellsWeek : it.instaBuysWeek) / 168

function main() {
  const path =
    process.argv[2] ??
    `.data/${readdirSync('.data')
      .filter((f) => f.startsWith('watch-'))
      .sort()
      .pop()}`
  const file: WatchFile = JSON.parse(readFileSync(path, 'utf8'))
  if (!file.snapshots[0]?.items[0]?.bidLevels)
    throw new Error('recording has no price levels, re-record with the current watchBazaar')
  const snaps = file.snapshots
  const mid = Math.floor(snaps.length / 2)
  const log = measureBeats(snaps.slice(0, mid + 1))
  const indexed = indexSnapshots(snaps)
  const minutes = (snaps.at(-1)!.updatedAt - snaps[0].updatedAt) / 60_000
  console.log(
    `${path}: ${snaps.length} snapshots over ${minutes.toFixed(1)} min; rates from the first half, orders placed in the second\n`,
  )

  const rows: {
    id: string
    side: 'bid' | 'ask'
    flow: number
    beats: number
    jump: number
    net: number
    filled: number
    trials: number
    medianFill: number | null
  }[] = []
  for (const it of snaps[mid].items) {
    for (const side of ['bid', 'ask'] as const) {
      const flow = flowOf(it, side)
      if (flow < MIN_FLOW || flow > MAX_FLOW) continue
      const m = beatsPerHour(log[it.id])
      if (!m) continue
      const beats = side === 'bid' ? m.bid : m.ask
      const jump = side === 'bid' ? m.bidJump : m.askJump
      const trials: Trial[] = []
      const startT = snaps[mid].updatedAt
      for (let i = mid; i < snaps.length - 3; i++) {
        if ((snaps[i].updatedAt - startT) / 1000 > trials.length * START_EVERY_S) {
          const t = restingOrder(indexed, i, it.id, side)
          if (t) trials.push(t)
        }
        // stop placing once there's less than half the second half left to watch
        if ((snaps.at(-1)!.updatedAt - snaps[i].updatedAt) / 1000 < (snaps.at(-1)!.updatedAt - startT) / 2000) break
      }
      if (!trials.length) continue
      const fills = trials.filter((t) => t.filledAfter !== null).map((t) => t.filledAfter!)
      rows.push({
        id: it.id,
        side,
        flow,
        beats,
        jump,
        net: netFillRate(flow, jump),
        filled: fills.length / trials.length,
        trials: trials.length,
        medianFill: fills.length ? median(fills) : null,
      })
    }
  }

  const buried = rows.filter((r) => r.net === 0)
  const open = rows.filter((r) => r.net > 0)
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  console.log(
    `item sides trading ${MIN_FLOW}-${MAX_FLOW} units/h: ${rows.length} (${rows.reduce((a, r) => a + r.trials, 0)} pretend orders)`,
  )
  console.log(
    `  model says buried:   ${String(buried.length).padStart(4)} sides, ${(avg(buried.map((r) => r.filled)) * 100).toFixed(0)}% of their orders filled`,
  )
  console.log(
    `  model says fillable: ${String(open.length).padStart(4)} sides, ${(avg(open.map((r) => r.filled)) * 100).toFixed(0)}% of their orders filled`,
  )

  // within the fillable ones, does a higher net rate mean a higher fill share?
  const y = rows.map((r) => r.filled)
  console.log('\nrank correlation with the share of orders that filled:')
  console.log(
    `  net fill rate   ${spearman(
      rows.map((r) => r.net),
      y,
    ).toFixed(2)}`,
  )
  console.log(
    `  raw volume      ${spearman(
      rows.map((r) => r.flow),
      y,
    ).toFixed(2)}`,
  )
  console.log(
    `  beats/hour      ${spearman(
      rows.map((r) => -r.beats),
      y,
    ).toFixed(2)}   (fewer beats = higher)`,
  )
  console.log(
    `  net / volume    ${spearman(
      rows.map((r) => (r.flow ? r.net / r.flow : 0)),
      y,
    ).toFixed(2)}   (share of the flow that reaches you)`,
  )

  const show = (list: typeof rows) =>
    list.forEach((r) =>
      console.log(
        `  ${(r.id + ' ' + r.side).padEnd(28)} flow ${r.flow.toFixed(0).padStart(5)}/h  beaten ${r.beats.toFixed(1).padStart(5)}/h  jump ${r.jump.toFixed(0).padStart(5)}/h  net ${r.net.toFixed(0).padStart(5)}/h  filled ${r.filled * 100 > 0 ? (r.filled * 100).toFixed(0) : '0'}% of ${r.trials}${r.medianFill !== null ? `, median ${(r.medianFill / 60).toFixed(1)} min` : ''}`,
      ),
    )
  console.log('\nitems you asked about:')
  show(
    rows.filter((r) => /^(WITHER_BLOOD|WITHER_CATALYST|KISMET_FEATHER|BOOSTER_COOKIE|RECOMBOBULATOR_3000)$/.test(r.id)),
  )
  console.log('\nmost buried (flow >= 100/h):')
  show(
    rows
      .filter((r) => r.flow >= 100)
      .sort((a, b) => a.net / a.flow - b.net / b.flow)
      .slice(0, 8),
  )
}

if (process.argv[1]?.endsWith('restingOrders.ts')) main()
