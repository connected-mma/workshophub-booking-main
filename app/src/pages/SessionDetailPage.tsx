import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { RegistrationRoster, RosterEntry, TrainingSession } from '../types'
import './SessionDetailPage.css'

const API_BASE = import.meta.env.VITE_API_URL || ''

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-SG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString('en-SG', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function deliveryModeLabel(mode: string): string {
  const labels: Record<string, string> = {
    'in-person': 'In Person',
    online: 'Online',
    hybrid: 'Hybrid',
  }
  return labels[mode] ?? mode
}

interface RosterListProps {
  title: string
  entries: RosterEntry[]
}

function RosterList({ title, entries }: RosterListProps) {
  return (
    <div className="roster-group">
      <h4 className="roster-group__title">
        {title} ({entries.length})
      </h4>
      {entries.length === 0 ? (
        <p className="roster-group__empty">None</p>
      ) : (
        <ul className="roster-list">
          {entries.map((entry) => (
            <li key={entry.id} className="roster-list__item">
              <span className="roster-list__name">{entry.name}</span>
              <span className="roster-list__email">{entry.email}</span>
              <span className="roster-list__date">Registered {formatDate(entry.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SessionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [session, setSession] = useState<TrainingSession | null>(null)
  const [roster, setRoster] = useState<RegistrationRoster | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    // Guards against setting state after unmount or after the id changed.
    let ignore = false
    setLoading(true)
    setError(null)
    setNotFound(false)

    async function load() {
      try {
        const [sessionRes, rosterRes] = await Promise.all([
          fetch(`${API_BASE}/api/training-sessions/${id}`),
          fetch(`${API_BASE}/api/training-sessions/${id}/registrations`),
        ])
        if (ignore) return

        if (sessionRes.status === 404 || rosterRes.status === 404) {
          setNotFound(true)
          return
        }
        if (!sessionRes.ok || !rosterRes.ok) {
          throw new Error('Request failed')
        }

        const sessionData = (await sessionRes.json()) as TrainingSession
        const rosterData = (await rosterRes.json()) as RegistrationRoster
        if (ignore) return
        setSession(sessionData)
        setRoster(rosterData)
      } catch {
        if (!ignore) setError('Failed to load this training session.')
      } finally {
        if (!ignore) setLoading(false)
      }
    }

    load()
    return () => {
      ignore = true
    }
  }, [id])

  if (loading) {
    return <div className="page-state">Loading session...</div>
  }

  if (notFound) {
    return (
      <div className="page-state">
        <p>Training session not found.</p>
        <Link to="/">Back to all sessions</Link>
      </div>
    )
  }

  if (error || !session || !roster) {
    return (
      <div className="page-state page-state--error">
        <p>{error ?? 'Failed to load this training session.'}</p>
        <Link to="/">Back to all sessions</Link>
      </div>
    )
  }

  const hasNoRegistrations = roster.confirmed.length === 0 && roster.waitlisted.length === 0

  return (
    <section className="session-detail">
      <Link to="/" className="session-detail__back">
        &larr; All sessions
      </Link>

      <h2 className="session-detail__title">{session.title}</h2>
      <p className="session-detail__description">{session.description}</p>

      <dl className="session-detail__meta">
        <div className="meta-item">
          <dt className="meta-label">Date</dt>
          <dd className="meta-value">{formatDate(session.date)}</dd>
        </div>
        <div className="meta-item">
          <dt className="meta-label">Time</dt>
          <dd className="meta-value">{formatTime(session.date)}</dd>
        </div>
        <div className="meta-item">
          <dt className="meta-label">Location</dt>
          <dd className="meta-value">{session.location}</dd>
        </div>
        <div className="meta-item">
          <dt className="meta-label">Delivery</dt>
          <dd className="meta-value">{deliveryModeLabel(session.deliveryMode)}</dd>
        </div>
      </dl>

      <h3 className="session-detail__registrations-heading">Registrations</h3>
      {hasNoRegistrations ? (
        <p className="roster-group__empty">No registrations yet</p>
      ) : (
        <>
          <RosterList title="Confirmed" entries={roster.confirmed} />
          <RosterList title="Waitlist" entries={roster.waitlisted} />
        </>
      )}
    </section>
  )
}

export default SessionDetailPage
