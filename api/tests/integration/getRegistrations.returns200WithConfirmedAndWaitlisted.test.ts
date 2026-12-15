import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'
import { createTempSession, deleteSessions } from '../helpers/rosterFixtures'

describe('GET /api/training-sessions/:id/registrations — 200 grouped lists', () => {
  const sessionIds: number[] = []

  afterAll(async () => {
    await deleteSessions(sessionIds)
    await prisma.$disconnect()
  })

  it('returns confirmed and waitlisted arrays', async () => {
    const session = await createTempSession()
    sessionIds.push(session.id)
    await prisma.registration.createMany({
      data: [
        { sessionId: session.id, name: 'A One', email: 'a@example.com', status: 'registered' },
        { sessionId: session.id, name: 'B Two', email: 'b@example.com', status: 'confirmed' },
        { sessionId: session.id, name: 'C Three', email: 'c@example.com', status: 'waitlisted' },
      ],
    })

    const response = await request(app).get(`/api/training-sessions/${session.id}/registrations`)

    expect(response.status).toBe(200)
    expect(response.body.confirmed).toHaveLength(2)
    expect(response.body.waitlisted).toHaveLength(1)
  })
})
