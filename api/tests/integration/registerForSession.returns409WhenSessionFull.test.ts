import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('POST /api/training-sessions/:id/registrations — 409 session full', () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('returns 409 and changes nothing when the session is at capacity', async () => {
    // Read-only use of the seeded fixture: it must never be mutated or deleted.
    const full = await prisma.trainingSession.findFirst({
      where: { title: 'Full Workshop Fixture' },
    })
    if (!full) {
      throw new Error('Seeded "Full Workshop Fixture" session not found — run `make reset-db`')
    }
    expect(full.registered).toBeGreaterThanOrEqual(full.capacity)

    const rowsBefore = await prisma.registration.count({ where: { sessionId: full.id } })

    const response = await request(app)
      .post(`/api/training-sessions/${full.id}/registrations`)
      .send({ name: 'Ada Lovelace', email: 'test-ada@example.com' })

    expect(response.status).toBe(409)
    expect(response.body).toEqual({ error: 'Training session is full' })

    const after = await prisma.trainingSession.findUnique({ where: { id: full.id } })
    const rowsAfter = await prisma.registration.count({ where: { sessionId: full.id } })
    expect(after?.registered).toBe(full.registered)
    expect(rowsAfter).toBe(rowsBefore)
  })
})
