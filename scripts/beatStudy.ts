/**
 * What predicts getting your order beaten? Reads a recording from
 * watchBazaar.ts, measures how often each item's best bid and best ask got
 * beaten, and checks that against what a single snapshot can tell you.
 *
 *   npm run beat-study                      # newest .data/watch-*.json
 *   npm run beat-study -- .data/watch-x.json
 */
import { readFileSync, readdirSync } from 'node:fs'
import { linearFit, median, quantile, spearman } from '../src/lib/quant/stats'
import type { WatchFile, WatchedItem } from './watchBazaar'

const MAX_GAP_S = 120

export interface SideStats {
  id: string
  side: 'bid' | 'ask'
  beats: number
  seconds: number
  beatsPerHour: number
  /** insta trades per hour that fill this side */
  flow: number
  /** orders within 0.5% of the best price */
  crowd: number
  /** orders at exactly the best price */
  top: number
  /** all orders on this side */
  orders: number
  price: number
}

/** Beat counts and average snapshot features for every item and side in a recording. */
export function measure(file: WatchFile): SideStats[] {
  const acc = new Map<string, SideStats & { samples: number }>()
  const get = (id: string, side: 'bid' | 'ask') => {
    const k = `${id}:${side}`
    let s = acc.get(k)
    if (!s) {
      s = {
        id,
        side,
        beats: 0,
        seconds: 0,
        beatsPerHour: 0,
        flow: 0,
        crowd: 0,
        top: 0,
        orders: 0,
        price: 0,
        samples: 0,
      }
      acc.set(k, s)
    }
    return s
  }
  const add = (s: SideStats & { samples: number }, it: WatchedItem) => {
    const bid = s.side === 'bid'
    s.flow += (bid ? it.instaSellsWeek : it.instaBuysWeek) / 168
    s.crowd += bid ? it.bidCrowd : it.askCrowd
    s.top += bid ? it.bidTop : it.askTop
    s.orders += bid ? it.bidOrders : it.askOrders
    s.price += bid ? it.bid : it.ask
    s.samples++
  }

  for (let i = 1; i < file.snapshots.length; i++) {
    const prev = file.snapshots[i - 1]
    const next = file.snapshots[i]
    const dt = (next.updatedAt - prev.updatedAt) / 1000
    if (!(dt > 0) || dt > MAX_GAP_S) continue
    const before = new Map(prev.items.map((x) => [x.id, x]))
    for (const it of next.items) {
      const old = before.get(it.id)
      if (!old || old.bid <= 0 || old.ask <= 0 || it.bid <= 0 || it.ask <= 0) continue
      const b = get(it.id, 'bid')
      const a = get(it.id, 'ask')
      b.seconds += dt
      a.seconds += dt
      if (it.bid > old.bid) b.beats++
      if (it.ask < old.ask) a.beats++
      add(b, it)
      add(a, it)
    }
  }

  return [...acc.values()].map(({ samples, ...s }) => ({
    ...s,
    beatsPerHour: s.seconds ? (s.beats / s.seconds) * 3600 : 0,
    flow: s.flow / samples,
    crowd: s.crowd / samples,
    top: s.top / samples,
    orders: s.orders / samples,
    price: s.price / samples,
  }))
}

const FEATURES = ['flow', 'crowd', 'top', 'orders', 'price'] as const

/** Rank correlation of beats/hour with each snapshot feature. */
export function correlations(rows: SideStats[]): Record<(typeof FEATURES)[number], number> {
  const y = rows.map((r) => r.beatsPerHour)
  return Object.fromEntries(
    FEATURES.map((f) => [
      f,
      spearman(
        rows.map((r) => r[f]),
        y,
      ),
    ]),
  ) as Record<(typeof FEATURES)[number], number>
}

/**
 * Does an item's beat rate in the first half of the recording predict the
 * second half? If it does, a rate measured live is worth more than any
 * snapshot-based guess. Returns the rank correlation per side.
 */
export function persistence(file: WatchFile, minFlow = 20): { bid: number; ask: number; n: number } {
  const mid = Math.floor(file.snapshots.length / 2)
  const first = measure({ snapshots: file.snapshots.slice(0, mid + 1) })
  const second = new Map(measure({ snapshots: file.snapshots.slice(mid) }).map((r) => [`${r.id}:${r.side}`, r]))
  const out = { bid: 0, ask: 0, n: 0 }
  for (const side of ['bid', 'ask'] as const) {
    const pairs = first
      .filter((r) => r.side === side && r.flow >= minFlow)
      .map((r) => [r.beatsPerHour, second.get(`${r.id}:${side}`)?.beatsPerHour] as const)
      .filter((p): p is readonly [number, number] => p[1] !== undefined)
    out[side] = spearman(
      pairs.map((p) => p[0]),
      pairs.map((p) => p[1]),
    )
    out.n = pairs.length
  }
  return out
}

const fmt = (x: number, d = 2) => (Math.abs(x) >= 1000 ? Math.round(x).toLocaleString() : x.toFixed(d))

function main() {
  const path =
    process.argv[2] ??
    `.data/${readdirSync('.data')
      .filter((f) => f.startsWith('watch-'))
      .sort()
      .pop()}`
  const file: WatchFile = JSON.parse(readFileSync(path, 'utf8'))
  const minutes = (file.snapshots.at(-1)!.updatedAt - file.snapshots[0].updatedAt) / 60_000
  const rows = measure(file).filter((r) => r.seconds > 0.8 * minutes * 60)
  console.log(`${path}: ${file.snapshots.length} snapshots over ${minutes.toFixed(1)} min, ${rows.length} item sides\n`)

  // only items you'd plausibly flip: some flow on this side
  const active = rows.filter((r) => r.flow >= 20)
  const bph = active.map((r) => r.beatsPerHour).sort((a, b) => a - b)
  console.log(`beats/hour for sides with >= 20 trades/h (n=${active.length}):`)
  console.log(
    `  p10 ${fmt(quantile(bph, 0.1))}  p25 ${fmt(quantile(bph, 0.25))}  median ${fmt(median(bph))}  p75 ${fmt(quantile(bph, 0.75))}  p90 ${fmt(quantile(bph, 0.9))}\n`,
  )

  console.log('Spearman correlation of beats/hour with each snapshot feature:')
  for (const side of ['bid', 'ask'] as const) {
    const c = correlations(active.filter((r) => r.side === side))
    console.log(`  ${side}: ${FEATURES.map((f) => `${f} ${c[f].toFixed(2)}`).join('   ')}`)
  }

  const pers = persistence(file)
  console.log(
    `\nfirst half vs second half beats/hour, rank correlation (n=${pers.n}): bid ${pers.bid.toFixed(2)}  ask ${pers.ask.toFixed(2)}`,
  )

  // log-log fits: beats/h ~ a * x^b, for the features that could serve as an estimate
  console.log('\nlog-log fits, beats/h = e^a * (x + 1)^b, with R² on log scale:')
  const ly = active.map((r) => Math.log(r.beatsPerHour + 1))
  const my = ly.reduce((s, v) => s + v, 0) / ly.length
  const ssTot = ly.reduce((s, v) => s + (v - my) ** 2, 0)
  for (const f of ['crowd', 'orders', 'flow'] as const) {
    const lx = active.map((r) => Math.log(r[f] + 1))
    const { a, b, residuals } = linearFit(lx, ly)
    const r2 = 1 - residuals.reduce((s, v) => s + v * v, 0) / ssTot
    console.log(`  ${f.padEnd(7)} a ${a.toFixed(3)}  b ${b.toFixed(3)}  R² ${r2.toFixed(3)}`)
  }

  // the items worth flipping by this measure: lots of flow per time you get beaten
  console.log('\nmost trades per beat (both sides, >= 100 trades/h on each):')
  const byId = new Map<string, SideStats[]>()
  for (const r of rows) byId.set(r.id, [...(byId.get(r.id) ?? []), r])
  const pairs = [...byId.values()]
    .filter((s) => s.length === 2 && s.every((r) => r.flow >= 100))
    .map((s) => {
      const [b, a] = s[0].side === 'bid' ? s : [s[1], s[0]]
      const perBeat = (r: SideStats) => r.flow / Math.max(r.beatsPerHour, 1 / (r.seconds / 3600))
      return { id: b.id, b, a, score: Math.min(perBeat(b), perBeat(a)) }
    })
    .sort((x, y) => y.score - x.score)
  for (const p of pairs.slice(0, 15))
    console.log(
      `  ${p.id.padEnd(32)} trades/beat ${fmt(p.score, 0).padStart(8)}   bid beats/h ${fmt(p.b.beatsPerHour, 1).padStart(6)}  ask beats/h ${fmt(p.a.beatsPerHour, 1).padStart(6)}  flow ${fmt(p.b.flow, 0)}/${fmt(p.a.flow, 0)}`,
    )
  console.log('\nmost beaten (>= 100 trades/h):')
  for (const p of [...pairs]
    .sort((x, y) => y.b.beatsPerHour + y.a.beatsPerHour - x.b.beatsPerHour - x.a.beatsPerHour)
    .slice(0, 10))
    console.log(
      `  ${p.id.padEnd(32)} bid beats/h ${fmt(p.b.beatsPerHour, 1).padStart(6)}  ask beats/h ${fmt(p.a.beatsPerHour, 1).padStart(6)}  crowd ${fmt(p.b.crowd, 1)}/${fmt(p.a.crowd, 1)}  flow ${fmt(p.b.flow, 0)}/${fmt(p.a.flow, 0)}`,
    )
}

if (process.argv[1]?.endsWith('beatStudy.ts')) main()
