export interface TrainingSession {
  id: number
  title: string
  description: string
  date: string
  capacity: number
  registered: number
  location: string
  deliveryMode: string
  status: string
  createdAt: string
  updatedAt: string
}

export interface RosterEntry {
  id: number
  name: string
  email: string
  status: 'confirmed' | 'waitlisted'
  createdAt: string
}

export interface RegistrationRoster {
  confirmed: RosterEntry[]
  waitlisted: RosterEntry[]
}

export interface Registration {
  id: number
  sessionId: number
  name: string
  email: string
  status: string
  createdAt: string
}
