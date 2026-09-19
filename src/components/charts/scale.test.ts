import { linear, nearestIndex, niceTicks, spreadLabels } from './scale'

test('linear maps domain to range', () => {
  const s = linear(0, 10, 100, 200)
  expect(s(0)).toBe(100)
  expect(s(5)).toBe(150)
  // flat domain doesn't divide by zero
  expect(linear(3, 3, 0, 10)(3)).toBe(0)
})

test('niceTicks picks round steps', () => {
  expect(niceTicks(0, 1)).toEqual([0, 0.5, 1])
  expect(niceTicks(0, 100)).toEqual([0, 50, 100])
  expect(niceTicks(-3, 7, 5)).toEqual([-2, 0, 2, 4, 6])
  expect(niceTicks(5, 5)).toEqual([5])
  expect(niceTicks(NaN, 1)).toEqual([])
})

test('nearestIndex', () => {
  expect(nearestIndex([0, 1, 2, 3], 2.4)).toBe(2)
  expect(nearestIndex([0, 1, 2, 3], 99)).toBe(3)
})

describe('spreadLabels', () => {
  it('leaves labels that are already apart alone', () => {
    expect(spreadLabels([10, 50, 90], 12, 0, 100)).toEqual([10, 50, 90])
  })

  it('pushes close labels apart, keeping their order', () => {
    const out = spreadLabels([40, 42], 12, 0, 100)
    expect(out[1] - out[0]).toBeGreaterThanOrEqual(12)
    expect(out[0]).toBe(40)
  })

  it('works regardless of input order', () => {
    const out = spreadLabels([42, 40], 12, 0, 100)
    expect(out[0] - out[1]).toBeGreaterThanOrEqual(12)
  })

  it('stays inside the plot', () => {
    const out = spreadLabels([98, 99, 100], 12, 0, 100)
    expect(Math.max(...out)).toBeLessThanOrEqual(100)
    expect(out).toEqual([76, 88, 100])
  })
})
