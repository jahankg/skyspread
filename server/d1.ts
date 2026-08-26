/**
 * The slice of Cloudflare's D1 API we use. Written out by hand instead of
 * pulling in all of @cloudflare/workers-types, and it lets tests swap in a
 * plain SQLite database.
 */
export interface D1Result<T = unknown> {
  results: T[]
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  all<T = unknown>(): Promise<D1Result<T>>
  first<T = unknown>(): Promise<T | null>
  run(): Promise<unknown>
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>
}
