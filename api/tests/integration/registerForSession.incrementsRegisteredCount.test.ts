import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('POST /api/training-sessions/:id/registrations — registered count', () => {
  let sessionId: number | undefined

  async function createSession(capacity: number) {
    const session = await prisma.trainingSession.create({
      data: {
        title: `Test-only session for registered count (capacity ${capacity})`,
        description: 'Created by integration test',
        date: new Date('2030-01-01T09:00:00.000Z'),
        capacity,
        registered: 0,
        location: 'Test Room',
        deliveryMode: 'in-person',
      },
    })
    sessionId = session.id
    return session
  }

  async function state() {
    const session = await prisma.trainingSession.findUnique({ where: { id: sessionId } })
    const rows = await prisma.registration.count({ where: { sessionId } })
    return { registered: session?.registered, rows }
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

  it('increments registered by one per success and keeps it equal to the row count', async () => {
    const session = await createSession(3)

    for (const n of [1, 2]) {
      const response = await request(app)
        .post(`/api/training-sessions/${session.id}/registrations`)
        .send({ name: `Attendee ${n}`, email: `test-attendee-${n}@example.com` })
      expect(response.status).toBe(201)
    }

    expect(await state()).toEqual({ registered: 2, rows: 2 })

    const rejected = await request(app)
      .post(`/api/training-sessions/${session.id}/registrations`)
      .send({ name: 'Attendee 3', email: 'not-an-email' })
    expect(rejected.status).toBe(400)

    expect(await state()).toEqual({ registered: 2, rows: 2 })
  })

  it('never oversells the last seat under concurrent submissions', async () => {
    const session = await createSession(1)

    const responses = await Promise.all(
      [1, 2].map((n) =>
        request(app)
          .post(`/api/training-sessions/${session.id}/registrations`)
          .send({ name: `Racer ${n}`, email: `test-racer-${n}@example.com` })
      )
    )

    const statuses = responses.map((r) => r.status).sort()
    expect(statuses).toEqual([201, 409])
    expect(await state()).toEqual({ registered: 1, rows: 1 })
  })
})
