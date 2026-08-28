// @vitest-environment node
import {
  SHARDS,
  appendSamples,
  dayOf,
  hoursBetween,
  itemKey,
  parseShard,
  shardKey,
  shardOf,
} from '../../collector/shards'

describe('shardOf', () => {
  it('is stable and in range', () => {
    expect(shardOf('ENCHANTED_DIAMOND')).toBe(shardOf('ENCHANTED_DIAMOND'))
    for (const id of ['A', 'BOOSTER_COOKIE', 'INK_SACK:3']) {
      expect(shardOf(id)).toBeGreaterThanOrEqual(0)
      expect(shardOf(id)).toBeLessThan(SHARDS)
    }
  })

  it('spreads ids across shards reasonably evenly', () => {
    const counts = new Array(SHARDS).fill(0)
    for (let i = 0; i < 2200; i++) counts[shardOf(`ITEM_${i}`)]++
    expect(Math.max(...counts)).toBeLessThan(70) // ~34 expected per shard
    expect(Math.min(...counts)).toBeGreaterThan(10)
  })
})

describe('keys', () => {
  const ts = Date.UTC(2026, 7, 17, 19, 42) / 1000
  it('builds hourly shard and item keys', () => {
    expect(shardKey(ts, 7)).toBe('shards/2026-08-17/19/07.json')
    expect(itemKey('ENCHANTED_DIAMOND')).toBe('items/ENCHANTED_DIAMOND.json')
    expect(dayOf(ts)).toBe('2026-08-17')
  })

  it('lists the hours in a range', () => {
    const start = Date.UTC(2026, 7, 17, 18, 30) / 1000
    expect(hoursBetween(start, start + 3600)).toEqual([start - 1800, start + 1800])
  })
})

describe('shard files', () => {
  it('parses missing or junk files as empty', () => {
    expect(parseShard(null)).toEqual({ v: 1, items: {} })
    expect(parseShard('{}')).toEqual({ v: 1, items: {} })
  })

  it('appends, and replaces a sample with the same timestamp', () => {
    let f = appendSamples(parseShard(null), { A: [60, 1, 2, 3, 4] })
    f = appendSamples(f, { A: [120, 5, 6, 7, 8], B: [120, 1, 1, 1, 1] })
    f = appendSamples(f, { A: [120, 9, 9, 9, 9] })
    expect(f.items.A).toEqual([
      [60, 1, 2, 3, 4],
      [120, 9, 9, 9, 9],
    ])
    expect(f.items.B).toHaveLength(1)
  })
})
