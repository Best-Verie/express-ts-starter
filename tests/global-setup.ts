import { runMigrations } from '../src/db/migrate.js'
import { assertTestDatabase, TEST_DATABASE_URL } from './helpers/test-db.js'

/** Runs once before all test files: bring the test database schema up to date. */
export default async function setup(): Promise<void> {
  assertTestDatabase(TEST_DATABASE_URL)
  await runMigrations(TEST_DATABASE_URL)
}
