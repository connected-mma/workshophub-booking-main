import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'
import { createTempSession, deleteSessions } from '../helpers/rosterFixtures'

describe('GET /api/training-sessions/:id/registrations — empty roster', () => {
  const sessionIds: number[] = []

  afterAll(async () => {
    await deleteSessions(sessionIds)
    await prisma.$disconnect()
  })

  it('returns two empty arrays when the session has no registrations', async () => {
    const session = await createTempSession()
    sessionIds.push(session.id)

    const response = await request(app).get(`/api/training-sessions/${session.id}/registrations`)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ confirmed: [], waitlisted: [] })
  })
})
