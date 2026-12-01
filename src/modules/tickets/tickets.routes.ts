import { Router } from 'express'

import type { Env } from '../../config/env.js'
import type { Database } from '../../db/client.js'
import { parse } from '../../lib/validate.js'
import { currentUser, requireAuth } from '../../middleware/auth.js'
import { toTicketResponse } from './tickets.repository.js'
import {
  createTicketSchema,
  listTicketsQuerySchema,
  ticketIdParamsSchema,
  updateTicketSchema,
} from './tickets.schemas.js'
import * as tickets from './tickets.service.js'

/** Thin HTTP layer: parse input, call the service, shape the response. */
export function ticketsRouter({ db, env }: { db: Database; env: Env }): Router {
  const router = Router()
  router.use(requireAuth(db, env)) // every ticket route needs a logged-in user

  router.get('/', async (req, res) => {
    const query = parse(listTicketsQuerySchema, req.query)
    const { items, total } = await tickets.list(db, query, currentUser(req))
    res.json({
      items: items.map(toTicketResponse),
      total,
      page: query.page,
      pageSize: query.pageSize,
      pages: Math.ceil(total / query.pageSize),
    })
  })

  router.post('/', async (req, res) => {
    const input = parse(createTicketSchema, req.body)
    const ticket = await tickets.create(db, input, currentUser(req))
    res.status(201).json(toTicketResponse(ticket))
  })

  router.get('/:id', async (req, res) => {
    const { id } = parse(ticketIdParamsSchema, req.params)
    res.json(toTicketResponse(await tickets.get(db, id, currentUser(req))))
  })

  router.patch('/:id', async (req, res) => {
    const { id } = parse(ticketIdParamsSchema, req.params)
    const input = parse(updateTicketSchema, req.body)
    res.json(toTicketResponse(await tickets.update(db, id, input, currentUser(req))))
  })

  router.delete('/:id', async (req, res) => {
    const { id } = parse(ticketIdParamsSchema, req.params)
    await tickets.remove(db, id, currentUser(req))
    res.status(204).end()
  })

  return router
}
