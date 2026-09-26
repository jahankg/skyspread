import {
  BEAT_MEMORY_S,
  beaten,
  beatsPerHour,
  correctedRate,
  recordSnapshot,
  unitsAhead,
  type BeatLog,
} from './undercuts'

const snap = (t: number, bid: number, ask: number, id = 'A') => ({
  updatedAt: t * 1000,
  products: [{ id, bid, ask }],
})

describe('beaten', () => {
  it('a higher buy order beats the bid, a lower sell offer beats the ask', () => {
    expect(beaten({ bid: 10, ask: 12 }, { bid: 10.1, ask: 11.9 })).toEqual({ bid: true, ask: true })
  })

  it('fills and cancels move prices the other way and are not beats', () => {
    expect(beaten({ bid: 10, ask: 12 }, { bid: 9.9, ask: 12.1 })).toEqual({ bid: false, ask: false })
    expect(beaten({ bid: 10, ask: 12 }, { bid: 10, ask: 12 })).toEqual({ bid: false, ask: false })
  })

  it('ignores a side that was or became empty', () => {
    expect(beaten({ bid: 0, ask: 0 }, { bid: 5, ask: 6 })).toEqual({ bid: false, ask: false })
    expect(beaten({ bid: 5, ask: 6 }, { bid: 5, ask: 0 }).ask).toBe(false)
  })
})

describe('recordSnapshot', () => {
  it('counts beats and observed time', () => {
    let log: BeatLog = {}
    log = recordSnapshot(log, snap(0, 10, 12), snap(20, 10.1, 12))
    log = recordSnapshot(log, snap(20, 10.1, 12), snap(40, 10.1, 11.9))
    expect(log.A.bidBeats).toBeCloseTo(1, 1)
    expect(log.A.askBeats).toBeCloseTo(1, 2)
    expect(log.A.seconds).toBeCloseTo(40, 0)
  })

  it('forgets old activity', () => {
    let log: BeatLog = recordSnapshot({}, snap(0, 10, 12), snap(20, 10.1, 12))
    // an hour of nothing happening later
    for (let t = 20; t < 20 + BEAT_MEMORY_S; t += 20)
      log = recordSnapshot(log, snap(t, 10.1, 12), snap(t + 20, 10.1, 12))
    expect(log.A.bidBeats).toBeCloseTo(Math.exp(-1), 1)
  })

  it('skips pairs that are too far apart or out of order', () => {
    const log = { A: { bidBeats: 1, askBeats: 0, bidUnits: 0, askUnits: 0, seconds: 100 } }
    expect(recordSnapshot(log, snap(0, 10, 12), snap(600, 11, 12))).toBe(log)
    expect(recordSnapshot(log, snap(20, 10, 12), snap(0, 11, 12))).toBe(log)
  })

  it('drops items that disappeared from the bazaar', () => {
    const log = recordSnapshot(
      { A: { bidBeats: 1, askBeats: 0, bidUnits: 0, askUnits: 0, seconds: 100 } },
      snap(0, 1, 2, 'B'),
      snap(20, 1, 2, 'B'),
    )
    expect(log.A).toBeUndefined()
    expect(log.B.seconds).toBe(20)
  })
})

describe('beatsPerHour', () => {
  it('turns counts into an hourly rate once there is enough data', () => {
    const r = beatsPerHour({ bidBeats: 5, askBeats: 10, bidUnits: 0, askUnits: 0, seconds: 1800 })!
    // a few beats in 90 snapshots: the correction barely matters
    expect(r.bid).toBeGreaterThan(10)
    expect(r.bid).toBeLessThan(11)
    expect(r.ask).toBeGreaterThan(20)
    expect(r.ask).toBeLessThan(22)
  })

  it('is null for items we have barely watched', () => {
    expect(beatsPerHour({ bidBeats: 5, askBeats: 10, bidUnits: 0, askUnits: 0, seconds: 60 })).toBeNull()
    expect(beatsPerHour(undefined)).toBeNull()
  })
})

describe('correctedRate', () => {
  it('is the plain rate when beats are rare', () => {
    expect(correctedRate(1, 3600)).toBeCloseTo(1, 1)
  })

  it('scales up items beaten in most snapshots, since one snapshot hides several beats', () => {
    // beaten in half of all 20s windows: raw 90/h, really about 125/h
    expect(correctedRate(90, 3600)).toBeCloseTo(-Math.log(0.5) * 180, 5)
    expect(correctedRate(90, 3600)).toBeGreaterThan(120)
  })

  it('stays finite when every snapshot had a beat', () => {
    expect(Number.isFinite(correctedRate(180, 3600))).toBe(true)
  })
})

describe('unitsAhead', () => {
  const lv = (pricePerUnit: number, amount: number) => ({ pricePerUnit, amount, orders: 1 })

  it('adds up bid levels above the old best', () => {
    expect(unitsAhead([lv(10.3, 2), lv(10.2, 3), lv(10, 50)], 10, 'bid')).toBe(5)
  })

  it('adds up ask levels below the old best', () => {
    expect(unitsAhead([lv(11.8, 1), lv(12, 9)], 12, 'ask')).toBe(1)
  })

  it('is 0 without levels', () => {
    expect(unitsAhead(undefined, 10, 'bid')).toBe(0)
  })
})

test('beatsPerHour reports jumped-ahead units per hour', () => {
  // 3 beats of 4 units each over an hour
  const r = beatsPerHour({ bidBeats: 3, askBeats: 0, bidUnits: 12, askUnits: 0, seconds: 3600 })!
  expect(r.bidJump).toBeCloseTo(4 * r.bid)
  expect(r.askJump).toBe(0)
})

test('an entry from an older format without units is read as zeros, not NaN', () => {
  const old = { A: { bidBeats: 2, askBeats: 1, seconds: 600 } } as unknown as BeatLog
  const log = recordSnapshot(old, snap(0, 10, 12), snap(20, 10, 12))
  expect(log.A.bidUnits).toBe(0)
  expect(Number.isFinite(log.A.bidBeats)).toBe(true)
})
