import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import { loadEnv } from '../src/config/env.js'

describe('GET /health', () => {
  it('returns ok', async () => {
    const app = createApp({ env: loadEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }) })

    const response = await request(app).get('/health')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok' })
  })

  it('sets security headers and hides the framework', async () => {
    const app = createApp({ env: loadEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }) })

    const response = await request(app).get('/health')

    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['x-powered-by']).toBeUndefined()
  })
})

describe('loadEnv', () => {
  it('rejects invalid values with a readable message', () => {
    expect(() => loadEnv({ PORT: 'not-a-number' })).toThrow(/PORT/)
  })

  it('splits CORS origins', () => {
    expect(loadEnv({ CORS_ORIGINS: 'http://a.test, http://b.test' }).CORS_ORIGINS).toEqual([
      'http://a.test',
      'http://b.test',
    ])
  })
})
