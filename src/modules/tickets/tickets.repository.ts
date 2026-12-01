import { and, asc, count, desc, eq, ilike, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import type { Executor } from '../../db/client.js'
import { tickets, users, type NewTicket } from '../../db/schema.js'
import type { ListTicketsQuery } from './tickets.schemas.js'

const createdBy = alias(users, 'created_by')
const assignee = alias(users, 'assignee')

// One query with JOINs instead of one extra query per ticket (the N+1 problem).
const ticketWithPeople = {
  id: tickets.id,
  title: tickets.title,
  description: tickets.description,
  status: tickets.status,
  priority: tickets.priority,
  createdById: tickets.createdById,
  createdAt: tickets.createdAt,
  updatedAt: tickets.updatedAt,
  createdBy: { id: createdBy.id, fullName: createdBy.fullName },
  assignee: { id: assignee.id, fullName: assignee.fullName },
}

function selectTickets(db: Executor) {
  return db
    .select(ticketWithPeople)
    .from(tickets)
    .innerJoin(createdBy, eq(tickets.createdById, createdBy.id))
    .leftJoin(assignee, eq(tickets.assigneeId, assignee.id))
}

export type TicketRow = Awaited<ReturnType<typeof selectTickets>>[number]

// Priority is stored as text; sort by meaning (low < medium < high), not alphabetically.
const priorityRank = sql`case ${tickets.priority} when 'low' then 1 when 'medium' then 2 when 'high' then 3 end`

const sortColumns = {
  createdAt: tickets.createdAt,
  updatedAt: tickets.updatedAt,
  priority: priorityRank,
} as const

/** Escapes LIKE wildcards so a search for "%" matches a literal percent sign. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export async function findTicketById(db: Executor, id: number): Promise<TicketRow | undefined> {
  const [row] = await selectTickets(db).where(eq(tickets.id, id)).limit(1)
  return row
}

/** `createdById` restricts results to one user's tickets (object-level access). */
export async function listTickets(
  db: Executor,
  query: ListTicketsQuery,
  scope: { createdById?: number },
): Promise<{ items: TicketRow[]; total: number }> {
  const conditions: SQL[] = []
  if (scope.createdById !== undefined) conditions.push(eq(tickets.createdById, scope.createdById))
  if (query.q) conditions.push(ilike(tickets.title, `%${escapeLike(query.q)}%`))
  if (query.status) conditions.push(eq(tickets.status, query.status))
  if (query.priority) conditions.push(eq(tickets.priority, query.priority))
  if (query.assigneeId !== undefined) conditions.push(eq(tickets.assigneeId, query.assigneeId))
  const where = conditions.length > 0 ? and(...conditions) : undefined

  const descending = query.sort.startsWith('-')
  const column = sortColumns[query.sort.replace('-', '') as keyof typeof sortColumns]

  const [items, [totalRow]] = await Promise.all([
    selectTickets(db)
      .where(where)
      .orderBy(descending ? desc(column) : asc(column), desc(tickets.id)) // id: stable pages
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ total: count() }).from(tickets).where(where),
  ])

  return { items, total: totalRow?.total ?? 0 }
}

export async function insertTicket(db: Executor, data: NewTicket): Promise<number> {
  const [row] = await db.insert(tickets).values(data).returning({ id: tickets.id })
  if (!row) throw new Error('Insert returned no row')
  return row.id
}

export async function updateTicket(
  db: Executor,
  id: number,
  changes: Partial<NewTicket>,
): Promise<void> {
  if (Object.keys(changes).length === 0) return
  await db.update(tickets).set(changes).where(eq(tickets.id, id))
}

export async function deleteTicket(db: Executor, id: number): Promise<void> {
  await db.delete(tickets).where(eq(tickets.id, id))
}

/** The public shape of a ticket. */
export function toTicketResponse(row: TicketRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    createdBy: row.createdBy,
    assignee: row.assignee,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
