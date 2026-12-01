/**
 * Auth business rules. Every function that writes runs in one transaction.
 */
import { randomUUID } from 'node:crypto'

import type { Env } from '../../config/env.js'
import { isUniqueViolation, type Database, type Executor } from '../../db/client.js'
import type { User } from '../../db/schema.js'
import { AuthenticationError, ConflictError, ForbiddenError } from '../../lib/errors.js'
import { findUserByEmail, findUserById, insertUser } from '../users/users.repository.js'
import type { LoginInput, RegisterInput } from './auth.schemas.js'
import { hashPassword, verifyPassword } from './password.js'
import {
  findRefreshTokenForUpdate,
  insertRefreshToken,
  revokeRefreshToken,
  revokeTokenFamily,
} from './refresh-tokens.repository.js'
import { createAccessToken, generateRefreshToken, hashRefreshToken } from './tokens.js'

export type IssuedTokens = {
  accessToken: string
  expiresIn: number
  refreshToken: string
}

const EMAIL_TAKEN = 'Email already registered.'

export async function register(db: Database, input: RegisterInput): Promise<User> {
  if (await findUserByEmail(db, input.email)) {
    throw new ConflictError(EMAIL_TAKEN, { email: EMAIL_TAKEN })
  }
  try {
    return await insertUser(db, {
      email: input.email,
      fullName: input.fullName,
      passwordHash: await hashPassword(input.password),
      role: 'member', // self-registration never grants staff roles
    })
  } catch (error) {
    if (isUniqueViolation(error)) {
      // Lost a race with a concurrent registration for the same email.
      throw new ConflictError(EMAIL_TAKEN, { email: EMAIL_TAKEN })
    }
    throw error
  }
}

export async function login(db: Database, env: Env, input: LoginInput): Promise<IssuedTokens> {
  const user = await findUserByEmail(db, input.email)
  const valid = await verifyPassword(input.password, user?.passwordHash ?? null)
  if (!user || !valid) {
    throw new AuthenticationError('Invalid email or password.')
  }
  if (!user.isActive) {
    throw new ForbiddenError('This account is disabled.', 'account_disabled')
  }
  return db.transaction((tx) => issueTokens(tx, env, user, randomUUID()))
}

export async function refresh(
  db: Database,
  env: Env,
  rawToken: string | undefined,
): Promise<IssuedTokens> {
  if (!rawToken) throw new AuthenticationError('Missing refresh token.')

  // Reuse detection must commit even though the request fails, so it returns a marker
  // instead of throwing inside the transaction (a throw would roll the revocation back).
  const result = await db.transaction(async (tx) => {
    const now = new Date()
    const stored = await findRefreshTokenForUpdate(tx, hashRefreshToken(rawToken))
    if (!stored) return { error: 'Invalid refresh token.' } as const

    if (stored.revokedAt) {
      // A revoked token came back: someone is replaying a stolen token.
      // Kill the whole family so the attacker's copy stops working too.
      await revokeTokenFamily(tx, stored.familyId, now)
      return { error: 'Refresh token reuse detected. Please log in again.' } as const
    }
    if (stored.expiresAt <= now) {
      return { error: 'Refresh token expired. Please log in again.' } as const
    }

    const user = await findUserById(tx, stored.userId)
    if (!user?.isActive) return { error: 'Invalid refresh token.' } as const

    await revokeRefreshToken(tx, stored.id, now)
    return { tokens: await issueTokens(tx, env, user, stored.familyId) } as const
  })

  if ('error' in result) throw new AuthenticationError(result.error)
  return result.tokens
}

export async function logout(db: Database, rawToken: string | undefined): Promise<void> {
  if (!rawToken) return
  await db.transaction(async (tx) => {
    const stored = await findRefreshTokenForUpdate(tx, hashRefreshToken(rawToken))
    if (stored) await revokeTokenFamily(tx, stored.familyId, new Date())
  })
}

async function issueTokens(
  db: Executor,
  env: Env,
  user: User,
  familyId: string,
): Promise<IssuedTokens> {
  const refreshToken = generateRefreshToken()
  await insertRefreshToken(db, {
    userId: user.id,
    tokenHash: hashRefreshToken(refreshToken),
    familyId,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
  })
  const { token, expiresIn } = await createAccessToken({ userId: user.id, role: user.role }, env)
  return { accessToken: token, expiresIn, refreshToken }
}
