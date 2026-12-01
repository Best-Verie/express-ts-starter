import { sql } from 'drizzle-orm'
import { afterAll, beforeEach } from 'vitest'

import { loadEnv, type Env } from '../../src/config/env.js'
import { createDatabase, type DatabaseHandle } from '../../src/db/client.js'

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://tickets:tickets@localhost:5432/tickets_test'

export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, '')
  if (!name.endsWith('_test')) {
    // Tests truncate every table. Never point them at a real database.
    throw new Error(`Refusing to run tests against "${name}": name must end in _test`)
  }
}

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: TEST_DATABASE_URL,
    JWT_SECRET: 'test-only-secret-that-is-long-enough-1234567890',
    REFRESH_COOKIE_SECURE: 'false', // Supertest talks plain HTTP
    ...overrides,
  })
}

/**
 * Opens a pool for this test file and empties every table before each test.
 * Test files run one at a time (see vitest.config.ts), so truncation can't race.
 */
export function useTestDatabase(): DatabaseHandle {
  assertTestDatabase(TEST_DATABASE_URL)
  const handle = createDatabase(TEST_DATABASE_URL)

  beforeEach(async () => {
    const result = await handle.db.execute<{ tablename: string }>(
      sql`select tablename from pg_tables where schemaname = 'public'`,
    )
    const tables = result.rows.map((row) => `"public"."${row.tablename}"`)
    if (tables.length > 0) {
      await handle.db.execute(
        sql.raw(`truncate table ${tables.join(', ')} restart identity cascade`),
      )
    }
  })

  afterAll(async () => {
    await handle.pool.end()
  })

  return handle
}
