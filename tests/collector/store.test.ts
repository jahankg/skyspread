// @vitest-environment node
import { mapLimit, memoryStore, r2BindingStore, r2S3Store } from '../../collector/store'

const creds = { accountId: 'acct', accessKeyId: 'id', secretAccessKey: 'secret', bucket: 'skyspread' }

describe('r2S3Store', () => {
  it('signs requests against the account endpoint', async () => {
    const fake = vi.fn(async () => new Response('{"ok":1}'))
    const store = r2S3Store(creds, fake as unknown as typeof fetch)
    expect(await store.get('shards/2026-08-17/19/07.json')).toBe('{"ok":1}')
    const req = (fake.mock.calls[0] as unknown as [Request])[0]
    expect(req.url).toBe('https://acct.r2.cloudflarestorage.com/skyspread/shards/2026-08-17/19/07.json')
    expect(req.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=id\//)
  })

  it('treats 404 as missing and other errors as errors', async () => {
    const notFound = r2S3Store(creds, (async () => new Response('', { status: 404 })) as unknown as typeof fetch)
    expect(await notFound.get('x')).toBeNull()
    const broken = r2S3Store(creds, (async () => new Response('', { status: 500 })) as unknown as typeof fetch)
    await expect(broken.get('x')).rejects.toThrow('500')
    await expect(broken.put('x', '{}')).rejects.toThrow('500')
  })

  it('PUTs the body', async () => {
    const fake = vi.fn(async () => new Response(''))
    await r2S3Store(creds, fake as unknown as typeof fetch).put('items/A.json', '[1]')
    const req = (fake.mock.calls[0] as unknown as [Request])[0]
    expect(req.method).toBe('PUT')
    expect(await req.text()).toBe('[1]')
  })
})

describe('memoryStore / r2BindingStore', () => {
  it('round-trips', async () => {
    const s = memoryStore()
    await s.put('k', 'v')
    expect(await s.get('k')).toBe('v')
    expect(await s.get('nope')).toBeNull()
  })

  it('binding adapter reads text and handles missing keys', async () => {
    const bucket = { get: async (k: string) => (k === 'k' ? { text: async () => 'v' } : null) }
    const s = r2BindingStore(bucket)
    expect(await s.get('k')).toBe('v')
    expect(await s.get('x')).toBeNull()
  })
})

describe('mapLimit', () => {
  it('keeps order and never exceeds the limit', async () => {
    let inFlight = 0
    let peak = 0
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (x) => {
      inFlight++
      peak = Math.max(peak, inFlight)
      await new Promise((r) => setTimeout(r, 5))
      inFlight--
      return x * 10
    })
    expect(out).toEqual([10, 20, 30, 40, 50, 60])
    expect(peak).toBe(2)
  })
})
