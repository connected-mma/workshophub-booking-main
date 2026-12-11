import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('POST /api/training-sessions/:id/registrations — 404 unknown session', () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('returns 404 when the session id does not exist', async () => {
    const response = await request(app)
      .post('/api/training-sessions/2147483647/registrations')
      .send({ name: 'Ada Lovelace', email: 'test-ada@example.com' })

    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'Training session not found' })
  })

  // Deliberate difference from GET /:id (which returns 400 for a non-numeric id).
  it('returns 404 when the session id is not numeric', async () => {
    const response = await request(app)
      .post('/api/training-sessions/abc/registrations')
      .send({ name: 'Ada Lovelace', email: 'test-ada@example.com' })

    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'Training session not found' })
  })
})
