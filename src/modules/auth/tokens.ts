import { createHash, randomBytes, randomUUID } from 'node:crypto'

import { errors, jwtVerify, SignJWT } from 'jose'

import type { Env } from '../../config/env.js'
import { AuthenticationError } from '../../lib/errors.js'

const ALGORITHM = 'HS256'

export type AccessTokenClaims = {
  userId: number
  role: string
}

function secretKey(env: Env): Uint8Array {
  return new TextEncoder().encode(env.JWT_SECRET)
}

export async function createAccessToken(
  claims: AccessTokenClaims,
  env: Env,
): Promise<{ token: string; expiresIn: number }> {
  const expiresIn = env.ACCESS_TOKEN_TTL_MINUTES * 60
  const token = await new SignJWT({ role: claims.role, type: 'access' })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(String(claims.userId))
    .setIssuer(env.JWT_ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .setJti(randomUUID())
    .sign(secretKey(env))
  return { token, expiresIn }
}

export async function verifyAccessToken(token: string, env: Env): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, secretKey(env), {
      algorithms: [ALGORITHM], // never trust the token's own "alg" header
      issuer: env.JWT_ISSUER,
      requiredClaims: ['sub', 'exp', 'iat'],
    })
    const userId = Number(payload.sub)
    if (payload.type !== 'access' || !Number.isInteger(userId)) {
      throw new AuthenticationError('Invalid access token.')
    }
    return { userId, role: String(payload.role) }
  } catch (error) {
    if (error instanceof AuthenticationError) throw error
    if (error instanceof errors.JWTExpired) throw new AuthenticationError('Access token expired.')
    throw new AuthenticationError('Invalid access token.')
  }
}

/** Opaque random token. Only its hash is stored in the database. */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url')
}

/**
 * SHA-256 is enough here: the token is 256 random bits, so it can't be brute-forced.
 * Passwords are different (low entropy) and need a slow hash like Argon2.
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
