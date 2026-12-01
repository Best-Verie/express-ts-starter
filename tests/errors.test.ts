import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { createApp } from '../src/app.js'
import { ConflictError } from '../src/lib/errors.js'
import { parse } from '../src/lib/validate.js'
import { testEnv, useTestDatabase } from './helpers/test-db.js'

const { db } = useTestDatabase()

const payloadSchema = z.object({ title: z.string().min(3) })

const app = createApp({
  env: testEnv(),
  db,
  registerExtraRoutes(app) {
    app.get('/_test/conflict', () => {
      throw new ConflictError('Already exists.', { title: 'Taken.' })
    })
    app.post('/_test/validate', (req, res) => {
      res.json(parse(payloadSchema, req.body))
    })
    app.get('/_test/crash', async () => {
      await Promise.resolve()
      throw new Error('secret internal detail')
    })
  },
})

describe('error handling', () => {
  it('returns AppErrors in the standard shape', async () => {
    const response = await request(app).get('/_test/conflict')

    expect(response.status).toBe(409)
    expect(response.body.error).toMatchObject({
      code: 'conflict',
      message: 'Already exists.',
      fieldErrors: { title: 'Taken.' },
    })
    expect(response.body.error.requestId).toBe(response.headers['x-request-id'])
  })

  it('maps validation issues to fields', async () => {
    const response = await request(app).post('/_test/validate').send({ title: 'ab' })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('validation_error')
    expect(Object.keys(response.body.error.fieldErrors)).toEqual(['title'])
  })

  it('rejects malformed JSON with 400', async () => {
    const response = await request(app)
      .post('/_test/validate')
      .set('Content-Type', 'application/json')
      .send('{"title":')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('invalid_json')
  })

  it('returns a standard 404 for unknown routes', async () => {
    const response = await request(app).get('/nope')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('not_found')
  })

  it('hides details of unexpected errors, including async ones', async () => {
    const response = await request(app).get('/_test/crash')

    expect(response.status).toBe(500)
    expect(response.body.error.code).toBe('internal_error')
    expect(response.text).not.toContain('secret')
  })
})

describe('request IDs', () => {
  it('echoes a safe incoming request ID', async () => {
    const response = await request(app).get('/health').set('X-Request-ID', 'abc-123')

    expect(response.headers['x-request-id']).toBe('abc-123')
  })

  it('replaces an unsafe incoming request ID', async () => {
    const response = await request(app).get('/health').set('X-Request-ID', 'bad id <script>')

    expect(response.headers['x-request-id']).not.toBe('bad id <script>')
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
  })
})
