/**
 * How much of the time is an order you never relist first in line?
 *
 *   npm run resting-orders                      # newest .data/watch-*.json
 *   npm run resting-orders -- .data/watch-x.json
 *
 * Replays a recording from watchBazaar.ts. Every couple of minutes a pretend
 * order is placed one tick better than the best price and left alone for
 * ten minutes. In each snapshot after that it's either at the front (nobody
 * priced better, so it gets the next trade) or behind someone. Its front
 * share is the fraction of time at the front. The order book shows that
 * directly, including competitors cancelling, which a queue model has to
 * guess at. If the market trades through the orders that were behind it,
 * it filled for sure and the trial stops there, counted as at the front.
 *
 * Then: is front share a stable property of an item (first half vs second
 * half), and does anything measured live predict it?
 */
import { readFileSync, readdirSync } from 'node:fs'
import { mean, median, spearman } from '../src/lib/quant/stats'
import { beatsPerHour, recordSnapshot, type BeatLog } from '../src/lib/undercuts'
import type { OrderLevel } from '../src/lib/types'
import type { WatchFile, WatchedItem } from './watchBazaar'

const TICK = 0.1
const START_EVERY_S = 120
const HORIZON_S = 600
const MIN_FLOW = 20

const levels = (ls: [number, number][] | undefined): OrderLevel[] =>
  (ls ?? []).map(([pricePerUnit, amount]) => ({ pricePerUnit, amount, orders: 1 }))

/** Beat log built from a stretch of the recording. */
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
  /** share of the watched time nobody was priced better than the pretend order */
  front: number
  /** true if the market traded through the orders behind it, so it certainly filled */
  through: boolean
  watched: number
}

type Indexed = { updatedAt: number; byId: Map<string, WatchedItem> }[]

export const indexSnapshots = (snaps: WatchFile['snapshots']): Indexed =>
  snaps.map((s) => ({ updatedAt: s.updatedAt, byId: new Map(s.items.map((i) => [i.id, i])) }))

/** Places a pretend order one tick better than the best price at `start` and watches it for `horizon` seconds. */
export function restingOrder(
  snaps: Indexed,
  start: number,
  id: string,
  side: 'bid' | 'ask',
  horizon = HORIZON_S,
): Trial | null {
  const first = snaps[start].byId.get(id)
  if (!first || first.bid <= 0 || first.ask <= 0) return null
  const price = side === 'bid' ? first.bid + TICK : first.ask - TICK
  if (side === 'bid' ? price >= first.ask : price <= first.bid) return null
  let front = 0
  let watched = 0
  for (let i = start + 1; i < snaps.length; i++) {
    const dt = (snaps[i].updatedAt - snaps[i - 1].updatedAt) / 1000
    if (watched + dt > horizon) break
    const it = snaps[i].byId.get(id)
    if (!it) continue
    watched += dt
    // the orders that were behind it are gone: trades went through its price
    if (side === 'bid' ? it.bid > 0 && it.bid < first.bid : it.ask > first.ask) {
      front += dt
      return { id, side, front: front / watched, through: true, watched }
    }
    const beaten = side === 'bid' ? it.bid > price : it.ask > 0 && it.ask < price
    if (!beaten) front += dt
  }
  return watched ? { id, side, front: front / watched, through: false, watched } : null
}

const flowOf = (it: WatchedItem, side: 'bid' | 'ask') => (side === 'bid' ? it.instaSellsWeek : it.instaBuysWeek) / 168

interface Row {
  id: string
  side: 'bid' | 'ask'
  flow: number
  beats: number
  /** mean front share of trials started in each half */
  firstHalf: number
  secondHalf: number
  trials: number
}

function main() {
  const path =
    process.argv[2] ??
    `.data/${readdirSync('.data')
      .filter((f) => f.startsWith('watch-'))
      .sort()
      .pop()}`
  const file: WatchFile = JSON.parse(readFileSync(path, 'utf8'))
  const snaps = file.snapshots
  const mid = Math.floor(snaps.length / 2)
  const log = measureBeats(snaps.slice(0, mid + 1))
  const indexed = indexSnapshots(snaps)
  const minutes = (snaps.at(-1)!.updatedAt - snaps[0].updatedAt) / 60_000
  console.log(`${path}: ${snaps.length} snapshots over ${minutes.toFixed(1)} min\n`)

  // trial start points: every START_EVERY_S, leaving a full horizon to watch
  const starts: number[] = []
  for (let i = 0, next = snaps[0].updatedAt; i < snaps.length; i++) {
    if ((snaps.at(-1)!.updatedAt - snaps[i].updatedAt) / 1000 < HORIZON_S) break
    if (snaps[i].updatedAt >= next) {
      starts.push(i)
      next = snaps[i].updatedAt + START_EVERY_S * 1000
    }
  }
  // the halves split by where the trial ends, so first-half trials never see second-half data
  const firstStarts = starts.filter((i) => snaps[i].updatedAt + HORIZON_S * 1000 <= snaps[mid].updatedAt)
  const secondStarts = starts.filter((i) => i >= mid)

  const rows: Row[] = []
  for (const it of snaps[mid].items) {
    for (const side of ['bid', 'ask'] as const) {
      const flow = flowOf(it, side)
      if (flow < MIN_FLOW) continue
      const m = beatsPerHour(log[it.id])
      if (!m) continue
      const run = (ss: number[]) =>
        ss.map((i) => restingOrder(indexed, i, it.id, side)).filter((t): t is Trial => t !== null)
      const a = run(firstStarts)
      const b = run(secondStarts)
      if (!a.length || !b.length) continue
      rows.push({
        id: it.id,
        side,
        flow,
        beats: side === 'bid' ? m.bid : m.ask,
        firstHalf: mean(a.map((t) => t.front)),
        secondHalf: mean(b.map((t) => t.front)),
        trials: a.length + b.length,
      })
    }
  }

  const fronts = rows.map((r) => r.secondHalf).sort((x, y) => x - y)
  const q = (p: number) => fronts[Math.floor(p * (fronts.length - 1))]
  console.log(
    `${rows.length} item sides trading >= ${MIN_FLOW}/h, ${rows.reduce((s, r) => s + r.trials, 0)} pretend orders left ${HORIZON_S / 60} min each`,
  )
  console.log(
    `front share (second half): p10 ${q(0.1).toFixed(2)}  p25 ${q(0.25).toFixed(2)}  median ${median(fronts).toFixed(2)}  p75 ${q(0.75).toFixed(2)}  p90 ${q(0.9).toFixed(2)}`,
  )

  const y = rows.map((r) => r.secondHalf)
  console.log('\nrank correlation with second-half front share:')
  console.log(
    `  first-half front share   ${spearman(
      rows.map((r) => r.firstHalf),
      y,
    ).toFixed(2)}`,
  )
  console.log(
    `  first-half beats/hour    ${spearman(
      rows.map((r) => -r.beats),
      y,
    ).toFixed(2)}   (fewer = higher)`,
  )
  console.log(
    `  volume                   ${spearman(
      rows.map((r) => r.flow),
      y,
    ).toFixed(2)}`,
  )
  // what a front-share model would predict from beats alone, for comparison: 1 / (1 + beats × 10 min)
  console.log(
    `  1/(1 + beats × 10 min)   ${spearman(
      rows.map((r) => 1 / (1 + (r.beats * HORIZON_S) / 3600)),
      y,
    ).toFixed(2)}`,
  )

  // front ≈ 1 / (1 + beats × τ): τ is how long a never-relisted order stays
  // behind after a beat. Fit it by least squares over a grid.
  const fitted = rows.filter((r) => r.beats > 0)
  let best = { tau: 0, err: Infinity }
  for (let tau = 0.001; tau <= 0.5; tau *= 1.05) {
    const err = fitted.reduce((s, r) => s + (r.secondHalf - 1 / (1 + r.beats * tau)) ** 2, 0)
    if (err < best.err) best = { tau, err }
  }
  const ssTot = fitted.reduce((s, r) => s + (r.secondHalf - mean(fitted.map((x) => x.secondHalf))) ** 2, 0)
  console.log(
    `\nfit: front ≈ 1 / (1 + beats/h × τ), τ = ${(best.tau * 60).toFixed(1)} min behind per beat, R² ${(1 - best.err / ssTot).toFixed(2)} (n=${fitted.length})`,
  )

  const show = (list: Row[]) =>
    list.forEach((r) =>
      console.log(
        `  ${(r.id + ' ' + r.side).padEnd(30)} flow ${r.flow.toFixed(0).padStart(6)}/h  beaten ${r.beats.toFixed(1).padStart(5)}/h  front ${(r.firstHalf * 100).toFixed(0).padStart(3)}% → ${(r.secondHalf * 100).toFixed(0).padStart(3)}%  → reaches you ~${(r.flow * r.secondHalf).toFixed(0)}/h`,
      ),
    )
  console.log('\nitems you asked about:')
  show(
    rows.filter((r) => /^(WITHER_BLOOD|WITHER_CATALYST|KISMET_FEATHER|BOOSTER_COOKIE|RECOMBOBULATOR_3000)$/.test(r.id)),
  )
  console.log('\nmost of the time at the front (>= 100/h, both halves):')
  show(
    rows
      .filter((r) => r.flow >= 100)
      .sort((a, b) => Math.min(b.firstHalf, b.secondHalf) - Math.min(a.firstHalf, a.secondHalf))
      .slice(0, 10),
  )
  console.log('\nleast (>= 100/h):')
  show(
    rows
      .filter((r) => r.flow >= 100)
      .sort((a, b) => a.firstHalf + a.secondHalf - b.firstHalf - b.secondHalf)
      .slice(0, 8),
  )
}

if (process.argv[1]?.endsWith('restingOrders.ts')) main()
