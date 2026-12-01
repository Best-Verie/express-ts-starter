import { Router, type CookieOptions, type Response } from 'express'

import type { Env } from '../../config/env.js'
import type { Database } from '../../db/client.js'
import { AuthenticationError, RateLimitedError } from '../../lib/errors.js'
import type { LoginRateLimiter } from '../../lib/rate-limit.js'
import { parse } from '../../lib/validate.js'
import { currentUser, requireAuth } from '../../middleware/auth.js'
import { toUserResponse } from '../users/users.repository.js'
import { loginSchema, registerSchema } from './auth.schemas.js'
import * as auth from './auth.service.js'

type AuthRouterDeps = {
  db: Database
  env: Env
  loginLimiter: LoginRateLimiter
}

export function authRouter({ db, env, loginLimiter }: AuthRouterDeps): Router {
  const router = Router()

  const cookieOptions: CookieOptions = {
    httpOnly: true, // JavaScript can't read it, so XSS can't steal it
    secure: env.REFRESH_COOKIE_SECURE,
    sameSite: 'strict', // not sent on cross-site requests, which blocks CSRF here
    path: `${env.API_PREFIX}/auth`, // only sent to the auth endpoints
  }

  function sendTokens(res: Response, tokens: auth.IssuedTokens): void {
    res.cookie(env.REFRESH_COOKIE_NAME, tokens.refreshToken, {
      ...cookieOptions,
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    })
    // The refresh token is only in the cookie, never in the JSON body.
    res.json({ accessToken: tokens.accessToken, tokenType: 'bearer', expiresIn: tokens.expiresIn })
  }

  function refreshCookie(cookies: unknown): string | undefined {
    const value: unknown =
      typeof cookies === 'object' && cookies !== null
        ? (cookies as Record<string, unknown>)[env.REFRESH_COOKIE_NAME]
        : undefined
    return typeof value === 'string' ? value : undefined
  }

  router.post('/register', async (req, res) => {
    const input = parse(registerSchema, req.body)
    const user = await auth.register(db, input)
    res.status(201).json(toUserResponse(user))
  })

  router.post('/login', async (req, res) => {
    const input = parse(loginSchema, req.body)
    const key = `${input.email.toLowerCase()}|${req.ip ?? 'unknown'}`

    const retryAfter = loginLimiter.retryAfterSeconds(key)
    if (retryAfter > 0) {
      throw new RateLimitedError('Too many failed login attempts. Try again later.', retryAfter)
    }

    let tokens: auth.IssuedTokens
    try {
      tokens = await auth.login(db, env, input)
    } catch (error) {
      if (error instanceof AuthenticationError) loginLimiter.recordFailure(key)
      throw error
    }
    loginLimiter.reset(key)
    sendTokens(res, tokens)
  })

  router.post('/refresh', async (req, res) => {
    sendTokens(res, await auth.refresh(db, env, refreshCookie(req.cookies)))
  })

  router.post('/logout', async (req, res) => {
    await auth.logout(db, refreshCookie(req.cookies))
    res.clearCookie(env.REFRESH_COOKIE_NAME, cookieOptions)
    res.status(204).end()
  })

  router.get('/me', requireAuth(db, env), (req, res) => {
    res.json(toUserResponse(currentUser(req)))
  })

  return router
}
