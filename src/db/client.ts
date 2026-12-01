import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import pg from 'pg'

import * as schema from './schema.js'

export type Database = NodePgDatabase<typeof schema>
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]
/** Repositories accept either, so the same query can run inside or outside a transaction. */
export type Executor = Database | Transaction

/** True for PostgreSQL unique-constraint violations (error code 23505). */
export function isUniqueViolation(error: unknown): boolean {
  const codeOf = (value: unknown): unknown =>
    typeof value === 'object' && value !== null && 'code' in value ? value.code : undefined
  const cause = error instanceof Error ? error.cause : undefined
  return codeOf(error) === '23505' || codeOf(cause) === '23505'
}

export type DatabaseHandle = {
  db: Database
  pool: pg.Pool
}

/**
 * One connection pool per process. Call `pool.end()` on shutdown so in-flight queries finish
 * and connections close cleanly.
 */
export function createDatabase(connectionString: string): DatabaseHandle {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000, // fail fast instead of hanging when the DB is down
  })
  return { db: drizzle({ client: pool, schema }), pool }
}
