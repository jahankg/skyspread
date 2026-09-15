import {
  fetchHistory,
  normalizeHistory,
  parseTimestamp,
  toCandles,
  toSpreadBars,
  type HistoryPoint,
  type RawHistoryPoint,
} from './history'

function raw(timestamp: string, sell: number, buy: number): RawHistoryPoint {
  return { timestamp, sell, buy, maxSell: sell, minSell: sell, maxBuy: buy, minBuy: buy, buyVolume: 0, sellVolume: 0 }
}

function pt(time: number, bid: number, ask = bid + 10): HistoryPoint {
  return { time, bid, ask, bidHigh: bid, bidLow: bid, askHigh: ask, askLow: ask }
}

describe('parseTimestamp', () => {
  it('reads zone-less timestamps as UTC', () => {
    expect(parseTimestamp('2026-08-17T19:00:00')).toBe(Date.UTC(2026, 7, 17, 19) / 1000)
  })

  it('leaves explicit zones alone', () => {
    expect(parseTimestamp('2026-08-17T19:00:00Z')).toBe(Date.UTC(2026, 7, 17, 19) / 1000)
    expect(parseTimestamp('2026-08-17T19:00:00+01:00')).toBe(Date.UTC(2026, 7, 17, 18) / 1000)
  })
})

describe('normalizeHistory', () => {
  it('maps sell -> bid and buy -> ask, sorted oldest first', () => {
    const out = normalizeHistory([raw('2026-08-17T19:05:00', 10, 12), raw('2026-08-17T19:00:00', 9, 11)])
    expect(out.map((p) => p.bid)).toEqual([9, 10])
    expect(out[0].ask).toBe(11)
  })

  it('keeps weekly volume when the source has it', () => {
    const [p] = normalizeHistory([{ ...raw('2026-08-17T19:00:00', 10, 12), buyMovingWeek: 500, sellMovingWeek: 700 }])
    expect(p).toMatchObject({ buysWeek: 500, sellsWeek: 700 })
    expect('buysWeek' in normalizeHistory([raw('2026-08-17T19:00:00', 10, 12)])[0]).toBe(false)
  })

  it('drops samples with a zero price', () => {
    expect(normalizeHistory([raw('2026-08-17T19:00:00', 0, 12)])).toEqual([])
  })

  it('works for hourly samples that have no min/max fields', () => {
    const [p] = normalizeHistory([{ timestamp: '2026-08-17T19:00:00', sell: 10, buy: 12 }])
    expect(p).toMatchObject({ bidHigh: 10, bidLow: 10, askHigh: 12, askLow: 12 })
  })

  it('keeps high/low consistent with the close even if min fields are 0', () => {
    const r = { ...raw('2026-08-17T19:00:00', 10, 12), minSell: 0, maxBuy: 11 }
    const [p] = normalizeHistory([r])
    expect(p.bidLow).toBe(10)
    expect(p.askHigh).toBe(12)
  })
})

describe('fetchHistory', () => {
  it('hits the proxy route and normalizes', async () => {
    const fake = vi.fn().mockResolvedValue(Response.json([raw('2026-08-17T19:00:00', 9, 11)]))
    const out = await fetchHistory('ENCHANTED_DIAMOND', 'day', fake)
    expect(fake.mock.calls[0][0]).toBe('/api/history/ENCHANTED_DIAMOND/day')
    expect(out.points).toHaveLength(1)
    expect(out.source).toBe('coflnet')
  })

  it('recognises the archive source', async () => {
    const res = Response.json([], { headers: { 'x-history-source': 'archive' } })
    expect((await fetchHistory('X', 'month', vi.fn().mockResolvedValue(res))).source).toBe('archive')
  })

  it('reports when the data came from the recorder', async () => {
    const res = Response.json([], { headers: { 'x-history-source': 'recorder' } })
    const out = await fetchHistory('X', 'hour', vi.fn().mockResolvedValue(res))
    expect(out.source).toBe('recorder')
  })

  it('throws on a bad status', async () => {
    const fake = vi.fn().mockResolvedValue(new Response('', { status: 502 }))
    await expect(fetchHistory('X', 'hour', fake)).rejects.toThrow('502')
  })
})

describe('toCandles', () => {
  it('buckets samples into OHLC', () => {
    const pts = [pt(0, 10), pt(20, 14), pt(40, 8), pt(59, 12), pt(60, 11)]
    expect(toCandles(pts, 'bid', 60)).toEqual([
      { time: 0, open: 10, high: 14, low: 8, close: 12 },
      { time: 60, open: 12, high: 12, low: 11, close: 11 },
    ])
  })

  it('uses the ask side or the midpoint when asked', () => {
    const pts = [pt(0, 10, 20)]
    expect(toCandles(pts, 'ask', 60)[0].close).toBe(20)
    expect(toCandles(pts, 'mid', 60)[0].close).toBe(15)
  })

  it('returns nothing for no data', () => {
    expect(toCandles([], 'bid', 60)).toEqual([])
  })
})

describe('toSpreadBars', () => {
  it('keeps the last spread in each bucket', () => {
    const bars = toSpreadBars([pt(0, 100, 110), pt(30, 100, 105), pt(60, 50, 60)], 60)
    expect(bars).toEqual([
      { time: 0, value: 0.05 },
      { time: 60, value: 0.2 },
    ])
  })
})
