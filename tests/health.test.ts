import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { loadEnv } from '../src/config/env.js'
import { createDatabase } from '../src/db/client.js'
import { testEnv, useTestDatabase } from './helpers/test-db.js'

const { db } = useTestDatabase()
const app = createApp({ env: testEnv(), db })

describe('health', () => {
  it('liveness returns ok', async () => {
    const response = await request(app).get('/health')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok' })
  })

  it('readiness returns ready when the database is reachable', async () => {
    const response = await request(app).get('/health/ready')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ready' })
  })

  it('readiness returns 503 when the database is unreachable', async () => {
    const unreachable = createDatabase('postgres://nobody@127.0.0.1:1/nothing')
    const brokenApp = createApp({ env: testEnv(), db: unreachable.db })

    const response = await request(brokenApp).get('/health/ready')
    await unreachable.pool.end()

    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('service_unavailable')
  })

  it('sets security headers and hides the framework', async () => {
    const response = await request(app).get('/health')

    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['x-powered-by']).toBeUndefined()
  })
})

describe('loadEnv', () => {
  it('rejects invalid values with a readable message', () => {
    expect(() => loadEnv({ PORT: 'not-a-number' })).toThrow(/PORT/)
  })

  it('refuses to start without JWT_SECRET', () => {
    expect(() => loadEnv({})).toThrow(/JWT_SECRET/)
  })

  it('splits CORS origins', () => {
    expect(testEnv({ CORS_ORIGINS: 'http://a.test, http://b.test' }).CORS_ORIGINS).toEqual([
      'http://a.test',
      'http://b.test',
    ])
  })
})
