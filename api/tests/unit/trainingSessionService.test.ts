import {
  getAllSessions,
  getSessionById,
  createRegistration,
  getSessionRegistrations,
} from '../../src/services/trainingSessionService'
import prisma from '../../src/lib/prisma'

jest.mock('../../src/lib/prisma', () => ({
  __esModule: true,
  default: {
    trainingSession: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    registration: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}))

const mockFindMany = prisma.trainingSession.findMany as jest.Mock
const mockFindUnique = prisma.trainingSession.findUnique as jest.Mock
const mockUpdateMany = prisma.trainingSession.updateMany as jest.Mock
const mockRegistrationCreate = prisma.registration.create as jest.Mock
const mockRegistrationFindMany = prisma.registration.findMany as jest.Mock
const mockTransaction = prisma.$transaction as jest.Mock

const mockSession = {
  id: 1,
  title: 'TDD in Agentic Development Loop',
  description: 'Learn test-driven development with AI assistance.',
  date: new Date('2026-07-01T09:00:00Z'),
  capacity: 20,
  registered: 5,
  location: 'Room A',
  deliveryMode: 'In-person',
  status: 'open',
}

const mockRegistration = {
  id: 1,
  sessionId: 1,
  name: 'Test Attendee',
  email: 'test@example.com',
  status: 'registered',
  createdAt: new Date().toISOString(),
}

afterEach(() => {
  jest.clearAllMocks()
})

describe('getAllSessions', () => {
  it('returns sessions ordered by date', async () => {
    const sessions = [
      mockSession,
      { ...mockSession, id: 2, date: new Date('2026-07-02T09:00:00Z') },
    ]
    mockFindMany.mockResolvedValue(sessions)

    const result = await getAllSessions()

    expect(result).toEqual(sessions)
    expect(mockFindMany).toHaveBeenCalledWith({ orderBy: { date: 'asc' } })
  })

  it('returns an empty array when no sessions exist', async () => {
    mockFindMany.mockResolvedValue([])

    const result = await getAllSessions()

    expect(result).toEqual([])
  })
})

describe('getSessionById', () => {
  it('returns the matching session', async () => {
    mockFindUnique.mockResolvedValue(mockSession)

    const result = await getSessionById(1)

    expect(result).toEqual(mockSession)
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { id: 1 } })
  })

  it('returns null when session does not exist', async () => {
    mockFindUnique.mockResolvedValue(null)

    const result = await getSessionById(999)

    expect(result).toBeNull()
  })
})

describe('createRegistration', () => {
  type ServiceError = { status: number; error: string }

  beforeEach(() => {
    mockTransaction.mockImplementation((fn) =>
      fn({
        trainingSession: { updateMany: mockUpdateMany },
        registration: { create: mockRegistrationCreate },
      })
    )
  })

  it('creates a registration for a valid session with enough capacity', async () => {
    mockFindUnique.mockResolvedValue(mockSession)
    mockUpdateMany.mockResolvedValue({ count: 1 })
    mockRegistrationCreate.mockResolvedValue(mockRegistration)

    const result = await createRegistration(1, 'Test Attendee', 'test@example.com')

    expect(result).toEqual(mockRegistration)
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { id: 1 } })
    expect(mockTransaction).toHaveBeenCalled()
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { id: 1, registered: { lt: mockSession.capacity } },
      data: { registered: { increment: 1 } },
    })
  })

  it('persists the trimmed name and email', async () => {
    mockFindUnique.mockResolvedValue(mockSession)
    mockUpdateMany.mockResolvedValue({ count: 1 })
    mockRegistrationCreate.mockResolvedValue(mockRegistration)

    await createRegistration(1, '  Test Attendee  ', '  test@example.com  ')

    expect(mockRegistrationCreate).toHaveBeenCalledWith({
      data: {
        sessionId: 1,
        name: 'Test Attendee',
        email: 'test@example.com',
        status: 'registered',
      },
    })
  })

  it.each([
    ['name is empty', '', 'test@example.com', 'Name and email are required'],
    ['email is empty', 'Test Attendee', '', 'Name and email are required'],
    ['name is whitespace only', '   ', 'test@example.com', 'Name and email are required'],
    ['email format is invalid', 'Test Attendee', 'invalid-email', 'Invalid email format'],
  ])(
    'rejects with 400 when %s, without touching the database',
    async (_label, name, email, msg) => {
      await expect(createRegistration(1, name, email)).rejects.toEqual({
        status: 400,
        error: msg,
      } satisfies ServiceError)

      expect(mockFindUnique).not.toHaveBeenCalled()
      expect(mockTransaction).not.toHaveBeenCalled()
    }
  )

  it('rejects with 404 when the session does not exist', async () => {
    mockFindUnique.mockResolvedValue(null)

    await expect(createRegistration(1, 'Test Attendee', 'test@example.com')).rejects.toEqual({
      status: 404,
      error: 'Training session not found',
    } satisfies ServiceError)

    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('rejects with 409 and creates no registration when the session is full', async () => {
    mockFindUnique.mockResolvedValue(mockSession)
    mockUpdateMany.mockResolvedValue({ count: 0 })

    await expect(createRegistration(1, 'Test Attendee', 'test@example.com')).rejects.toEqual({
      status: 409,
      error: 'Training session is full',
    } satisfies ServiceError)

    expect(mockRegistrationCreate).not.toHaveBeenCalled()
  })
})

describe('getSessionRegistrations', () => {
  type ServiceError = { status: number; error: string }

  const at = (iso: string) => new Date(iso)

  it('rejects with 404 when the session does not exist', async () => {
    mockFindUnique.mockResolvedValue(null)

    await expect(getSessionRegistrations(999)).rejects.toEqual({
      status: 404,
      error: 'Training session not found',
    } satisfies ServiceError)

    expect(mockRegistrationFindMany).not.toHaveBeenCalled()
  })

  it('groups rows and normalises registered/confirmed to confirmed', async () => {
    mockFindUnique.mockResolvedValue(mockSession)
    mockRegistrationFindMany.mockResolvedValue([
      {
        id: 1,
        name: 'A',
        email: 'a@example.com',
        status: 'registered',
        createdAt: at('2026-01-01'),
      },
      {
        id: 2,
        name: 'B',
        email: 'b@example.com',
        status: 'waitlisted',
        createdAt: at('2026-01-02'),
      },
      {
        id: 3,
        name: 'C',
        email: 'c@example.com',
        status: 'confirmed',
        createdAt: at('2026-01-03'),
      },
    ])

    const result = await getSessionRegistrations(1)

    expect(result.confirmed.map((r) => [r.id, r.status])).toEqual([
      [1, 'confirmed'],
      [3, 'confirmed'],
    ])
    expect(result.waitlisted.map((r) => [r.id, r.status])).toEqual([[2, 'waitlisted']])
  })

  it('queries only active statuses, oldest first, so cancelled rows never come back', async () => {
    mockFindUnique.mockResolvedValue(mockSession)
    mockRegistrationFindMany.mockResolvedValue([])

    const result = await getSessionRegistrations(1)

    expect(result).toEqual({ confirmed: [], waitlisted: [] })
    expect(mockRegistrationFindMany).toHaveBeenCalledWith({
      where: { sessionId: 1, status: { in: ['registered', 'confirmed', 'waitlisted'] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, email: true, status: true, createdAt: true },
    })
  })
})
