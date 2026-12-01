/** `npm run db:migrate`: apply pending migrations to DATABASE_URL. */
import { loadEnv } from '../config/env.js'
import { runMigrations } from '../db/migrate.js'

const env = loadEnv()
await runMigrations(env.DATABASE_URL)
console.log('Migrations applied.')
