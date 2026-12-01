import { sql, type SQL } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'

export const USER_ROLES = ['admin', 'agent', 'member'] as const
export type UserRole = (typeof USER_ROLES)[number]

export const TICKET_STATUSES = ['open', 'in_progress', 'resolved'] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const TICKET_PRIORITIES = ['low', 'medium', 'high'] as const
export type TicketPriority = (typeof TICKET_PRIORITIES)[number]

/**
 * Enums are VARCHAR + CHECK constraint, not native PostgreSQL ENUM types, so adding a value
 * later is a constraint change instead of ALTER TYPE. The values are constants above, never
 * user input, so building the SQL from them is safe.
 */
function oneOf(column: AnyPgColumn, values: readonly string[]): SQL {
  return sql`${column} in (${sql.raw(values.map((value) => `'${value}'`).join(', '))})`
}

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}

export const users = pgTable(
  'users',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    // Always stored lower-cased (see the repository), so the unique index is case-insensitive.
    email: varchar('email', { length: 320 }).notNull(),
    fullName: varchar('full_name', { length: 120 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    role: varchar('role', { length: 20, enum: USER_ROLES }).notNull().default('member'),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('uq_users_email').on(table.email),
    check('ck_users_role', oneOf(table.role, USER_ROLES)),
  ],
)

export const tickets = pgTable(
  'tickets',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    title: varchar('title', { length: 120 }).notNull(),
    description: text('description').notNull(),
    status: varchar('status', { length: 20, enum: TICKET_STATUSES }).notNull().default('open'),
    priority: varchar('priority', { length: 20, enum: TICKET_PRIORITIES })
      .notNull()
      .default('medium'),
    createdById: integer('created_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    assigneeId: integer('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (table) => [
    index('ix_tickets_status').on(table.status),
    index('ix_tickets_created_by_id').on(table.createdById),
    index('ix_tickets_assignee_id').on(table.assigneeId),
    check('ck_tickets_status', oneOf(table.status, TICKET_STATUSES)),
    check('ck_tickets_priority', oneOf(table.priority, TICKET_PRIORITIES)),
  ],
)

export type User = typeof users.$inferSelect
/**
 * One row per issued refresh token. Rotation: every use revokes the token and issues a new
 * one in the same family. Presenting an already-revoked token means it was stolen and
 * replayed, so the whole family is revoked.
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    familyId: varchar('family_id', { length: 36 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_refresh_tokens_token_hash').on(table.tokenHash),
    index('ix_refresh_tokens_family_id').on(table.familyId),
    index('ix_refresh_tokens_user_id').on(table.userId),
  ],
)

export type NewUser = typeof users.$inferInsert
export type Ticket = typeof tickets.$inferSelect
export type NewTicket = typeof tickets.$inferInsert
export type RefreshToken = typeof refreshTokens.$inferSelect
