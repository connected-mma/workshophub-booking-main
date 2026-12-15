import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'
import { createTempSession, deleteSessions } from '../helpers/rosterFixtures'

describe('GET /api/training-sessions/:id/registrations — cancelled excluded', () => {
  const sessionIds: number[] = []

  afterAll(async () => {
    await deleteSessions(sessionIds)
    await prisma.$disconnect()
  })

  it('returns no cancelled registrations in either array', async () => {
    const session = await createTempSession()
    sessionIds.push(session.id)
    await prisma.registration.createMany({
      data: [
        { sessionId: session.id, name: 'Kept', email: 'kept@example.com', status: 'registered' },
        { sessionId: session.id, name: 'Gone', email: 'gone@example.com', status: 'cancelled' },
      ],
    })

    const response = await request(app).get(`/api/training-sessions/${session.id}/registrations`)

    expect(response.status).toBe(200)
    const entries = [...response.body.confirmed, ...response.body.waitlisted] as { name: string }[]
    expect(entries.map((r) => r.name)).toEqual(['Kept'])
  })
})
