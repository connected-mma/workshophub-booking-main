import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'
import { createTempSession, deleteSessions } from '../helpers/rosterFixtures'

describe('GET /api/training-sessions/:id/registrations — entry fields', () => {
  const sessionIds: number[] = []

  afterAll(async () => {
    await deleteSessions(sessionIds)
    await prisma.$disconnect()
  })

  it('includes id, name, email, status and createdAt with a normalised status', async () => {
    const session = await createTempSession()
    sessionIds.push(session.id)
    await prisma.registration.createMany({
      data: [
        { sessionId: session.id, name: 'Conf', email: 'conf@example.com', status: 'registered' },
        { sessionId: session.id, name: 'Wait', email: 'wait@example.com', status: 'waitlisted' },
      ],
    })

    const response = await request(app).get(`/api/training-sessions/${session.id}/registrations`)

    expect(response.status).toBe(200)
    expect(response.body.confirmed[0]).toEqual({
      id: expect.any(Number),
      name: 'Conf',
      email: 'conf@example.com',
      status: 'confirmed',
      createdAt: expect.any(String),
    })
    expect(response.body.waitlisted[0]).toEqual({
      id: expect.any(Number),
      name: 'Wait',
      email: 'wait@example.com',
      status: 'waitlisted',
      createdAt: expect.any(String),
    })
  })
})
