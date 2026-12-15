import {
  getAllSessions,
  getSessionById,
  createRegistration,
  cancelRegistration,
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
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}))

const mockFindMany = prisma.trainingSession.findMany as jest.Mock
const mockFindUnique = prisma.trainingSession.findUnique as jest.Mock
const mockUpdateMany = prisma.trainingSession.updateMany as jest.Mock
const mockRegistrationCreate = prisma.registration.create as jest.Mock
const mockRegistrationUpdateMany = prisma.registration.updateMany as jest.Mock
const mockRegistrationFindFirst = prisma.registration.findFirst as jest.Mock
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

describe('cancelRegistration', () => {
  type ServiceError = { status: number; error: string }

  beforeEach(() => {
    mockTransaction.mockImplementation((fn) =>
      fn({
        trainingSession: { updateMany: mockUpdateMany },
        registration: {
          updateMany: mockRegistrationUpdateMany,
          findFirst: mockRegistrationFindFirst,
        },
      })
    )
  })

  it('cancels a registered registration and releases one seat', async () => {
    mockRegistrationUpdateMany.mockResolvedValue({ count: 1 })
    mockUpdateMany.mockResolvedValue({ count: 1 })

    const result = await cancelRegistration(1, 7)

    expect(result).toEqual({ status: 'cancelled' })
    expect(mockRegistrationUpdateMany).toHaveBeenCalledWith({
      where: { id: 7, sessionId: 1, status: 'registered' },
      data: { status: 'cancelled' },
    })
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { id: 1, registered: { gt: 0 } },
      data: { registered: { decrement: 1 } },
    })
    expect(mockRegistrationFindFirst).not.toHaveBeenCalled()
  })

  it('rejects with 404 when no registration matches the session and id', async () => {
    mockRegistrationUpdateMany.mockResolvedValue({ count: 0 })
    mockRegistrationFindFirst.mockResolvedValue(null)

    await expect(cancelRegistration(1, 7)).rejects.toEqual({
      status: 404,
      error: 'Registration not found',
    } satisfies ServiceError)

    expect(mockRegistrationFindFirst).toHaveBeenCalledWith({ where: { id: 7, sessionId: 1 } })
    expect(mockUpdateMany).not.toHaveBeenCalled()
  })

  it('rejects with 409 and releases no seat when the registration is already cancelled', async () => {
    mockRegistrationUpdateMany.mockResolvedValue({ count: 0 })
    mockRegistrationFindFirst.mockResolvedValue({ ...mockRegistration, status: 'cancelled' })

    await expect(cancelRegistration(1, 1)).rejects.toEqual({
      status: 409,
      error: 'Registration already cancelled',
    } satisfies ServiceError)

    expect(mockUpdateMany).not.toHaveBeenCalled()
  })

  it('aborts when the counter cannot be decremented', async () => {
    mockRegistrationUpdateMany.mockResolvedValue({ count: 1 })
    mockUpdateMany.mockResolvedValue({ count: 0 })

    await expect(cancelRegistration(1, 1)).rejects.toThrow('Registered counter out of sync')
  })
})
