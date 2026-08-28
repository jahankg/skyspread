import { AwsClient } from 'aws4fetch'

/**
 * Where archive files live. In production that's an R2 bucket: the collector
 * talks to it over R2's S3-compatible API (it runs outside Cloudflare), the
 * Pages Function reads it through a binding. Tests use the in-memory one.
 */
export interface ObjectStore {
  get(key: string): Promise<string | null>
  put(key: string, body: string): Promise<void>
}

export function memoryStore(initial: Record<string, string> = {}): ObjectStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    get: async (key) => data.get(key) ?? null,
    put: async (key, body) => void data.set(key, body),
  }
}

export interface R2Credentials {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
}

/** R2 over the S3 API, signed with SigV4. */
export function r2S3Store(creds: R2Credentials, fetchFn: typeof fetch = fetch): ObjectStore {
  const aws = new AwsClient({
    accessKeyId: creds.accessKeyId,
    secretAccessKey: creds.secretAccessKey,
    service: 's3',
    region: 'auto',
  })
  const base = `https://${creds.accountId}.r2.cloudflarestorage.com/${creds.bucket}/`
  const send = async (key: string, init: RequestInit) => {
    const req = await aws.sign(base + key.split('/').map(encodeURIComponent).join('/'), init)
    return fetchFn(req)
  }

  return {
    async get(key) {
      const res = await send(key, { method: 'GET' })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`R2 GET ${key} failed (${res.status})`)
      return res.text()
    },
    async put(key, body) {
      const res = await send(key, { method: 'PUT', body, headers: { 'content-type': 'application/json' } })
      if (!res.ok) throw new Error(`R2 PUT ${key} failed (${res.status})`)
    },
  }
}

/** The shape of an R2 bucket binding we need (subset of R2Bucket). */
export interface R2BucketLike {
  get(key: string): Promise<{ text(): Promise<string> } | null>
}

/** Read-only adapter for the Pages Function's R2 binding. */
export function r2BindingStore(bucket: R2BucketLike): Pick<ObjectStore, 'get'> {
  return {
    get: async (key) => {
      const obj = await bucket.get(key)
      return obj ? obj.text() : null
    },
  }
}

/** Runs `fn` over items with at most `limit` in flight. Keeps us polite to R2 and inside runner limits. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
