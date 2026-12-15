import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Registration, TrainingSession } from '../types'
import './TrainingSessionCard.css'

const API_BASE = import.meta.env.VITE_API_URL || ''

interface Props {
  session: TrainingSession
  onRegistrationChange: () => void
}

// The API has no "my registrations" lookup, so the browser remembers the id it was given.
// Storage is optional: any failure (private mode, quota) just means "no id remembered".
function storageKey(sessionId: number): string {
  return `workshophub:registration:${sessionId}`
}

function readStoredRegistrationId(sessionId: number): number | null {
  try {
    const raw = window.localStorage.getItem(storageKey(sessionId))
    const id = raw === null ? NaN : Number(raw)
    return Number.isInteger(id) ? id : null
  } catch {
    return null
  }
}

function storeRegistrationId(sessionId: number, id: number): void {
  try {
    window.localStorage.setItem(storageKey(sessionId), String(id))
  } catch {
    // Storage unavailable: the registration still succeeded.
  }
}

function clearStoredRegistrationId(sessionId: number): void {
  try {
    window.localStorage.removeItem(storageKey(sessionId))
  } catch {
    // Nothing to clear.
  }
}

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

function TrainingSessionCard({ session, onRegistrationChange }: Props) {
  const spotsLeft = session.capacity - session.registered
  const isFull = spotsLeft <= 0

  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [registrationId, setRegistrationId] = useState<number | null>(() =>
    readStoredRegistrationId(session.id)
  )
  const [cancelling, setCancelling] = useState(false)

  function resetForm() {
    setName('')
    setEmail('')
    setFormError(null)
  }

  function handleCancel() {
    setShowForm(false)
    resetForm()
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // Double-submit guard: the disabled button is only a convenience, the API enforces the rules.
    if (submitting) return
    setSubmitting(true)
    setFormError(null)
    setSuccessMessage(null)

    try {
      const res = await fetch(`${API_BASE}/api/training-sessions/${session.id}/registrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email }),
      })

      if (res.ok) {
        setShowForm(false)
        setName('')
        setEmail('')
        setSuccessMessage('You are registered for this session.')
        // A body we cannot read must not turn a successful registration into an error.
        try {
          const created = (await res.json()) as Partial<Registration>
          if (typeof created.id === 'number') {
            storeRegistrationId(session.id, created.id)
            setRegistrationId(created.id)
          }
        } catch {
          // No id to remember; the employee just won't see Cancel Registration.
        }
        // The page refetches so every card shows the server-authoritative count.
        onRegistrationChange()
        return
      }

      let message = 'Something went wrong. Please try again.'
      try {
        const body = (await res.json()) as { error?: string }
        if (res.status === 400 && body?.error) {
          message = body.error
        } else if (res.status === 409) {
          message = 'This session is full.'
        } else if (res.status === 404) {
          message = 'Training session not found.'
        }
      } catch {
        // Non-JSON body: keep the generic message.
      }
      setFormError(message)
    } catch {
      setFormError('Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancelRegistration() {
    if (cancelling || registrationId === null) return
    if (
      !window.confirm(`Are you sure you want to cancel your registration for ${session.title}?`)
    ) {
      return
    }
    setCancelling(true)
    setFormError(null)
    setSuccessMessage(null)

    try {
      const res = await fetch(
        `${API_BASE}/api/training-sessions/${session.id}/registrations/${registrationId}`,
        { method: 'DELETE' }
      )

      if (res.ok) {
        clearStoredRegistrationId(session.id)
        setRegistrationId(null)
        setSuccessMessage('Your registration has been cancelled')
        onRegistrationChange()
        return
      }

      // 404 / 409 mean the remembered id is stale or already used, so stop offering it.
      if (res.status === 404 || res.status === 409) {
        clearStoredRegistrationId(session.id)
        setRegistrationId(null)
        setFormError(
          res.status === 404
            ? 'This registration no longer exists.'
            : 'This registration was already cancelled.'
        )
        onRegistrationChange()
        return
      }

      setFormError('Something went wrong. Please try again.')
    } catch {
      setFormError('Something went wrong. Please try again.')
    } finally {
      setCancelling(false)
    }
  }

  return (
    <article className={`session-card ${isFull ? 'session-card--full' : ''}`}>
      <div className="session-card__header">
        <span className={`session-badge session-badge--${session.deliveryMode}`}>
          {deliveryModeLabel(session.deliveryMode)}
        </span>
        {isFull && <span className="session-badge session-badge--full">Full</span>}
      </div>

      <h3 className="session-card__title">
        <Link to={`/sessions/${session.id}`} className="session-card__title-link">
          {session.title}
        </Link>
      </h3>
      <p className="session-card__description">{session.description}</p>

      <div className="session-card__meta">
        <div className="meta-item">
          <span className="meta-label">Date</span>
          <span className="meta-value">{formatDate(session.date)}</span>
        </div>
        <div className="meta-item">
          <span className="meta-label">Time</span>
          <span className="meta-value">{formatTime(session.date)}</span>
        </div>
        <div className="meta-item">
          <span className="meta-label">Location</span>
          <span className="meta-value">{session.location}</span>
        </div>
        <div className="meta-item">
          <span className="meta-label">Capacity</span>
          <span className="meta-value">
            {session.registered} / {session.capacity} registered
            {!isFull && (
              <span className="spots-left">
                {' '}
                ({spotsLeft} spot{spotsLeft !== 1 ? 's' : ''} left)
              </span>
            )}
          </span>
        </div>
      </div>

      <div className="session-card__registration">
        {successMessage && (
          <p className="session-card__success" role="status">
            {successMessage}
          </p>
        )}
        {formError && (
          <p className="session-card__error" role="alert">
            {formError}
          </p>
        )}
        {registrationId !== null && (
          <button
            type="button"
            className="session-card__cancel-registration"
            onClick={handleCancelRegistration}
            disabled={cancelling}
          >
            {cancelling ? 'Cancelling...' : 'Cancel Registration'}
          </button>
        )}
        {!isFull &&
          (showForm ? (
            <form className="session-card__form" onSubmit={handleSubmit}>
              <label className="session-card__field">
                <span className="session-card__field-label">Name</span>
                <input
                  className="session-card__input"
                  name="name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
              <label className="session-card__field">
                <span className="session-card__field-label">Email</span>
                <input
                  className="session-card__input"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </label>
              <div className="session-card__form-actions">
                <button type="submit" className="session-card__register" disabled={submitting}>
                  {submitting ? 'Registering...' : 'Register'}
                </button>
                <button type="button" className="session-card__cancel" onClick={handleCancel}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="session-card__register"
              onClick={() => {
                setSuccessMessage(null)
                setShowForm(true)
              }}
            >
              Register
            </button>
          ))}
      </div>
    </article>
  )
}

export default TrainingSessionCard
