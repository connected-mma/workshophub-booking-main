import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('GET /api/training-sessions/:id/registrations — 404', () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('returns 404 for an unknown session id', async () => {
    const response = await request(app).get('/api/training-sessions/999999/registrations')

    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'Training session not found' })
  })

  it('returns 404 for a non-numeric session id', async () => {
    const response = await request(app).get('/api/training-sessions/abc/registrations')

    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: 'Training session not found' })
  })
})
