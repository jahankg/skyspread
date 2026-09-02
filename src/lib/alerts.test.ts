import { freshAlerts, marginAlerts, positionAlerts, statusByFlip, type Alert } from './alerts'
import { markBought, openFlip } from './journal'
import { DEFAULT_SETTINGS, scoreProduct } from './score'
import { product } from '../test/fixtures'

const p = product({ id: 'A', name: 'Apple', bid: 100, ask: 120 })
const byId = new Map([['A', p]])
const buying = (buyPrice: number) => openFlip({ itemId: 'A', itemName: 'Apple', qty: 1, buyPrice }, 0, 'f')

describe('positionAlerts', () => {
  it('flags a buy order that got outbid', () => {
    const [a] = positionAlerts([buying(99.9)], byId)
    expect(a).toMatchObject({ kind: 'outbid', flipId: 'f', key: 'f:outbid:100' })
    expect(a.message).toContain('100.0')
  })

  it('does not flag when you are the top bid or tied', () => {
    expect(positionAlerts([buying(100)], byId)).toEqual([])
    expect(positionAlerts([buying(100.1)], byId)).toEqual([])
  })

  it('flags a sell offer that got undercut', () => {
    const f = markBought(buying(90), 121)
    expect(positionAlerts([f], byId)[0]).toMatchObject({ kind: 'undercut', key: 'f:undercut:120' })
    expect(positionAlerts([markBought(buying(90), 120)], byId)).toEqual([])
  })

  it('ignores items missing from the snapshot', () => {
    expect(positionAlerts([{ ...buying(1), itemId: 'GONE' }], byId)).toEqual([])
  })
})

describe('marginAlerts', () => {
  const scored = new Map([
    ['A', scoreProduct(p, DEFAULT_SETTINGS)], // ~18% margin
    ['W', scoreProduct(product({ id: 'W', bid: 100, ask: 500 }), DEFAULT_SETTINGS)], // suspicious
  ])

  it('fires above the threshold', () => {
    expect(marginAlerts(['A'], scored, 0.1)).toHaveLength(1)
    expect(marginAlerts(['A'], scored, 0.5)).toHaveLength(0)
  })

  it('is off at 0 and skips flagged items', () => {
    expect(marginAlerts(['A'], scored, 0)).toEqual([])
    expect(marginAlerts(['W'], scored, 0.1)).toEqual([])
  })
})

describe('freshAlerts / statusByFlip', () => {
  const a: Alert = { key: 'k1', kind: 'outbid', itemId: 'A', itemName: 'Apple', message: '', flipId: 'f' }
  const b: Alert = { key: 'k2', kind: 'margin', itemId: 'B', itemName: 'B', message: '' }

  it('only returns alerts not seen before', () => {
    expect(freshAlerts(new Set(['k1']), [a, b])).toEqual([b])
  })

  it('maps flips to their alert kind', () => {
    expect(statusByFlip([a, b])).toEqual({ f: 'outbid' })
  })
})
