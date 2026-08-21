/** One price level in the order book, as Hypixel sends it. */
export interface OrderLevel {
  amount: number
  pricePerUnit: number
  orders: number
}

export interface RawQuickStatus {
  productId: string
  sellPrice: number
  sellVolume: number
  sellMovingWeek: number
  sellOrders: number
  buyPrice: number
  buyVolume: number
  buyMovingWeek: number
  buyOrders: number
}

export interface RawProduct {
  product_id: string
  sell_summary: OrderLevel[]
  buy_summary: OrderLevel[]
  quick_status: RawQuickStatus
}

export interface RawBazaarResponse {
  success: boolean
  lastUpdated: number
  products: Record<string, RawProduct>
}

/**
 * A bazaar product with the confusing Hypixel field names translated.
 *
 * Hypixel names things from the insta-buyer's point of view, so `sell_summary`
 * is actually the list of buy orders. Everything here is named from the
 * market maker's side instead: bids are buy orders, asks are sell offers.
 */
export interface Product {
  id: string
  name: string
  /** Highest buy order. 0 if nobody has a buy order up. */
  bid: number
  /** Lowest sell offer. 0 if nobody is selling. */
  ask: number
  bids: OrderLevel[]
  asks: OrderLevel[]
  /** Total units sitting in buy orders / sell offers. */
  bidDepth: number
  askDepth: number
  bidOrderCount: number
  askOrderCount: number
  /** Units insta-bought in the last 7 days. These fill sell offers. */
  instaBuysWeek: number
  /** Units insta-sold in the last 7 days. These fill buy orders. */
  instaSellsWeek: number
}

export interface BazaarSnapshot {
  updatedAt: number
  products: Product[]
}
