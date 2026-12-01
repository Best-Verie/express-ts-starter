import cors from 'cors'
import express, { type Express } from 'express'
import helmet from 'helmet'
import type { Logger } from 'pino'

import type { Env } from './config/env.js'
import type { Database } from './db/client.js'
import { createLogger } from './lib/logger.js'
import { errorHandler, notFoundHandler } from './middleware/error-handler.js'
import { REQUEST_ID_HEADER, requestContext } from './middleware/request-context.js'
import { healthRouter } from './modules/health/health.routes.js'

export type AppDeps = {
  env: Env
  db: Database
  logger?: Logger
  /** Test hook: mount extra routes before the 404 and error handlers. */
  registerExtraRoutes?: (app: Express) => void
}

/**
 * Builds the Express app without starting a server, so tests can call it directly
 * with Supertest and their own dependencies.
 */
export function createApp({
  env,
  db,
  logger = createLogger(env),
  registerExtraRoutes,
}: AppDeps): Express {
  const app = express()

  app.disable('x-powered-by')
  app.set('trust proxy', env.TRUST_PROXY_HOPS)

  // Order matters. Request context first so every later log line and error has an ID.
  app.use(requestContext(logger))
  app.use(helmet())
  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
      exposedHeaders: [REQUEST_ID_HEADER],
    }),
  )
  app.use(express.json({ limit: '100kb' })) // reject huge bodies early

  app.use(healthRouter(db))
  registerExtraRoutes?.(app)

  // Must be last: unknown routes, then every error.
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
