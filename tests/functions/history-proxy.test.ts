// @vitest-environment node
import { onRequestGet, upstreamUrl } from '../../functions/api/history/[item]/[range]'

describe('upstreamUrl', () => {
  it('builds the coflnet url', () => {
    expect(upstreamUrl('ENCHANTED_DIAMOND', 'day')).toBe(
      'https://sky.coflnet.com/api/bazaar/ENCHANTED_DIAMOND/history/day',
    )
  })

  it.each([
    ['ENCHANTED_DIAMOND', 'year'],
    ['../../etc', 'day'],
    ['lowercase', 'day'],
    ['', 'hour'],
  ])('rejects %s / %s', (item, range) => {
    expect(upstreamUrl(item, range)).toBeNull()
  })
})

describe('onRequestGet', () => {
  it('400s on bad params without calling upstream', async () => {
    const fake = vi.fn()
    const res = await onRequestGet({ params: { item: 'x', range: 'day' } }, fake)
    expect(res.status).toBe(400)
    expect(fake).not.toHaveBeenCalled()
  })

  it('passes the body through with cache headers', async () => {
    const fake = vi.fn().mockResolvedValue(Response.json([{ buy: 1 }]))
    const res = await onRequestGet({ params: { item: 'A', range: 'hour' } }, fake)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=60')
    expect(await res.json()).toEqual([{ buy: 1 }])
  })

  it('502s when upstream fails or is down', async () => {
    const bad = vi.fn().mockResolvedValue(new Response('', { status: 500 }))
    expect((await onRequestGet({ params: { item: 'A', range: 'hour' } }, bad)).status).toBe(502)

    const down = vi.fn().mockRejectedValue(new Error('dns'))
    expect((await onRequestGet({ params: { item: 'A', range: 'hour' } }, down)).status).toBe(502)
  })
})
