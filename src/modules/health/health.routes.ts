import { sql } from 'drizzle-orm'
import { Router } from 'express'

import type { Database } from '../../db/client.js'
import { ServiceUnavailableError } from '../../lib/errors.js'

export function healthRouter(db: Database): Router {
  const router = Router()

  // Liveness: 200 while the process is up. Doesn't check dependencies, so a database
  // outage doesn't make the orchestrator restart healthy containers.
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  // Readiness: 200 only when dependencies are reachable. Send traffic only when ready.
  router.get('/health/ready', async (req, res) => {
    try {
      await db.execute(sql`select 1`)
    } catch (error) {
      req.log.warn({ err: error }, 'Readiness check failed: database unreachable')
      throw new ServiceUnavailableError('Database is not reachable.', error)
    }
    res.json({ status: 'ready' })
  })

  return router
}
