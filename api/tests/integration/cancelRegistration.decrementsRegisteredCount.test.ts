import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('DELETE /api/training-sessions/:id/registrations/:registrationId — registered count', () => {
  let sessionId: number | undefined

  async function createSession(capacity: number, registered: number) {
    const session = await prisma.trainingSession.create({
      data: {
        title: `Test-only session for cancel count (capacity ${capacity})`,
        description: 'Created by integration test',
        date: new Date('2030-01-01T09:00:00.000Z'),
        capacity,
        registered,
        location: 'Test Room',
        deliveryMode: 'in-person',
      },
    })
    sessionId = session.id
    return session
  }

  async function addRegistration(id: number, n: number) {
    return prisma.registration.create({
      data: {
        sessionId: id,
        name: `Attendee ${n}`,
        email: `test-attendee-${n}@example.com`,
        status: 'registered',
      },
    })
  }

  async function state() {
    const session = await prisma.trainingSession.findUnique({ where: { id: sessionId } })
    const active = await prisma.registration.count({
      where: { sessionId, status: 'registered' },
    })
    return { registered: session?.registered, active }
  }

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

  it('decrements registered by one and keeps it equal to the active registrations', async () => {
    const session = await createSession(3, 2)
    const first = await addRegistration(session.id, 1)
    await addRegistration(session.id, 2)

    const response = await request(app).delete(
      `/api/training-sessions/${session.id}/registrations/${first.id}`
    )
    expect(response.status).toBe(200)
    expect(await state()).toEqual({ registered: 1, active: 1 })

    const again = await request(app).delete(
      `/api/training-sessions/${session.id}/registrations/${first.id}`
    )
    expect(again.status).toBe(409)
    expect(await state()).toEqual({ registered: 1, active: 1 })
  })

  it('releases the seat only once under concurrent cancellations', async () => {
    const session = await createSession(3, 1)
    const registration = await addRegistration(session.id, 1)

    const responses = await Promise.all(
      [1, 2].map(() =>
        request(app).delete(`/api/training-sessions/${session.id}/registrations/${registration.id}`)
      )
    )

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409])
    expect(await state()).toEqual({ registered: 0, active: 0 })
  })

  it('lets a full session accept a new registration after a cancellation', async () => {
    const session = await createSession(1, 1)
    const registration = await addRegistration(session.id, 1)

    const cancelled = await request(app).delete(
      `/api/training-sessions/${session.id}/registrations/${registration.id}`
    )
    expect(cancelled.status).toBe(200)

    const registered = await request(app)
      .post(`/api/training-sessions/${session.id}/registrations`)
      .send({ name: 'Grace Hopper', email: 'test-grace@example.com' })
    expect(registered.status).toBe(201)

    const after = await prisma.trainingSession.findUnique({ where: { id: session.id } })
    expect(after?.registered).toBe(1)
  })
})
