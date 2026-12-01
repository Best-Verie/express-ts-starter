/**
 * Ticket business rules and object-level authorization.
 *
 * - member: creates tickets; sees and edits only their own; can change title, description
 *   and priority while the ticket is open. Cannot change status or assignee.
 * - agent: sees and edits every ticket, including status and assignee.
 * - admin: everything an agent can do, plus delete.
 */
import type { Database } from '../../db/client.js'
import type { User, UserRole } from '../../db/schema.js'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors.js'
import { findUserById } from '../users/users.repository.js'
import {
  deleteTicket,
  findTicketById,
  insertTicket,
  listTickets,
  updateTicket,
  type TicketRow,
} from './tickets.repository.js'
import type { CreateTicketInput, ListTicketsQuery, UpdateTicketInput } from './tickets.schemas.js'

export const STAFF_ROLES: readonly UserRole[] = ['agent', 'admin']
const MEMBER_EDITABLE_FIELDS = new Set(['title', 'description', 'priority'])

export function isStaff(user: Pick<User, 'role'>): boolean {
  return STAFF_ROLES.includes(user.role)
}

export function list(db: Database, query: ListTicketsQuery, user: User) {
  return listTickets(db, query, isStaff(user) ? {} : { createdById: user.id })
}

export async function get(db: Database, id: number, user: User): Promise<TicketRow> {
  const ticket = await findTicketById(db, id)
  // 404, not 403, for other people's tickets: don't reveal that the ID exists.
  if (!ticket || (!isStaff(user) && ticket.createdById !== user.id)) {
    throw new NotFoundError('Ticket not found.')
  }
  return ticket
}

export async function create(db: Database, input: CreateTicketInput, user: User) {
  const id = await insertTicket(db, { ...input, status: 'open', createdById: user.id })
  return get(db, id, user)
}

export async function update(db: Database, id: number, input: UpdateTicketInput, user: User) {
  const ticket = await get(db, id, user)

  if (!isStaff(user)) {
    const forbidden = Object.keys(input).filter((field) => !MEMBER_EDITABLE_FIELDS.has(field))
    if (forbidden.length > 0) {
      throw new ForbiddenError(`Members cannot change: ${forbidden.sort().join(', ')}.`)
    }
    if (ticket.status !== 'open') {
      throw new ConflictError('Only open tickets can be edited.')
    }
  }

  const { assigneeId, ...rest } = input
  await updateTicket(db, id, {
    ...rest,
    ...(assigneeId !== undefined && { assigneeId: await validAssignee(db, assigneeId) }),
  })
  return get(db, id, user)
}

export async function remove(db: Database, id: number, user: User): Promise<void> {
  if (user.role !== 'admin') {
    throw new ForbiddenError('Only admins can delete tickets.')
  }
  await get(db, id, user)
  await deleteTicket(db, id)
}

async function validAssignee(db: Database, assigneeId: number | null): Promise<number | null> {
  if (assigneeId === null) return null
  const assignee = await findUserById(db, assigneeId)
  if (!assignee?.isActive || !isStaff(assignee)) {
    throw new ValidationError(
      { assigneeId: 'Assignee must be an active agent or admin.' },
      'Invalid assignee.',
    )
  }
  return assignee.id
}
