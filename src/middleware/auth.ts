import type { Request, RequestHandler } from 'express'

import type { Env } from '../config/env.js'
import type { Database } from '../db/client.js'
import type { User, UserRole } from '../db/schema.js'
import { AuthenticationError, ForbiddenError } from '../lib/errors.js'
import { verifyAccessToken } from '../modules/auth/tokens.js'
import { findUserById } from '../modules/users/users.repository.js'

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by requireAuth. Read it with currentUser(req). */
    user?: User
  }
}

/**
 * Verifies the Bearer token and loads the user on every request, so disabling an account
 * takes effect before its token expires.
 */
export function requireAuth(db: Database, env: Env): RequestHandler {
  return async (req, _res, next) => {
    const header = req.get('authorization')
    const [scheme, token] = header?.split(' ') ?? []
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new AuthenticationError()
    }
    const claims = await verifyAccessToken(token, env)
    const user = await findUserById(db, claims.userId)
    if (!user?.isActive) {
      throw new AuthenticationError('User not found or inactive.')
    }
    req.user = user
    next()
  }
}

/**
 * Route-level role check. Object-level rules (who may see *this* ticket) live in services.
 * Use after requireAuth.
 */
export function requireRoles(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(currentUser(req).role)) {
      throw new ForbiddenError()
    }
    next()
  }
}

/** The authenticated user. Throws if requireAuth didn't run, which is a programming error. */
export function currentUser(req: Request): User {
  if (!req.user) {
    throw new Error('currentUser() called on a route without requireAuth')
  }
  return req.user
}
