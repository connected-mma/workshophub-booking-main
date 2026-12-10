import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('POST /api/training-sessions/:id/registrations', () => {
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

  it('accepts { name, email } and returns 201 with the registration details', async () => {
    const session = await prisma.trainingSession.create({
      data: {
        title: 'Test-only session for 201 registration',
        description: 'Created by integration test',
        date: new Date('2030-01-01T09:00:00.000Z'),
        capacity: 10,
        registered: 0,
        location: 'Test Room',
        deliveryMode: 'in-person',
      },
    })
    sessionId = session.id

    const response = await request(app)
      .post(`/api/training-sessions/${session.id}/registrations`)
      .send({ name: 'Ada Lovelace', email: 'test-ada@example.com' })

    expect(response.status).toBe(201)
    expect(response.body).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        sessionId: expect.any(Number),
        name: expect.any(String),
        email: expect.any(String),
        status: expect.any(String),
        createdAt: expect.any(String),
      })
    )
    expect(response.body.sessionId).toBe(session.id)
    expect(response.body.name).toBe('Ada Lovelace')
    expect(response.body.email).toBe('test-ada@example.com')
    expect(response.body.status).toBe('registered')
  })
})
