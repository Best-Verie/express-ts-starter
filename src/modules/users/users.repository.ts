import { and, asc, eq, inArray } from 'drizzle-orm'

import type { Executor } from '../../db/client.js'
import { users, type NewUser, type User, type UserRole } from '../../db/schema.js'

/** Data access only: no business rules. */
export async function findUserById(db: Executor, id: number): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1)
  return user
}

export async function findUserByEmail(db: Executor, email: string): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1)
  return user
}

export async function insertUser(db: Executor, data: NewUser): Promise<User> {
  const [user] = await db
    .insert(users)
    .values({ ...data, email: data.email.toLowerCase() })
    .returning()
  if (!user) throw new Error('Insert returned no row')
  return user
}

export async function updateUserPasswordHash(
  db: Executor,
  id: number,
  passwordHash: string,
): Promise<void> {
  await db.update(users).set({ passwordHash }).where(eq(users.id, id))
}

export async function listActiveUsersWithRoles(
  db: Executor,
  roles: readonly UserRole[],
): Promise<User[]> {
  return db
    .select()
    .from(users)
    .where(and(eq(users.isActive, true), inArray(users.role, [...roles])))
    .orderBy(asc(users.fullName))
}

/** The public shape of a user. Never includes the password hash. */
export function toUserResponse(user: User) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
  }
}
