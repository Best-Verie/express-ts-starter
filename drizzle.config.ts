import { defineConfig } from 'drizzle-kit'

// Used by drizzle-kit only (generate, check, studio). The app reads its config from env.ts.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://tickets:tickets@localhost:5432/tickets',
  },
  strict: true,
  verbose: true,
})
