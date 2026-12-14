import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('POST /api/training-sessions/:id/registrations — 400 validation', () => {
  let sessionId: number | undefined

  beforeEach(async () => {
    const session = await prisma.trainingSession.create({
      data: {
        title: 'Test-only session for 400 registration',
        description: 'Created by integration test',
        date: new Date('2030-01-01T09:00:00.000Z'),
        capacity: 10,
        registered: 0,
        location: 'Test Room',
        deliveryMode: 'in-person',
      },
    })
    sessionId = session.id
  })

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

  async function expectNoStateChange() {
    const registrations = await prisma.registration.count({ where: { sessionId } })
    const session = await prisma.trainingSession.findUnique({ where: { id: sessionId } })
    expect(registrations).toBe(0)
    expect(session?.registered).toBe(0)
  }

  it('returns 400 when the body is empty', async () => {
    const response = await request(app)
      .post(`/api/training-sessions/${sessionId}/registrations`)
      .send({})

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Name and email are required' })
    await expectNoStateChange()
  })

  it('returns 400 when only the name is provided', async () => {
    const response = await request(app)
      .post(`/api/training-sessions/${sessionId}/registrations`)
      .send({ name: 'Ada Lovelace' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Name and email are required' })
    await expectNoStateChange()
  })

  it('returns 400 when only the email is provided', async () => {
    const response = await request(app)
      .post(`/api/training-sessions/${sessionId}/registrations`)
      .send({ email: 'test-ada@example.com' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Name and email are required' })
    await expectNoStateChange()
  })

  it('returns 400 when the name is whitespace only', async () => {
    const response = await request(app)
      .post(`/api/training-sessions/${sessionId}/registrations`)
      .send({ name: '   ', email: 'test-ada@example.com' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Name and email are required' })
    await expectNoStateChange()
  })

  it('returns 400 when the email format is invalid', async () => {
    const response = await request(app)
      .post(`/api/training-sessions/${sessionId}/registrations`)
      .send({ name: 'Ada Lovelace', email: 'not-an-email' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: 'Invalid email format' })
    await expectNoStateChange()
  })
})
