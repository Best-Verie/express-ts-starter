import { SignJWT } from 'jose'
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { authHeader, createUser, DEFAULT_PASSWORD, refreshCookieFrom } from './helpers/factories.js'
import { testEnv, useTestDatabase } from './helpers/test-db.js'

const AUTH = '/api/v1/auth'
const env = testEnv()
const { db } = useTestDatabase()

// A fresh app (and so a fresh login rate limiter) per test.
const newApp = () => createApp({ env, db })

function signToken(payload: Record<string, unknown>, secret: string, expiresIn = '5m') {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(env.JWT_ISSUER)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(new TextEncoder().encode(secret))
}

describe('POST /auth/register', () => {
  it('creates a member with a normalized email and no password in the response', async () => {
    const response = await request(newApp())
      .post(`${AUTH}/register`)
      .send({ email: 'New@Example.com', fullName: '  New User ', password: DEFAULT_PASSWORD })

    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({
      email: 'new@example.com',
      fullName: 'New User',
      role: 'member',
    })
    expect(response.text.toLowerCase()).not.toContain('password')
  })

  it('returns a field error for a duplicate email (case-insensitive)', async () => {
    await createUser(db, { email: 'taken@example.com' })

    const response = await request(newApp())
      .post(`${AUTH}/register`)
      .send({ email: 'TAKEN@example.com', fullName: 'X', password: DEFAULT_PASSWORD })

    expect(response.status).toBe(409)
    expect(response.body.error.fieldErrors).toEqual({ email: 'Email already registered.' })
  })

  it('rejects a short password', async () => {
    const response = await request(newApp())
      .post(`${AUTH}/register`)
      .send({ email: 'a@example.com', fullName: 'A', password: 'short' })

    expect(response.status).toBe(422)
    expect(response.body.error.fieldErrors).toHaveProperty('password')
  })
})

describe('POST /auth/login', () => {
  it('returns an access token and sets a secure-by-default refresh cookie', async () => {
    await createUser(db)

    const response = await request(newApp())
      .post(`${AUTH}/login`)
      .send({ email: 'member@example.com', password: DEFAULT_PASSWORD })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ tokenType: 'bearer', expiresIn: 900 })
    expect(response.body).not.toHaveProperty('refreshToken')
    const cookie = String(response.headers['set-cookie']).toLowerCase()
    expect(cookie).toContain('httponly')
    expect(cookie).toContain('samesite=strict')
    expect(cookie).toContain('path=/api/v1/auth')
  })

  it('gives the same answer for a wrong password and an unknown email', async () => {
    await createUser(db)
    const app = newApp()

    const wrongPassword = await request(app)
      .post(`${AUTH}/login`)
      .send({ email: 'member@example.com', password: 'nope-nope-nope' })
    const unknownEmail = await request(app)
      .post(`${AUTH}/login`)
      .send({ email: 'ghost@example.com', password: 'nope-nope-nope' })

    expect(wrongPassword.status).toBe(401)
    expect(unknownEmail.status).toBe(401)
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message)
  })

  it('refuses disabled accounts', async () => {
    await createUser(db, { email: 'off@example.com', isActive: false })

    const response = await request(newApp())
      .post(`${AUTH}/login`)
      .send({ email: 'off@example.com', password: DEFAULT_PASSWORD })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('account_disabled')
  })

  it('rate limits repeated failures, even with the right password afterwards', async () => {
    await createUser(db)
    const app = newApp()

    for (let attempt = 0; attempt < env.LOGIN_MAX_FAILURES; attempt++) {
      const response = await request(app)
        .post(`${AUTH}/login`)
        .send({ email: 'member@example.com', password: 'wrong-password-x' })
      expect(response.status).toBe(401)
    }

    const blocked = await request(app)
      .post(`${AUTH}/login`)
      .send({ email: 'member@example.com', password: DEFAULT_PASSWORD })
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0)
  })
})

describe('GET /auth/me', () => {
  it('requires a token', async () => {
    const response = await request(newApp()).get(`${AUTH}/me`)

    expect(response.status).toBe(401)
    expect(response.headers['www-authenticate']).toBe('Bearer')
  })

  it('returns the current user', async () => {
    await createUser(db, { email: 'agent@example.com', role: 'agent' })
    const app = newApp()

    const response = await request(app)
      .get(`${AUTH}/me`)
      .set(await authHeader(app, 'agent@example.com'))

    expect(response.status).toBe(200)
    expect(response.body.role).toBe('agent')
  })

  it('rejects an expired token', async () => {
    const user = await createUser(db)
    const token = await signToken(
      { sub: String(user.id), type: 'access' },
      env.JWT_SECRET,
      '-1m', // already expired
    )

    const response = await request(newApp())
      .get(`${AUTH}/me`)
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(401)
    expect(response.body.error.message).toBe('Access token expired.')
  })

  it('rejects a token signed with another key', async () => {
    const user = await createUser(db)
    const token = await signToken(
      { sub: String(user.id), type: 'access' },
      'attacker-key-attacker-key-attacker-key',
    )

    const response = await request(newApp())
      .get(`${AUTH}/me`)
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(401)
  })
})

describe('refresh and logout', () => {
  async function login(app: ReturnType<typeof newApp>) {
    const response = await request(app)
      .post(`${AUTH}/login`)
      .send({ email: 'member@example.com', password: DEFAULT_PASSWORD })
    return refreshCookieFrom(response)
  }

  it('rotates the refresh token', async () => {
    await createUser(db)
    const app = newApp()
    const first = await login(app)

    const response = await request(app)
      .post(`${AUTH}/refresh`)
      .set('Cookie', `refresh_token=${first}`)

    expect(response.status).toBe(200)
    expect(response.body.accessToken).toBeTruthy()
    expect(refreshCookieFrom(response)).not.toBe(first)
  })

  it('revokes the whole family when an old token is reused', async () => {
    await createUser(db)
    const app = newApp()
    const stolen = await login(app)
    const rotated = await request(app)
      .post(`${AUTH}/refresh`)
      .set('Cookie', `refresh_token=${stolen}`)
    const current = refreshCookieFrom(rotated)

    const replay = await request(app)
      .post(`${AUTH}/refresh`)
      .set('Cookie', `refresh_token=${stolen}`)
    const legit = await request(app)
      .post(`${AUTH}/refresh`)
      .set('Cookie', `refresh_token=${current}`)

    expect(replay.status).toBe(401)
    expect(legit.status).toBe(401) // the newest token died with the family
  })

  it('rejects a missing cookie', async () => {
    expect((await request(newApp()).post(`${AUTH}/refresh`)).status).toBe(401)
  })

  it('logout revokes the refresh token and clears the cookie', async () => {
    await createUser(db)
    const app = newApp()
    const token = await login(app)

    const logout = await request(app).post(`${AUTH}/logout`).set('Cookie', `refresh_token=${token}`)
    const refresh = await request(app)
      .post(`${AUTH}/refresh`)
      .set('Cookie', `refresh_token=${token}`)

    expect(logout.status).toBe(204)
    expect(String(logout.headers['set-cookie'])).toContain('refresh_token=;')
    expect(refresh.status).toBe(401)
  })
})
