import prisma from '../lib/prisma'

export async function getAllSessions() {
  return prisma.trainingSession.findMany({
    orderBy: { date: 'asc' },
  })
}

export async function getSessionById(id: number) {
  return prisma.trainingSession.findUnique({
    where: { id },
  })
}

export async function createRegistration(sessionId: number, name: string, email: string) {
  // Validate before any DB access so a rejected request never touches state.
  const trimmedName = typeof name === 'string' ? name.trim() : ''
  const trimmedEmail = typeof email === 'string' ? email.trim() : ''

  if (trimmedName === '' || trimmedEmail === '') {
    throw { status: 400, error: 'Name and email are required' }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    throw { status: 400, error: 'Invalid email format' }
  }

  // Existence pre-check: a missing session must be 404, never a misleading 409.
  const session = await prisma.trainingSession.findUnique({ where: { id: sessionId } })
  if (!session) {
    throw { status: 404, error: 'Training session not found' }
  }

  // The conditional update is the authorization to insert: its affected-row count
  // is the capacity decision, so the counter can never exceed capacity.
  return prisma.$transaction(async (tx) => {
    const updated = await tx.trainingSession.updateMany({
      where: { id: sessionId, registered: { lt: session.capacity } },
      data: { registered: { increment: 1 } },
    })

    if (updated.count === 0) {
      // Session exists but is at capacity — abort the transaction with no writes.
      throw { status: 409, error: 'Training session is full' }
    }

    return tx.registration.create({
      data: {
        sessionId,
        name: trimmedName,
        email: trimmedEmail,
        status: 'registered',
      },
    })
  })
}

export interface RosterEntry {
  id: number
  name: string
  email: string
  status: 'confirmed' | 'waitlisted'
  createdAt: Date
}

export interface RegistrationRoster {
  confirmed: RosterEntry[]
  waitlisted: RosterEntry[]
}

export async function getSessionRegistrations(sessionId: number): Promise<RegistrationRoster> {
  const session = await prisma.trainingSession.findUnique({ where: { id: sessionId } })
  if (!session) {
    throw { status: 404, error: 'Training session not found' }
  }

  // Oldest first: WH-5 promotes the first waitlisted employee by createdAt.
  // Anything outside this status list (e.g. cancelled) is deliberately excluded.
  const rows = await prisma.registration.findMany({
    where: { sessionId, status: { in: ['registered', 'confirmed', 'waitlisted'] } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, email: true, status: true, createdAt: true },
  })

  const roster: RegistrationRoster = { confirmed: [], waitlisted: [] }
  for (const row of rows) {
    // Stored `registered` (WH-2) and `confirmed` (WH-3) both mean a confirmed seat.
    const status = row.status === 'waitlisted' ? 'waitlisted' : 'confirmed'
    roster[status].push({ ...row, status })
  }
  return roster
}

export async function cancelRegistration(
  sessionId: number,
  registrationId: number
): Promise<{ status: 'cancelled' }> {
  return prisma.$transaction(async (tx) => {
    // The conditional flip is the authority: only one of several concurrent cancels can
    // match status "registered", so the seat is released exactly once.
    const flipped = await tx.registration.updateMany({
      where: { id: registrationId, sessionId, status: 'registered' },
      data: { status: 'cancelled' },
    })

    if (flipped.count === 1) {
      const released = await tx.trainingSession.updateMany({
        where: { id: sessionId, registered: { gt: 0 } },
        data: { registered: { decrement: 1 } },
      })

      if (released.count === 0) {
        // Counter and registrations disagree: roll the flip back rather than half-apply it.
        throw new Error('Registered counter out of sync')
      }

      return { status: 'cancelled' as const }
    }

    // Nothing was written. Scoping by session means a foreign or missing id is 404, not 409.
    const existing = await tx.registration.findFirst({
      where: { id: registrationId, sessionId },
    })
    if (!existing) {
      throw { status: 404, error: 'Registration not found' }
    }
    throw { status: 409, error: 'Registration already cancelled' }
  })
}
