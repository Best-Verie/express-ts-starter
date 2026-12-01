import cors from 'cors'
import express, { type Express } from 'express'
import helmet from 'helmet'

import type { Env } from './config/env.js'
import { healthRouter } from './modules/health/health.routes.js'

export type AppDeps = {
  env: Env
}

/**
 * Builds the Express app without starting a server, so tests can call it directly
 * with Supertest and their own dependencies.
 */
export function createApp({ env }: AppDeps): Express {
  const app = express()

  app.disable('x-powered-by')
  app.set('trust proxy', env.TRUST_PROXY_HOPS)

  // Order matters: security headers and CORS run before any route.
  app.use(helmet())
  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
    }),
  )
  app.use(express.json({ limit: '100kb' })) // reject huge bodies early

  app.use(healthRouter())

  return app
}
