import type { Express } from 'express'
import request from 'supertest'
import { expect } from 'vitest'

import type { Database } from '../../src/db/client.js'
import {
  tickets,
  type NewTicket,
  type Ticket,
  type User,
  type UserRole,
} from '../../src/db/schema.js'
import { hashPassword } from '../../src/modules/auth/password.js'
import { insertUser } from '../../src/modules/users/users.repository.js'

export const DEFAULT_PASSWORD = 'correct-horse-battery'

export async function createUser(
  db: Database,
  options: { email?: string; role?: UserRole; isActive?: boolean; password?: string } = {},
): Promise<User> {
  const email = options.email ?? 'member@example.com'
  const name = email.split('@')[0] ?? 'user'
  return insertUser(db, {
    email,
    fullName: name.charAt(0).toUpperCase() + name.slice(1),
    passwordHash: await hashPassword(options.password ?? DEFAULT_PASSWORD),
    role: options.role ?? 'member',
    isActive: options.isActive ?? true,
  })
}

export async function createTicket(
  db: Database,
  owner: User,
  overrides: Partial<NewTicket> = {},
): Promise<Ticket> {
  const [ticket] = await db
    .insert(tickets)
    .values({
      title: 'Loan statement missing March entry',
      description: 'The March repayment is not on the statement.',
      createdById: owner.id,
      ...overrides,
    })
    .returning()
  if (!ticket) throw new Error('Insert returned no row')
  return ticket
}

export async function authHeader(
  app: Express,
  email: string,
  password = DEFAULT_PASSWORD,
): Promise<{ Authorization: string }> {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password })
  expect(response.status, JSON.stringify(response.body)).toBe(200)
  return { Authorization: `Bearer ${String(response.body.accessToken)}` }
}

/** The refresh-token value from a response's Set-Cookie header. */
export function refreshCookieFrom(response: request.Response): string {
  const header: unknown = response.headers['set-cookie']
  const cookies = Array.isArray(header) ? (header as string[]) : []
  const match = cookies.join(';').match(/refresh_token=([^;]+)/)
  if (!match?.[1]) throw new Error('No refresh_token cookie in response')
  return match[1]
}
