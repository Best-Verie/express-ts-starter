import { Router } from 'express'

import type { Env } from '../../config/env.js'
import type { Database } from '../../db/client.js'
import { requireAuth, requireRoles } from '../../middleware/auth.js'
import { STAFF_ROLES } from '../tickets/tickets.service.js'
import { listActiveUsersWithRoles } from './users.repository.js'

export function usersRouter({ db, env }: { db: Database; env: Env }): Router {
  const router = Router()

  // Active agents and admins, for the ticket assignee picker. Staff only.
  router.get(
    '/assignable',
    requireAuth(db, env),
    requireRoles('agent', 'admin'),
    async (_req, res) => {
      const staff = await listActiveUsersWithRoles(db, STAFF_ROLES)
      res.json(staff.map((user) => ({ id: user.id, fullName: user.fullName })))
    },
  )

  return router
}
