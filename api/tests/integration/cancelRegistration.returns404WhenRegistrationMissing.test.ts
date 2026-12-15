import request from 'supertest'
import app from '../../src/app'
import prisma from '../../src/lib/prisma'

describe('DELETE /api/training-sessions/:id/registrations/:registrationId — 404', () => {
  let createdSessionIds: number[] = []

  async function createSession(registered: number) {
    const session = await prisma.trainingSession.create({
      data: {
        title: 'Test-only session for cancel 404',
        description: 'Created by integration test',
        date: new Date('2030-01-01T09:00:00.000Z'),
        capacity: 3,
        registered,
        location: 'Test Room',
        deliveryMode: 'in-person',
      },
    })
    createdSessionIds = [...createdSessionIds, session.id]
    return session
  }

  afterEach(async () => {
    await prisma.registration.deleteMany({ where: { sessionId: { in: createdSessionIds } } })
    await prisma.trainingSession.deleteMany({ where: { id: { in: createdSessionIds } } })
    createdSessionIds = []
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  const notFound = { error: 'Registration not found' }

  it('returns 404 for an unknown registration on an existing session', async () => {
    const session = await createSession(0)

    const response = await request(app).delete(
      `/api/training-sessions/${session.id}/registrations/2147483647`
    )

    expect(response.status).toBe(404)
    expect(response.body).toEqual(notFound)
  })

  it('returns 404 for an unknown session', async () => {
    const response = await request(app).delete(
      '/api/training-sessions/2147483647/registrations/2147483647'
    )

    expect(response.status).toBe(404)
    expect(response.body).toEqual(notFound)
  })

  it('returns 404 and changes nothing for a registration that belongs to another session', async () => {
    const owner = await createSession(1)
    const other = await createSession(1)
    const registration = await prisma.registration.create({
      data: {
        sessionId: owner.id,
        name: 'Ada Lovelace',
        email: 'test-ada@example.com',
        status: 'registered',
      },
    })

    const response = await request(app).delete(
      `/api/training-sessions/${other.id}/registrations/${registration.id}`
    )

    expect(response.status).toBe(404)
    expect(response.body).toEqual(notFound)

    const stored = await prisma.registration.findUnique({ where: { id: registration.id } })
    const ownerAfter = await prisma.trainingSession.findUnique({ where: { id: owner.id } })
    const otherAfter = await prisma.trainingSession.findUnique({ where: { id: other.id } })
    expect(stored?.status).toBe('registered')
    expect(ownerAfter?.registered).toBe(1)
    expect(otherAfter?.registered).toBe(1)
  })

  it.each([
    ['session id', '/api/training-sessions/abc/registrations/1'],
    ['registration id', '/api/training-sessions/1/registrations/abc'],
  ])('returns 404 when the %s is not numeric', async (_label, path) => {
    const response = await request(app).delete(path)

    expect(response.status).toBe(404)
    expect(response.body).toEqual(notFound)
  })
})
