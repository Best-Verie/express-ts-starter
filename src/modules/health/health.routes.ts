import { Router } from 'express'

export function healthRouter(): Router {
  const router = Router()

  // Liveness: 200 while the process is up. Doesn't check dependencies, so a database
  // outage doesn't make the orchestrator restart healthy containers.
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  return router
}
