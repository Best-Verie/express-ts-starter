/**
 * Demo users and tickets for local development:
 *
 *   SEED_USER_PASSWORD='choose-a-long-password' npm run db:seed
 *
 * Safe to run twice: existing users are skipped, and tickets are only added to an empty
 * table. The password comes from the environment so no credentials live in the repo.
 */
import { count } from 'drizzle-orm'

import { loadEnv } from '../config/env.js'
import { createDatabase } from '../db/client.js'
import { tickets, type NewTicket, type User, type UserRole } from '../db/schema.js'
import { hashPassword } from '../modules/auth/password.js'
import { findUserByEmail, insertUser } from '../modules/users/users.repository.js'

const DEMO_USERS: { email: string; fullName: string; role: UserRole }[] = [
  { email: 'admin@example.com', fullName: 'Ada Admin', role: 'admin' },
  { email: 'agent@example.com', fullName: 'Alex Agent', role: 'agent' },
  { email: 'member@example.com', fullName: 'Mo Member', role: 'member' },
]

const env = loadEnv()
if (env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo data in production.')
  process.exit(1)
}

const password = process.env.SEED_USER_PASSWORD ?? ''
if (password.length < 12) {
  console.error('Set SEED_USER_PASSWORD (at least 12 characters).')
  process.exit(1)
}

const { db, pool } = createDatabase(env.DATABASE_URL)
try {
  const byRole = new Map<UserRole, User>()
  for (const demo of DEMO_USERS) {
    let user = await findUserByEmail(db, demo.email)
    if (!user) {
      user = await insertUser(db, { ...demo, passwordHash: await hashPassword(password) })
      console.log(`created ${demo.role}: ${demo.email}`)
    }
    byRole.set(demo.role, user)
  }

  const [existing] = await db.select({ total: count() }).from(tickets)
  const memberId = byRole.get('member')?.id
  const agentId = byRole.get('agent')?.id
  if (!existing?.total && memberId && agentId) {
    const demoTickets: NewTicket[] = [
      {
        title: 'Cannot log in to mobile app',
        description: "Login fails with 'invalid session' after entering the OTP.",
        priority: 'high',
        status: 'open',
        createdById: memberId,
      },
      {
        title: 'Loan statement missing March entry',
        description: 'The March repayment is not shown on the downloaded statement.',
        priority: 'medium',
        status: 'in_progress',
        createdById: memberId,
        assigneeId: agentId,
      },
      {
        title: 'Update phone number',
        description: 'Member requested a phone number change after losing their SIM.',
        priority: 'low',
        status: 'resolved',
        createdById: memberId,
        assigneeId: agentId,
      },
    ]
    await db.insert(tickets).values(demoTickets)
    console.log(`created ${demoTickets.length} tickets`)
  }
} finally {
  await pool.end()
}
