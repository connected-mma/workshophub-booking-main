import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('DELETE /api/training-sessions/:id/registrations/:registrationId — 200', () => {
  let sessionId: number | undefined

  afterEach(async () => {
    if (sessionId !== undefined) {
      await prisma.registration.deleteMany({ where: { sessionId } })
      await prisma.trainingSession.delete({ where: { id: sessionId } })
      sessionId = undefined
    }
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('returns 200 with { status: "cancelled" } and marks the registration cancelled', async () => {
    const session = await prisma.trainingSession.create({
      data: {
        title: 'Test-only session for cancel 200',
        description: 'Created by integration test',
        date: new Date('2030-01-01T09:00:00.000Z'),
        capacity: 3,
        registered: 1,
        location: 'Test Room',
        deliveryMode: 'in-person',
      },
    })
    sessionId = session.id
    const registration = await prisma.registration.create({
      data: {
        sessionId: session.id,
        name: 'Ada Lovelace',
        email: 'test-ada@example.com',
        status: 'registered',
      },
    })

    const response = await request(app).delete(
      `/api/training-sessions/${session.id}/registrations/${registration.id}`
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'cancelled' })

    const stored = await prisma.registration.findUnique({ where: { id: registration.id } })
    expect(stored?.status).toBe('cancelled')
  })
})
