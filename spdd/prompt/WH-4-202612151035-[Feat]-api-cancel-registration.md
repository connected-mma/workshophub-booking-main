# Cancel Registration (WH-4)

## Requirements

Let an employee release a seat they hold in a training session by cancelling their registration with its registration id: atomically mark the registration `cancelled` and decrement the session's occupancy counter, and surface the outcome (success, not-found, already-cancelled) inline on the existing session card with the refreshed `registered / capacity` count.

Scope and boundaries:

- Extend the WH-2 slice (Express route → service → Prisma, plus the session card). Introduce no new routers, layers, pages, dependencies or schema changes.
- The registration id is the only proof of identity. There is no authentication, and no organiser-initiated cancellation.
- The denormalized `registered` counter remains the single occupancy truth. A cancelled registration row is kept (status `cancelled`), never deleted.
- The Cancel Registration control lives inline on the session card. The browser remembers the id returned at registration in `localStorage`, because no API lets a client look up its own registrations.
- Waitlist promotion (WH-5) is out of scope and gets no hook. The cancel service keeps one clean transaction boundary so WH-5 can add promotion inside it later.
- Out of scope: email notification (WH-8), cancellation by organiser, authentication, duplicate-registration prevention, the waitlist (WH-3), a `confirmed` status rename, a UI test runner in `app/`, and any change to the intentionally vulnerable `GET /search` route.

Value: employees can give a seat back, the freed seat becomes available to the next person, and the capacity counter stays exactly consistent with the registration records, proven by tests rather than only displayed.

## Entities

```mermaid
classDiagram
    direction TB

    class TrainingSession {
        +Int id
        +String title
        +Int capacity
        +Int registered
    }

    class Registration {
        +Int id
        +Int sessionId
        +String name
        +String email
        +String status
        +DateTime createdAt
    }

    class CancelRegistrationRequest {
        +Int sessionId
        +Int registrationId
    }

    class CancelRegistrationResponse {
        +String status
    }

    class ServiceError {
        +Int status
        +String error
    }

    class StoredRegistrationId {
        +String key
        +Int registrationId
    }

    TrainingSession "1" -- "0..*" Registration : has
    CancelRegistrationRequest --> Registration : targets
    Registration --> CancelRegistrationResponse : cancelled as
    CancelRegistrationRequest ..> ServiceError : rejected with 404 or 409
    Registration ..> StoredRegistrationId : id remembered by browser
```

Conservative design notes:

- `TrainingSession` and `Registration` already exist in `api/prisma/schema.prisma` and must **not** be changed. `Registration.status` is a free-text column: it holds `registered` today and gains the value `cancelled`. Only the fields this story touches are shown for `TrainingSession`.
- `CancelRegistrationRequest`, `CancelRegistrationResponse` and `ServiceError` are transport shapes only: two numeric URL parameters, the `{ status: "cancelled" }` body, and the plain `{ status, error }` object the service throws. No DTO classes, mappers or error class hierarchy are introduced.
- `StoredRegistrationId` is a browser-side convention, not a persisted entity: one `localStorage` entry per session holding the id of the most recent registration made from this browser for that session.
- The frontend `Registration` type in `app/src/types/index.ts` already matches the 201 body and is reused to read the id. No type changes.

## Approach

1. **API contract:**
   - `DELETE /api/training-sessions/:id/registrations/:registrationId` returns `200` with `{ status: "cancelled" }`, `404` with `{ error: "Registration not found" }`, `409` with `{ error: "Registration already cancelled" }`, and `500` with `{ error: "Failed to cancel registration" }` on unexpected failure.
   - Decision: a non-numeric `:id` or `:registrationId` returns **404**, consistent with `POST /:id/registrations` (a deliberate difference from `GET /:id`, which returns 400). A registration id that exists under a different session is also 404, because the id only identifies a registration within the session in the URL.
   - Decision: the 200 body carries only `status`. WH-5 will later add `promotedRegistrationId`.

2. **Atomic, race-safe cancellation:**
   - `cancelRegistration` runs one Prisma `$transaction`. Step one is a conditional `registration.updateMany` matching `{ id: registrationId, sessionId, status: "registered" }` and setting `status: "cancelled"`. Its affected-row count is the authority for the outcome.
   - Count 1: decrement the session counter with a guarded `trainingSession.updateMany` (`where: { id: sessionId, registered: { gt: 0 } }`, `data: { registered: { decrement: 1 } }`). If that decrement affects no row, the counter and registrations disagree, so the transaction is aborted with an unexpected error (surfaced as 500) rather than leaving a half-applied change.
   - Count 0: no write happened, so look up the registration by `{ id, sessionId }`. Missing means 404, present (necessarily non-`registered`) means 409.
   - Two concurrent cancels therefore cannot both decrement: only one conditional update can match.
   - No separate session-existence pre-check is needed, because a missing session simply yields no matching registration, which is the same 404.

3. **Seam for WH-5:** keep the status flip and decrement together inside the single transaction callback, returning only after both succeed. WH-5's atomic promotion can be added to the same callback later without restructuring.

4. **Frontend cancel flow (inline on the session card):**
   - After a successful registration, parse the 201 body and store its `id` under the key `workshophub:registration:<sessionId>`, replacing any earlier value (rule: a card remembers only the most recent registration from this browser).
   - The card initializes its `registrationId` state from storage. Reading and writing storage is wrapped so a storage failure (private mode, quota) never breaks registering.
   - When an id is held, show a **Cancel Registration** button, including on full sessions, since cancelling is how a full session gets space back. Click shows the native confirmation `Are you sure you want to cancel your registration for <title>?`. Declining does nothing.
   - On 200: remove the stored id, hide the button, show `Your registration has been cancelled`, and ask the page to refetch so the count (and the Register button on a previously full session) is server-authoritative.
   - On 404 or 409: the stored id is stale or already used, so remove it, hide the button and show a short explanation (`This registration no longer exists.` / `This registration was already cancelled.`) and refetch. Other failures keep the id and show the generic retry message.
   - A `cancelling` flag disables the button during the request, mirroring the existing double-submit guard on the register form.

5. **Test strategy (test-first, one acceptance criterion per file):**
   - Integration tests (`api/tests/integration/`) follow the `registerForSession.*.test.ts` pattern. Each test creates its own session and registrations, cleans them up, and never mutates the seeded sessions.
   - Unit tests mock Prisma at the service boundary and must fail if nothing is thrown.
   - UI criteria are verified manually and by lint and build, since `app/` has no test runner. This gap is accepted and stated.

6. **Delivery constraints:** no schema change and no `db push` needed. `make test`, `make lint` and `make format-check` must pass with no `any`, no disabled rules and no skipped tests.

## Structure

### Inheritance Relationships
1. No new interfaces, abstract classes or inheritance. The service layer is plain exported functions and the route layer is an Express `Router`.
2. Service rejections are plain `{ status: number, error: string }` objects, not `Error` subclasses.
3. `Registration` and `TrainingSession` are unchanged standalone Prisma models.
4. The frontend `Registration` type is reused as is.

### Dependencies
1. The `DELETE /:id/registrations/:registrationId` handler in `api/src/routes/training-sessions.ts` calls `cancelRegistration` in `api/src/services/trainingSessionService.ts`.
2. `cancelRegistration` depends only on the shared Prisma client in `api/src/lib/prisma.ts`: a `$transaction` wrapping `registration.updateMany`, `trainingSession.updateMany` and, on the failure path, `registration.findFirst`.
3. `TrainingSessionsPage` owns `fetchSessions` and passes a change callback to each `TrainingSessionCard`. The card calls the DELETE endpoint with `fetch` and reports completion through that callback.
4. Integration tests depend on `api/src/app` and the shared SQLite database. Unit tests mock `../../src/lib/prisma`.

### Layered Architecture
1. Controller Layer (`routes/training-sessions.ts`): parses both ids, translates thrown `{ status, error }` objects into HTTP responses and returns a generic 500 body for anything else. It holds no business rules and does not touch Prisma.
2. Service Layer (`trainingSessionService.ts`): the conditional status flip, the guarded decrement and the 404 / 409 decision. It throws `{ status, error }` objects.
3. Repository Layer (Prisma client): parameterized Prisma calls only, no raw SQL.
4. Data Access Layer (SQLite): `registrations` and `training_sessions`, unchanged.
5. Presentation Layer (`app/`): `TrainingSessionsPage` (data ownership and refetch) → `TrainingSessionCard` (stored id, Cancel Registration button, confirmation, messages), styled in `TrainingSessionCard.css`.
6. Error Handling: route-level try/catch with hand-written `{ error }` bodies. The global handler in `api/src/app.ts` leaks stack traces, so this endpoint must not fall through to it.

## Operations

### Create Integration Test - returns 200 and marks the registration cancelled
1. File: `api/tests/integration/cancelRegistration.returns200AndMarksCancelled.test.ts`.
2. Setup: create a session (capacity 3, `registered: 1`) and one registration with `status: "registered"`. Delete its registrations and the session in `afterEach`, and call `prisma.$disconnect()` in `afterAll`.
3. Action: `DELETE /api/training-sessions/:id/registrations/:registrationId`.
4. Assertions: status 200, body exactly `{ status: "cancelled" }`, and the stored registration row has `status` `cancelled`.

### Create Integration Test - decrements the registered count atomically
1. File: `api/tests/integration/cancelRegistration.decrementsRegisteredCount.test.ts`.
2. Cases (each with its own session and registrations):
   - Two registered registrations and `registered: 2`; cancel one → `registered` is 1 and the number of rows with status `registered` is 1.
   - Cancel the same registration again → 409 and `registered` is still 1.
   - Concurrency: fire two simultaneous DELETEs for the same registration with `Promise.all`. Exactly one response is 200 and the other is 409, and `registered` decreased by exactly 1.
   - Seat reuse: a full session (capacity 1, `registered: 1`, one registered row) becomes registrable after cancelling: the cancel returns 200, then a `POST` registration returns 201 and `registered` is 1 again.

### Create Integration Test - returns 404 when the registration does not exist
1. File: `api/tests/integration/cancelRegistration.returns404WhenRegistrationMissing.test.ts`.
2. Cases:
   - Existing session, unknown registration id (for example `2147483647`) → 404 with `{ error: "Registration not found" }`.
   - Unknown session id with any registration id → 404 with the same body.
   - A registration that belongs to a different session than the one in the URL → 404, and the registration's status and both sessions' counters are unchanged.
   - Non-numeric `:id` or `:registrationId` (`abc`) → 404.
3. Assertion on every case: no `registered` counter changed.

### Create Integration Test - returns 409 when already cancelled
1. File: `api/tests/integration/cancelRegistration.returns409WhenAlreadyCancelled.test.ts`.
2. Setup: create a session (capacity 3, `registered: 0`) and a registration already in status `cancelled`.
3. Action: DELETE that registration.
4. Assertions: status 409 with `{ error: "Registration already cancelled" }`, and `registered` is still 0, never negative.

### Update Unit Tests - `api/tests/unit/trainingSessionService.test.ts`
1. Responsibility: cover `cancelRegistration` at the service boundary with Prisma mocked, following the file's existing mocking style (mock `$transaction` so it invokes its callback with a transaction mock).
2. Cases: happy path (flip returns count 1, decrement called with `registered: { decrement: 1 }` and the `gt: 0` guard); the flip matches `{ id, sessionId, status: "registered" }`; flip count 0 with no registration found rejects with `{ status: 404, error: "Registration not found" }`; flip count 0 with an existing registration rejects with `{ status: 409, error: "Registration already cancelled" }` and the decrement is never called; flip count 1 with a decrement count 0 rejects (the transaction aborts).
3. Method: use `await expect(cancelRegistration(...)).rejects.toEqual({ status, error })` or `expect.assertions(n)`, so no rejection test can pass vacuously.
4. Constraint: no `any`. Type thrown values as `{ status: number; error: string }` with narrowing.

### Implement Service - `cancelRegistration` in `api/src/services/trainingSessionService.ts`
1. Interface Definition: `cancelRegistration(sessionId: number, registrationId: number): Promise<{ status: 'cancelled' }>`.
2. Core Method logic:
   - Input Validation: none beyond the typed numeric ids. The route has already turned non-numeric ids into 404.
   - Business Logic: inside `prisma.$transaction(async (tx) => { ... })`:
     1. `const flipped = await tx.registration.updateMany({ where: { id: registrationId, sessionId, status: 'registered' }, data: { status: 'cancelled' } })`.
     2. If `flipped.count === 1`: `const released = await tx.trainingSession.updateMany({ where: { id: sessionId, registered: { gt: 0 } }, data: { registered: { decrement: 1 } } })`. If `released.count === 0`, throw a plain `Error('Registered counter out of sync')` so the transaction rolls back. Otherwise return `{ status: 'cancelled' }`.
     3. If `flipped.count === 0`: `const existing = await tx.registration.findFirst({ where: { id: registrationId, sessionId } })`. If `existing` is null throw `{ status: 404, error: 'Registration not found' }`, else throw `{ status: 409, error: 'Registration already cancelled' }`.
   - Exception Handling: thrown `{ status, error }` objects abort the transaction with no writes. The `Error` from step 2 reaches the route as an unexpected failure.
   - Return Value: the literal `{ status: 'cancelled' }`.
3. Dependency Injection: the shared Prisma client import already present in the file.
4. Transaction Management: one `$transaction`, no nested transactions, and no reads before the conditional update.

### Update Route - `DELETE /:id/registrations/:registrationId` in `api/src/routes/training-sessions.ts`
1. Responsibility: thin HTTP mapping for cancellation.
2. Add `cancelRegistration` to the existing service import and register the handler after the existing `POST /:id/registrations` handler.
3. Logic:
   - Parse `req.params.id` and `req.params.registrationId` with `parseInt(..., 10)`. If either is `NaN`, respond `404` with `{ error: 'Registration not found' }` and return.
   - Call `cancelRegistration(id, registrationId)` in a try block and respond `200` with the result.
   - In the catch block, mirror the POST handler: if the error has a numeric `status`, respond with that status and `{ error }`; otherwise `console.error('Error cancelling registration:', error)` and respond `500` with `{ error: 'Failed to cancel registration' }`.
4. Constraint: no Prisma import or call in the route, and do not alter the other handlers, including `GET /search`.

### Update Component - `app/src/components/TrainingSessionCard.tsx` (Cancel Registration)
1. Responsibility: remember the registration id, offer cancellation, and show the outcome.
2. Attributes (state): `registrationId: number | null` initialized from storage, and `cancelling: boolean`. Reuse the existing `successMessage` and `formError`.
3. Helpers (module scope, with the key built from the session id): `readStoredRegistrationId(sessionId)`, `storeRegistrationId(sessionId, id)` and `clearStoredRegistrationId(sessionId)`. Each wraps `localStorage` in try/catch and treats a missing, non-numeric or unreadable value as "no id".
4. Methods:
   - `handleSubmit` (existing): on `res.ok`, parse the body as `Registration` inside its own try/catch. If it yields a numeric `id`, store it and set `registrationId`. A body that cannot be parsed must not turn a successful registration into an error.
   - `handleCancelRegistration`: return early if `cancelling` or `registrationId` is null. If `!window.confirm(\`Are you sure you want to cancel your registration for ${session.title}?\`)` return. Set `cancelling`, clear `formError` and `successMessage`, then `fetch(\`${API_BASE}/api/training-sessions/${session.id}/registrations/${registrationId}\`, { method: 'DELETE' })`.
     - `res.ok`: clear the stored id and state, set `successMessage` to `Your registration has been cancelled`, call the page callback to refetch.
     - 404: clear the stored id and state, set `formError` to `This registration no longer exists.`, refetch.
     - 409: clear the stored id and state, set `formError` to `This registration was already cancelled.`, refetch.
     - Anything else, or a thrown network error: keep the id and set `formError` to `Something went wrong. Please try again.`
     - Always reset `cancelling` in `finally`.
5. Render: when `registrationId !== null`, show a `<button type="button" className="session-card__cancel-registration">` labelled `Cancel Registration` (`Cancelling...` and disabled while in flight) inside `.session-card__registration`. It must render outside the `!isFull` block so a full session still shows it, and its label must differ from the register form's existing "Cancel" button.
6. Callback prop: rename `onRegistered` to `onRegistrationChange` in `Props` and its calls, and update the single usage in `TrainingSessionsPage.tsx`, because the callback now fires after both register and cancel.
7. Styling: add `.session-card__cancel-registration` to `TrainingSessionCard.css`, visually secondary to the Register button and consistent with the existing card styles.
8. Constraints: keep the existing double-submit guard, error mapping and disabled-while-submitting behaviour of the register form. No new dependencies.

### Verify Manually - UI acceptance criteria
1. Run `make dev`, open the sessions page, register for a non-full session, and confirm the confirmation message, the new `registered / capacity` count, and the appearance of **Cancel Registration**.
2. Click it and decline the prompt: nothing changes. Click it again and accept: the message `Your registration has been cancelled` appears, the count drops by 1 and the button disappears.
3. Reload after registering: the button is still present (the id was remembered). After `make reset-db`, reload and cancel with a now-stale id: the "no longer exists" message appears and the button disappears.
4. Fill a session to capacity from the page, confirm the Register control is hidden but Cancel Registration is still visible, cancel, and confirm the Register control returns.

## Norms
1. Annotation Standards: TypeScript with no decorators. Use explicit parameter and return types on exported functions. Never use `any` or `as any`; use explicit types or `unknown` with narrowing, for example when reading parsed JSON or storage values.
2. Dependency Injection: none. Services import the shared Prisma client from `api/src/lib/prisma.ts`. Route handlers must not import or call Prisma, and `api/src/routes/admin.ts` (own `PrismaClient`, unauthenticated) must not be copied.
3. Exception Handling:
   - Services throw plain `{ status, error }` objects for 404 and 409, and routes map them to `res.status(...).json({ error })`.
   - Anything unrecognized is logged with `console.error` and a short context string, and returned as a generic 500 body that exposes no internals.
   - No new error classes or error-handling middleware.
4. Data Validation: id parsing happens in the route (`parseInt` with `NaN` check). All state-dependent rules (status, ownership by session) are decided by the conditional update inside the transaction, never by a separate read followed by a write.
5. Logging: `console.error` in route catch blocks only. Never log registration names or emails.
6. Testing Standards:
   - Jest + Supertest integration tests, one acceptance criterion per file, named `cancelRegistration.<behaviour>.test.ts`. Write them before the implementation.
   - Every test creates its own session and registrations, cleans up what it created, never mutates seeded sessions (including `Full Workshop Fixture`), and disconnects Prisma in `afterAll`.
   - `make test`, `make lint` and `make format-check` must pass, with no disabled rules or skipped tests.
7. Frontend Standards: follow the card's existing patterns (local state, inline messages with `role="status"` and `role="alert"`, disabled-while-in-flight buttons). Treat `localStorage` as untrusted and optional.
8. Documentation Standards: comments explain why, not what, as in the existing code. Add no new README or doc files for this story.

## Safeguards
1. Functional Constraints: a successful cancellation changes exactly one registration from `registered` to `cancelled` and decrements `registered` by exactly 1. A rejected request (404, 409) changes no data, and the counter can never go below zero.
2. Performance Constraints: cancellation is one transaction of one conditional registration update and one guarded session update, plus a single lookup only on the failure path. Add no polling or timers to the card.
3. Security Constraints:
   - Use parameterized Prisma calls only. Never build SQL strings on this path, and do not touch or copy the `$queryRawUnsafe` pattern in `GET /search`.
   - Error responses must not expose stack traces or internals. Do not rely on the global Express error handler for this endpoint.
   - Registration ids are small sequential integers and there is no authentication, so anyone who knows an id can cancel that registration. This is an accepted, intentional limitation of the story, and the UI must not describe the flow as identity-verified.
4. Integration Constraints: preserve the response shapes of `GET /api/training-sessions`, `GET /api/training-sessions/:id` and `POST /:id/registrations`. Keep `prisma db seed` working, with registrations deleted before sessions. Make no schema change.
5. Business Rule Constraints:
   - Only a registration with status `registered` can be cancelled. Cancelled registrations are never deleted and never reactivated.
   - A registration is addressed only within its own session: an id under a different session is 404.
   - Cancelling twice returns 409 and releases the seat only once.
   - No waitlist promotion occurs and no promotion hook is added in this story.
6. Exception Handling Constraints:
   - Every rejection carries a clear message in `{ error: string }`.
   - Status mapping is fixed: 404 for a missing registration or session or non-numeric id, 409 for already cancelled, 500 for anything unexpected.
   - 404 takes precedence over 409, so a missing or foreign registration is never reported as already cancelled.
7. Technical Constraints: SQLite via the existing Prisma setup, with no new runtime dependencies in `api/` or `app/`. Do not modify `api/src/routes/admin.ts`, the global error handler in `api/src/app.ts` or the `GET /search` route. No UI test runner is added.
8. Data Constraints: registration `status` values in use are exactly `registered` and `cancelled`. The browser stores at most one id per session under `workshophub:registration:<sessionId>`, and stale or unreadable values are discarded.
9. API Constraints: the endpoint is exactly `DELETE /api/training-sessions/:id/registrations/:registrationId` with no request body. The 200 body is exactly `{ status: "cancelled" }`, and all error bodies are `{ error: string }`.
