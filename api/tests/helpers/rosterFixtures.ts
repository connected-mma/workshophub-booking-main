import prisma from '../../src/lib/prisma'

// Creates a throwaway session so roster tests never touch the seeded sessions.
export async function createTempSession() {
  return prisma.trainingSession.create({
    data: {
      title: 'WH-6 Roster Test Session',
      description: 'Temporary session for roster tests',
      date: new Date('2030-01-01T09:00:00Z'),
      capacity: 10,
      registered: 0,
      location: 'Room Test',
      deliveryMode: 'online',
    },
  })
}

// Registrations are removed by the cascading foreign key.
export async function deleteSessions(ids: number[]) {
  await prisma.trainingSession.deleteMany({ where: { id: { in: ids } } })
}
