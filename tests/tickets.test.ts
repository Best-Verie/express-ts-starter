import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { createApp } from '../src/app.js'
import type { User } from '../src/db/schema.js'
import { authHeader, createTicket, createUser } from './helpers/factories.js'
import { testEnv, useTestDatabase } from './helpers/test-db.js'

const TICKETS = '/api/v1/tickets'
const { db } = useTestDatabase()
const app = createApp({ env: testEnv(), db })

const VALID_TICKET = {
  title: 'Cannot log in to mobile app',
  description: 'Login fails with invalid session after OTP.',
  priority: 'high',
}

let member: User
let otherMember: User
let agent: User
let admin: User
let headers: Record<'member' | 'other' | 'agent' | 'admin', { Authorization: string }>

beforeEach(async () => {
  member = await createUser(db, { email: 'member@example.com' })
  otherMember = await createUser(db, { email: 'other@example.com' })
  agent = await createUser(db, { email: 'agent@example.com', role: 'agent' })
  admin = await createUser(db, { email: 'admin@example.com', role: 'admin' })
  headers = {
    member: await authHeader(app, member.email),
    other: await authHeader(app, otherMember.email),
    agent: await authHeader(app, agent.email),
    admin: await authHeader(app, admin.email),
  }
})

describe('create', () => {
  it('creates an open ticket owned by the caller', async () => {
    const response = await request(app).post(TICKETS).set(headers.member).send(VALID_TICKET)

    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({
      status: 'open',
      priority: 'high',
      createdBy: { id: member.id, fullName: 'Member' },
      assignee: null,
    })
  })

  it('requires authentication', async () => {
    expect((await request(app).post(TICKETS).send(VALID_TICKET)).status).toBe(401)
  })

  it('validates every field', async () => {
    const response = await request(app)
      .post(TICKETS)
      .set(headers.member)
      .send({ title: 'abc', description: 'short', priority: 'urgent' })

    expect(response.status).toBe(422)
    expect(Object.keys(response.body.error.fieldErrors).sort()).toEqual([
      'description',
      'priority',
      'title',
    ])
  })
})

describe('read and object-level access', () => {
  it('members only see their own tickets', async () => {
    const mine = await createTicket(db, member)
    await createTicket(db, otherMember)

    const response = await request(app).get(TICKETS).set(headers.member)

    expect(response.body.total).toBe(1)
    expect(response.body.items.map((t: { id: number }) => t.id)).toEqual([mine.id])
  })

  it("returns 404 for someone else's ticket", async () => {
    const theirs = await createTicket(db, otherMember)

    const response = await request(app).get(`${TICKETS}/${theirs.id}`).set(headers.member)

    expect(response.status).toBe(404)
  })

  it('agents see all tickets', async () => {
    await createTicket(db, member)
    await createTicket(db, otherMember)

    const response = await request(app).get(TICKETS).set(headers.agent)

    expect(response.body.total).toBe(2)
  })

  it('rejects a non-numeric id', async () => {
    const response = await request(app).get(`${TICKETS}/abc`).set(headers.member)

    expect(response.status).toBe(422)
    expect(response.body.error.fieldErrors).toHaveProperty('id')
  })
})

describe('list: filters, search, sort, pagination', () => {
  it('filters by search and status', async () => {
    await createTicket(db, member, { title: 'Update phone number', status: 'resolved' })
    await createTicket(db, member, { title: 'Phone app crashes on start' })
    await createTicket(db, member, { title: 'Loan statement wrong' })

    const bySearch = await request(app).get(TICKETS).query({ q: 'phone' }).set(headers.agent)
    const byStatus = await request(app)
      .get(TICKETS)
      .query({ q: 'phone', status: 'open' })
      .set(headers.agent)

    expect(bySearch.body.total).toBe(2)
    expect(byStatus.body.items.map((t: { title: string }) => t.title)).toEqual([
      'Phone app crashes on start',
    ])
  })

  it('treats LIKE wildcards in search literally', async () => {
    await createTicket(db, member, { title: 'Plain title here' })

    const response = await request(app).get(TICKETS).query({ q: '%' }).set(headers.member)

    expect(response.body.total).toBe(0)
  })

  it('sorts by priority in business order', async () => {
    for (const priority of ['medium', 'high', 'low'] as const) {
      await createTicket(db, member, { priority })
    }

    const response = await request(app)
      .get(TICKETS)
      .query({ sort: '-priority' })
      .set(headers.member)

    expect(response.body.items.map((t: { priority: string }) => t.priority)).toEqual([
      'high',
      'medium',
      'low',
    ])
  })

  it('paginates', async () => {
    for (let i = 0; i < 5; i++) await createTicket(db, member)

    const response = await request(app)
      .get(TICKETS)
      .query({ page: 2, pageSize: 2 })
      .set(headers.member)

    expect(response.body.items).toHaveLength(2)
    expect(response.body).toMatchObject({ total: 5, page: 2, pageSize: 2, pages: 3 })
  })

  it('caps the page size', async () => {
    const response = await request(app).get(TICKETS).query({ pageSize: 1000 }).set(headers.member)

    expect(response.status).toBe(422)
    expect(response.body.error.fieldErrors).toHaveProperty('pageSize')
  })
})

describe('update', () => {
  it('members can edit their own open ticket; other fields stay unchanged', async () => {
    const ticket = await createTicket(db, member)

    const response = await request(app)
      .patch(`${TICKETS}/${ticket.id}`)
      .set(headers.member)
      .send({ title: 'Loan statement missing April entry' })

    expect(response.status).toBe(200)
    expect(response.body.title).toBe('Loan statement missing April entry')
    expect(response.body.description).toBe(ticket.description)
  })

  it('members cannot change status', async () => {
    const ticket = await createTicket(db, member)

    const response = await request(app)
      .patch(`${TICKETS}/${ticket.id}`)
      .set(headers.member)
      .send({ status: 'resolved' })

    expect(response.status).toBe(403)
  })

  it('members cannot edit a resolved ticket', async () => {
    const ticket = await createTicket(db, member, { status: 'resolved' })

    const response = await request(app)
      .patch(`${TICKETS}/${ticket.id}`)
      .set(headers.member)
      .send({ title: 'Changed after resolution' })

    expect(response.status).toBe(409)
  })

  it('rejects unknown fields', async () => {
    const ticket = await createTicket(db, member)

    const response = await request(app)
      .patch(`${TICKETS}/${ticket.id}`)
      .set(headers.agent)
      .send({ stauts: 'resolved' })

    expect(response.status).toBe(422)
  })

  it('agents assign, change status and unassign', async () => {
    const ticket = await createTicket(db, member)
    const url = `${TICKETS}/${ticket.id}`

    const assigned = await request(app)
      .patch(url)
      .set(headers.agent)
      .send({ assigneeId: agent.id, status: 'in_progress' })
    const unassigned = await request(app).patch(url).set(headers.agent).send({ assigneeId: null })

    expect(assigned.status).toBe(200)
    expect(assigned.body.assignee).toEqual({ id: agent.id, fullName: 'Agent' })
    expect(unassigned.body.assignee).toBeNull()
    expect(unassigned.body.status).toBe('in_progress') // omitted field left alone
  })

  it('cannot assign to a member', async () => {
    const ticket = await createTicket(db, member)

    const response = await request(app)
      .patch(`${TICKETS}/${ticket.id}`)
      .set(headers.agent)
      .send({ assigneeId: member.id })

    expect(response.status).toBe(422)
    expect(response.body.error.fieldErrors).toHaveProperty('assigneeId')
  })
})

describe('delete', () => {
  it('only admins can delete', async () => {
    const ticket = await createTicket(db, member)
    const url = `${TICKETS}/${ticket.id}`

    expect((await request(app).delete(url).set(headers.member)).status).toBe(403)
    expect((await request(app).delete(url).set(headers.agent)).status).toBe(403)
    expect((await request(app).delete(url).set(headers.admin)).status).toBe(204)
    expect((await request(app).get(url).set(headers.admin)).status).toBe(404)
  })
})

describe('GET /users/assignable', () => {
  it('is staff only and lists active agents and admins', async () => {
    const forbidden = await request(app).get('/api/v1/users/assignable').set(headers.member)
    const allowed = await request(app).get('/api/v1/users/assignable').set(headers.agent)

    expect(forbidden.status).toBe(403)
    expect(allowed.body.map((u: { id: number }) => u.id).sort()).toEqual(
      [agent.id, admin.id].sort(),
    )
  })
})
