import { applyEvents, parseLine, parseLog, parseMessage, type LogEvent } from './chatlog'
import { openFlip } from './journal'

describe('parseMessage', () => {
  // examples from SkyHanni's REGEX-TEST comments
  it.each([
    [
      '[Bazaar] Buy Order Setup! 50x Enchanted Iron Ingot for 26,085 coins.',
      { kind: 'buy-setup', qty: 50, item: 'Enchanted Iron Ingot', total: 26085 },
    ],
    [
      '[Bazaar] Sell Offer Setup! 447,199x Spider Essence for 486,999,711 coins.',
      { kind: 'sell-setup', qty: 447199, item: 'Spider Essence', total: 486999711 },
    ],
    [
      '[Bazaar] Bought 1x Small Storage for 3,999.5 coins!',
      { kind: 'insta-buy', qty: 1, item: 'Small Storage', total: 3999.5 },
    ],
    ['[Bazaar] Sold 1x Coal for 4.2 coins!', { kind: 'insta-sell', qty: 1, item: 'Coal', total: 4.2 }],
    [
      '[Bazaar] Order Flipped! 5x Coal for 13.0 coins of total expected profit.',
      { kind: 'flipped', qty: 5, item: 'Coal', profit: 13 },
    ],
    [
      '[Bazaar] Claimed 24x Nessie Shard worth 4.8M coins bought for 202k each!',
      { kind: 'claimed-items', qty: 24, item: 'Nessie Shard' },
    ],
    ['[Bazaar] Cancelled! Refunded 12,345 coins from cancelling Buy Order!', { kind: 'cancelled-buy', coins: 12345 }],
    [
      '[Bazaar] Your Buy Order for 64x Wither Catalyst was filled!',
      { kind: 'buy-filled', qty: 64, item: 'Wither Catalyst' },
    ],
    [
      '[Bazaar] Claimed 90,000 coins from selling 64x Coal at 1,406.3 each!',
      { kind: 'claimed-coins', qty: 64, item: 'Coal', each: 1406.3 },
    ],
  ])('%s', (text, expected) => {
    expect(parseMessage(text)).toEqual(expected)
  })

  it('ignores non-bazaar chat', () => {
    expect(parseMessage('[Bazaar] Putting goods in escrow...')).toBeNull()
    expect(parseMessage('Guild > someone: hi')).toBeNull()
  })
})

describe('parseLine', () => {
  it('pulls the time and strips colour codes', () => {
    expect(
      parseLine(
        '[20:14:03] [Render thread/INFO]: [CHAT] §6[Bazaar] §r§7Buy Order Setup! §r§a1§r§7x Coal for 4.4 coins.',
      ),
    ).toEqual({
      time: '20:14:03',
      text: '[Bazaar] Buy Order Setup! 1x Coal for 4.4 coins.',
    })
  })

  it('ignores lines that are not chat', () => {
    expect(parseLine('[20:14:03] [Render thread/INFO]: Loaded 7 advancements')).toBeNull()
  })
})

describe('parseLog', () => {
  const modified = new Date(2026, 7, 17, 20, 30).getTime()

  it('dates lines from the file and keeps a stable key', () => {
    const log = [
      '[20:14:03] [Render thread/INFO]: [CHAT] [Bazaar] Buy Order Setup! 1x Coal for 4.4 coins.',
      '[20:14:05] [Render thread/INFO]: [CHAT] hello',
    ].join('\n')
    const [e] = parseLog(log, modified)
    expect(e.at).toBe(new Date(2026, 7, 17, 20, 14, 3).getTime())
    expect(parseLog(log, modified)[0].key).toBe(e.key)
  })

  it('treats times later than the file as the previous day', () => {
    const [e] = parseLog('[23:50:00] [main/INFO]: [CHAT] [Bazaar] Sold 1x Coal for 4.2 coins!', modified)
    expect(e.at).toBe(new Date(2026, 7, 16, 23, 50).getTime())
  })
})

describe('applyEvents', () => {
  const names: Record<string, string> = { Coal: 'COAL', 'Wither Catalyst': 'WITHER_CATALYST' }
  const resolve = (n: string) => (names[n] ? { id: names[n], name: n } : null)
  let t = 0
  const ev = (text: string): LogEvent => {
    t += 1000
    return { key: `k${t}`, at: t, event: parseMessage(text)! }
  }

  it('follows a flip from setup to sold', () => {
    const events = [
      ev('[Bazaar] Buy Order Setup! 64x Coal for 256 coins.'),
      ev('[Bazaar] Your Buy Order for 64x Coal was filled!'),
      ev('[Bazaar] Claimed 64x Coal worth 256 coins bought for 4 each!'),
      ev('[Bazaar] Sell Offer Setup! 64x Coal for 320 coins.'),
      ev('[Bazaar] Claimed 315 coins from selling 64x Coal at 5 each!'),
    ]
    const r = applyEvents([], events, resolve, 0.0125)
    expect(r.flips).toHaveLength(1)
    expect(r.flips[0]).toMatchObject({
      itemId: 'COAL',
      qty: 64,
      buyPrice: 4,
      sellPrice: 5,
      phase: 'closed',
      note: 'from chat log',
    })
    // the claim after "filled" has nothing left to move, that's expected
    expect(r.skipped.map((s) => s.reason)).toEqual(['no open buy order for this item'])
  })

  it('order flipped moves straight to selling with a listing price', () => {
    const r = applyEvents(
      [],
      [
        ev('[Bazaar] Buy Order Setup! 5x Coal for 20 coins.'),
        ev('[Bazaar] Order Flipped! 5x Coal for 13.0 coins of total expected profit.'),
      ],
      resolve,
      0,
    )
    expect(r.flips[0]).toMatchObject({ phase: 'selling', sellPrice: 6.6 })
  })

  it('a cancelled buy order removes the flip whose total matches the refund', () => {
    const keep = openFlip({ itemId: 'COAL', itemName: 'Coal', qty: 10, buyPrice: 4 }, 0, 'keep')
    const drop = openFlip(
      { itemId: 'WITHER_CATALYST', itemName: 'Wither Catalyst', qty: 2, buyPrice: 3_500_000 },
      0,
      'drop',
    )
    const r = applyEvents(
      [keep, drop],
      [ev('[Bazaar] Cancelled! Refunded 7,000,000 coins from cancelling Buy Order!')],
      resolve,
      0,
    )
    expect(r.flips.map((f) => f.id)).toEqual(['keep'])
  })

  it('skips instant trades, unknown items and already-seen lines', () => {
    const seenOne = ev('[Bazaar] Buy Order Setup! 1x Coal for 4 coins.')
    const r = applyEvents(
      [],
      [
        seenOne,
        ev('[Bazaar] Sold 1x Coal for 4.2 coins!'),
        ev('[Bazaar] Buy Order Setup! 1x Mystery Thing for 4 coins.'),
      ],
      resolve,
      0,
      new Set([seenOne.key]),
    )
    expect(r.flips).toEqual([])
    expect(r.skipped.map((s) => s.reason)).toEqual(['instant trade, not a flip', 'unknown item "Mystery Thing"'])
  })

  it('does not close a flip with no known sale price', () => {
    const r = applyEvents(
      [],
      [
        ev('[Bazaar] Buy Order Setup! 1x Coal for 4 coins.'),
        ev('[Bazaar] Your Buy Order for 1x Coal was filled!'),
        ev('[Bazaar] Your Sell Offer for 1x Coal was filled!'),
      ],
      resolve,
      0,
    )
    expect(r.flips[0].phase).toBe('selling')
    expect(r.skipped.at(-1)!.reason).toBe('sold, but no listing price is known')
  })
})
