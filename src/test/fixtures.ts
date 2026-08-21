import type { OrderLevel, Product, RawProduct } from '../lib/types'

export function level(pricePerUnit: number, amount = 100, orders = 1): OrderLevel {
  return { pricePerUnit, amount, orders }
}

export function rawProduct(overrides: Partial<RawProduct> = {}): RawProduct {
  return {
    product_id: 'ENCHANTED_DIAMOND',
    sell_summary: [level(1279, 7527), level(1278.9, 48116)],
    buy_summary: [level(1418.8, 4), level(1418.9, 297)],
    quick_status: {
      productId: 'ENCHANTED_DIAMOND',
      sellPrice: 1278.7,
      sellVolume: 7169893,
      sellMovingWeek: 22971426,
      sellOrders: 190,
      buyPrice: 1436.9,
      buyVolume: 1701259,
      buyMovingWeek: 5076714,
      buyOrders: 211,
    },
    ...overrides,
  }
}

export function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'TEST_ITEM',
    name: 'Test Item',
    bid: 100,
    ask: 120,
    bids: [level(100), level(99.9)],
    asks: [level(120), level(120.1)],
    bidDepth: 50_000,
    askDepth: 50_000,
    bidOrderCount: 20,
    askOrderCount: 20,
    instaBuysWeek: 168_000,
    instaSellsWeek: 168_000,
    ...overrides,
  }
}
