import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'
import { createTempSession, deleteSessions } from '../helpers/rosterFixtures'

describe('GET /api/training-sessions/:id/registrations — ordering', () => {
  const sessionIds: number[] = []

  afterAll(async () => {
    await deleteSessions(sessionIds)
    await prisma.$disconnect()
  })

  it('lists entries oldest first within each array', async () => {
    const session = await createTempSession()
    sessionIds.push(session.id)
    // Insert the newer row first so id order and createdAt order disagree.
    await prisma.registration.create({
      data: {
        sessionId: session.id,
        name: 'Newer',
        email: 'newer@example.com',
        status: 'waitlisted',
        createdAt: new Date('2030-01-02T00:00:00Z'),
      },
    })
    await prisma.registration.create({
      data: {
        sessionId: session.id,
        name: 'Older',
        email: 'older@example.com',
        status: 'waitlisted',
        createdAt: new Date('2030-01-01T00:00:00Z'),
      },
    })

    const response = await request(app).get(`/api/training-sessions/${session.id}/registrations`)

    expect(response.status).toBe(200)
    const names = (response.body.waitlisted as { name: string }[]).map((r) => r.name)
    expect(names).toEqual(['Older', 'Newer'])
  })
})
