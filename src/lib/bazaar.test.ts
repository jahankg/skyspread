import {
  BAZAAR_URL,
  fetchBazaar,
  fetchItemNames,
  normalizeProduct,
  parseBazaar,
  prettifyId,
  stripColorCodes,
} from './bazaar'
import { rawProduct } from '../test/fixtures'

describe('prettifyId', () => {
  it('title-cases underscore ids', () => {
    expect(prettifyId('ENCHANTED_RAW_BEEF')).toBe('Enchanted Raw Beef')
  })

  it('handles colon variants like INK_SACK:3', () => {
    expect(prettifyId('INK_SACK:3')).toBe('Ink Sack 3')
  })
})

describe('stripColorCodes', () => {
  it('removes section-sign codes', () => {
    expect(stripColorCodes('§6Golden §lTooth')).toBe('Golden Tooth')
  })
})

describe('normalizeProduct', () => {
  it('maps sell_summary to bids and buy_summary to asks', () => {
    const p = normalizeProduct(rawProduct())
    expect(p.bid).toBe(1279)
    expect(p.ask).toBe(1418.8)
    expect(p.bids).toHaveLength(2)
    expect(p.instaSellsWeek).toBe(22971426)
    expect(p.instaBuysWeek).toBe(5076714)
    expect(p.bidOrderCount).toBe(190)
  })

  it('uses the name map when available', () => {
    expect(normalizeProduct(rawProduct(), { ENCHANTED_DIAMOND: 'Ench Diamond' }).name).toBe('Ench Diamond')
    expect(normalizeProduct(rawProduct()).name).toBe('Enchanted Diamond')
  })

  it('treats an empty book side as price 0', () => {
    const p = normalizeProduct(rawProduct({ sell_summary: [], buy_summary: [] }))
    expect(p.bid).toBe(0)
    expect(p.ask).toBe(0)
  })
})

describe('parseBazaar', () => {
  it('throws when hypixel reports failure', () => {
    expect(() => parseBazaar({ success: false, lastUpdated: 0, products: {} })).toThrow()
  })

  it('returns every product', () => {
    const snap = parseBazaar({ success: true, lastUpdated: 42, products: { A: rawProduct(), B: rawProduct() } })
    expect(snap.updatedAt).toBe(42)
    expect(snap.products).toHaveLength(2)
  })
})

describe('fetchBazaar', () => {
  it('rejects on a non-200', async () => {
    const fake = vi.fn().mockResolvedValue(new Response('nope', { status: 503 }))
    await expect(fetchBazaar({}, fake)).rejects.toThrow('503')
  })

  it('parses a good response', async () => {
    const body = { success: true, lastUpdated: 1, products: { ENCHANTED_DIAMOND: rawProduct() } }
    const fake = vi.fn().mockResolvedValue(Response.json(body))
    const snap = await fetchBazaar({}, fake)
    expect(snap.products[0].id).toBe('ENCHANTED_DIAMOND')
    expect(fake).toHaveBeenCalledWith(BAZAAR_URL, { cache: 'no-cache' })
  })
})

describe('fetchItemNames', () => {
  beforeEach(() => localStorage.clear())

  it('builds a clean id -> name map and caches it', async () => {
    const fake = vi.fn().mockResolvedValue(Response.json({ items: [{ id: 'A', name: '§aApple' }] }))
    expect(await fetchItemNames(fake)).toEqual({ A: 'Apple' })
    expect(await fetchItemNames(fake)).toEqual({ A: 'Apple' })
    expect(fake).toHaveBeenCalledTimes(1)
  })

  it('returns an empty map if the request blows up', async () => {
    const fake = vi.fn().mockRejectedValue(new Error('offline'))
    expect(await fetchItemNames(fake)).toEqual({})
  })
})
