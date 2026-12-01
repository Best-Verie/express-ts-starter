import { z } from 'zod'

import { TICKET_PRIORITIES, TICKET_STATUSES } from '../../db/schema.js'

// Same limits as the React form, so client and server agree on what's valid.
const title = z.string().trim().min(5).max(120)
const description = z.string().trim().min(10).max(2000)

export const createTicketSchema = z.object({
  title,
  description,
  priority: z.enum(TICKET_PRIORITIES).default('medium'),
})

/**
 * PATCH body. Only keys present are changed, so `{"assigneeId": null}` unassigns while
 * leaving `assigneeId` out keeps it. Strict: unknown keys (typos) are rejected, not ignored.
 */
export const updateTicketSchema = z.strictObject({
  title: title.optional(),
  description: description.optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  status: z.enum(TICKET_STATUSES).optional(),
  assigneeId: z.number().int().positive().nullable().optional(),
})

export const TICKET_SORTS = [
  'createdAt',
  '-createdAt',
  'updatedAt',
  '-updatedAt',
  'priority',
  '-priority',
] as const

// Query strings are always strings, so numbers are coerced.
export const listTicketsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assigneeId: z.coerce.number().int().positive().optional(),
  sort: z.enum(TICKET_SORTS).default('-createdAt'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20), // capped
})

export const ticketIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
})

export type CreateTicketInput = z.infer<typeof createTicketSchema>
export type UpdateTicketInput = z.infer<typeof updateTicketSchema>
export type ListTicketsQuery = z.infer<typeof listTicketsQuerySchema>
