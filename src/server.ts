import { createApp } from './app.js'
import { loadEnv } from './config/env.js'
import { createDatabase } from './db/client.js'
import { createLogger } from './lib/logger.js'

const env = loadEnv()
const logger = createLogger(env)
const { db, pool } = createDatabase(env.DATABASE_URL)
const app = createApp({ env, db, logger })

const server = app.listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT}`)
})

// Graceful shutdown: stop accepting connections, let in-flight requests finish,
// close the database pool, then exit.
function shutdown(signal: string): void {
  logger.info(`${signal} received, shutting down`)
  server.close((error) => {
    pool
      .end()
      .catch((poolError: unknown) => {
        logger.error({ err: poolError }, 'Error closing pool')
      })
      .finally(() => process.exit(error ? 1 : 0))
  })
  // Don't hang forever on keep-alive connections.
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGTERM', () => {
  shutdown('SIGTERM')
})
process.on('SIGINT', () => {
  shutdown('SIGINT')
})
