import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { D1Database, D1PreparedStatement } from '../../server/d1'

/**
 * Minimal D1 stand-in backed by node:sqlite. D1 is SQLite underneath, so
 * running the real SQL against a real SQLite catches query bugs that a mock
 * wouldn't.
 */
export function sqliteD1(migrations = ['migrations/0001_ticks.sql']): D1Database & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:')
  for (const m of migrations) raw.exec(readFileSync(m, 'utf8'))

  const statement = (sql: string, params: unknown[] = []): D1PreparedStatement => {
    const s = () => raw.prepare(sql)
    const args = params as SQLInputValue[]
    return {
      bind: (...values) => statement(sql, values),
      all: async <T>() => ({ results: s().all(...args) as T[] }),
      first: async <T>() => (s().get(...args) as T | undefined) ?? null,
      run: async () => s().run(...args),
    }
  }

  return {
    raw,
    prepare: (sql) => statement(sql),
    batch: async (stmts) => {
      raw.exec('BEGIN')
      try {
        const out = []
        for (const st of stmts) out.push(await st.run())
        raw.exec('COMMIT')
        return out
      } catch (e) {
        raw.exec('ROLLBACK')
        throw e
      }
    },
  }
}
