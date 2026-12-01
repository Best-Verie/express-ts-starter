import { createApp } from './app.js'
import { loadEnv } from './config/env.js'

const env = loadEnv()
const app = createApp({ env })

const server = app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`)
})

// Graceful shutdown: stop accepting connections, let in-flight requests finish, then exit.
function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down`)
  server.close((error) => {
    if (error) {
      console.error(error)
      process.exit(1)
    }
    process.exit(0)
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
