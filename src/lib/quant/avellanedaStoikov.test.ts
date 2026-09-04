import {
  asQuotes,
  calibrateK,
  inventoryLadder,
  inventoryRisk,
  optimalSpread,
  riskAdjustedEdge,
} from './avellanedaStoikov'

const base = { mid: 1000, sigma: 0.05, gamma: 2, tau: 4, k: 50 }

describe('Avellaneda-Stoikov', () => {
  it('quotes symmetrically around the mid with no inventory', () => {
    const q = asQuotes({ ...base, q: 0 })
    expect(q.reservation).toBe(1000)
    expect(q.bid * q.ask).toBeCloseTo(1000 * 1000, 6) // symmetric in log space
    expect(Math.log(q.ask / q.bid)).toBeCloseTo(q.spread, 10)
  })

  it('shades quotes down when long and up when short', () => {
    const long = asQuotes({ ...base, q: 3 })
    const short = asQuotes({ ...base, q: -3 })
    expect(long.reservation).toBeLessThan(1000)
    expect(short.reservation).toBeGreaterThan(1000)
    expect(long.ask).toBeLessThan(short.ask)
  })

  it('spread widens with volatility and horizon', () => {
    expect(optimalSpread({ ...base, sigma: 0.1 })).toBeGreaterThan(optimalSpread(base))
    expect(optimalSpread({ ...base, tau: 8 })).toBeGreaterThan(optimalSpread(base))
  })

  it('inventory risk is gamma sigma^2 tau', () => {
    expect(inventoryRisk(2, 0.05, 4)).toBeCloseTo(0.02, 12)
  })
})

describe('calibrateK', () => {
  it('reproduces the market spread at zero inventory', () => {
    const k = calibrateK(0.08, base.gamma, base.sigma, base.tau)!
    expect(optimalSpread({ ...base, k })).toBeCloseTo(0.08, 10)
  })

  it('returns null if the spread is eaten by inventory risk', () => {
    expect(calibrateK(0.01, base.gamma, base.sigma, base.tau)).toBeNull()
  })
})

describe('riskAdjustedEdge', () => {
  it('is spread minus tax minus inventory risk', () => {
    expect(riskAdjustedEdge(0.1, 0.0125, 2, 0.05, 4)).toBeCloseTo(0.1 - 0.0125 - 0.02, 12)
  })
})

describe('inventoryLadder', () => {
  it('reservation price falls as inventory rises', () => {
    const ladder = inventoryLadder(base, [-2, 0, 2])
    expect(ladder.map((r) => r.q)).toEqual([-2, 0, 2])
    expect(ladder[0].reservation).toBeGreaterThan(ladder[1].reservation)
    expect(ladder[1].reservation).toBeGreaterThan(ladder[2].reservation)
  })
})
