# Employee Registration for an Available Training Session (WH-2)

## Requirements

Complete and verify WorkshopHub's first transactional flow: let an employee secure a place in an available training session by submitting their name and email, atomically recording the registration while incrementing the session's occupancy counter, and surfacing the outcome (confirmation, validation failure, not-found, or session-full conflict) inline on the existing session card.

Scope and boundaries:

- The route, service, `Registration` model, seed fixture and card form already exist on this branch. This canvas fixes the remaining gaps: the missing success confirmation message, the unpinned 400 / 404 / 409 contract, the count-increment and counter-consistency assertions, and weak service unit tests.
- Extend the existing three-layer shape (Express route → service → Prisma). Introduce no new routers, layers, or dependencies.
- The denormalized `registered` counter remains the single occupancy truth. `Registration` rows are the durable record that WH-3 (waitlist) and WH-4 (cancellation) will build on.
- The form stays inline on each session card. No detail page, modal, or router is added.
- Out of scope: duplicate-registration prevention, waitlist, cancellation, email notification, authentication/SSO, UI test runner setup in `app/`, and any change to the intentionally vulnerable `GET /search` route.

Value: employees can claim seats and receive visible confirmation, and the capacity invariant (`registered <= capacity`) is enforced server-side and proven by tests, not only displayed.

## Entities

```mermaid
classDiagram
    direction TB

    class TrainingSession {
        +Int id
        +String title
        +String description
        +DateTime date
        +Int capacity
        +Int registered
        +String location
        +String deliveryMode
        +String status
        +DateTime createdAt
        +DateTime updatedAt
    }

    class Registration {
        +Int id
        +Int sessionId
        +String name
        +String email
        +String status
        +DateTime createdAt
    }

    class CreateRegistrationRequest {
        +String name
        +String email
    }

    class RegistrationResponse {
        +Int id
        +Int sessionId
        +String name
        +String email
        +String status
        +DateTime createdAt
    }

    class ServiceError {
        +Int status
        +String error
    }

    TrainingSession "1" -- "0..*" Registration : has
    CreateRegistrationRequest --> Registration : validated into
    Registration --> RegistrationResponse : serialized as
    CreateRegistrationRequest ..> ServiceError : rejected with 400
    TrainingSession ..> ServiceError : missing 404 or full 409
```

Conservative design notes:

- `TrainingSession` and `Registration` already exist in `api/prisma/schema.prisma` and must **not** be changed. `Registration.status` defaults to `"registered"`, and the cascade delete on the session relation keeps the seed's delete-then-create order working.
- `CreateRegistrationRequest`, `RegistrationResponse` and `ServiceError` are transport shapes only (the request body, the raw registration row serialized as JSON, and the plain `{ status, error }` object the service throws). No DTO classes, mappers, or error class hierarchy are introduced.
- The 201 body stays the raw registration row. It does not embed updated session counts, so the UI obtains authoritative counts by refetching the session list.

## Approach

1. **API contract (already implemented, now pinned by tests):**
   - `POST /api/training-sessions/:id/registrations` returns `201` with the registration row, `400` for missing, empty, whitespace-only or malformed-email input, `404` for an unknown session or a non-numeric id, `409` when `registered >= capacity`, and `500` with `{ error: 'Failed to register for training session' }` on unexpected failure.
   - Decision: a non-numeric id returns **404** on this endpoint, deliberately different from `GET /:id` (400). The route carries a comment saying a test pins it, so this canvas adds that test.
   - Decision: session `status` does not gate registration, and duplicates are allowed. Both are recorded as out-of-scope behaviour, not defects.

2. **Atomic occupancy update (already implemented, now proven):**
   - `createRegistration` validates first, then confirms the session exists, then runs a single Prisma `$transaction`. A conditional `updateMany` (`registered < capacity`, increment by 1) authorizes the `registration.create` in the same transaction. A zero affected-row count aborts with 409 and no writes.
   - Verification focus: the `registered` increment, the counter equal to the number of registration rows after operations, no counter change on rejected requests, and the last-seat behaviour under concurrent submissions.

3. **Confirmation UX (gap to close):**
   - After a `201`, the card shows a success message through the existing `.session-card__success` style, then triggers `onRegistered` so the page refetches and every card shows the authoritative `registered / capacity`.
   - The message is local card state. It clears when the form is reopened or when a new submission starts, and it must survive the parent refetch, which keeps the same card instance mounted because the list is keyed by `session.id`.
   - The error mapping on the card stays as it is: 400 shows the server message, 409 "This session is full.", 404 "Training session not found.", anything else a generic retry message.

4. **Test strategy:**
   - Integration tests (`api/tests/integration/`) follow the one-assertion-focus-per-file pattern of `registerForSession.returns201WithRegistrationDetails.test.ts`. Each test creates its own session and deletes its registrations and session afterward. The 409 test uses the seeded "Full Workshop Fixture" read-only and never mutates it.
   - Unit tests (`api/tests/unit/trainingSessionService.test.ts`) keep mocking Prisma at the service boundary, but every rejection test must fail when nothing is thrown.
   - Write tests first, one per acceptance criterion, in line with the repo's test-first workflow. The UI criteria are verified manually or with the smoke test, because `app/` has no test runner.

5. **Delivery constraints:**
   - Schema changes are delivered by `prisma db push` and the seed, per repo convention. This canvas makes no schema change.
   - `make test` and `make lint` must pass, with no `any`, no disabled rules, and no skipped tests.

## Structure

### Inheritance Relationships
1. No new interfaces, abstract classes or inheritance. The service layer is plain exported functions and the route layer is an Express `Router`.
2. `Registration` is a standalone Prisma model related to, not extending, `TrainingSession`.
3. Service rejections are plain `{ status: number, error: string }` objects, not `Error` subclasses.
4. The frontend `TrainingSession` type in `app/src/types/index.ts` is unchanged. The card uses an inline `{ error?: string }` shape for error bodies.

### Dependencies
1. The `POST /:id/registrations` handler in `api/src/routes/training-sessions.ts` calls `createRegistration` in `api/src/services/trainingSessionService.ts`.
2. `createRegistration` depends only on the shared Prisma client in `api/src/lib/prisma.ts`: `trainingSession.findUnique`, then `$transaction` wrapping `trainingSession.updateMany` and `registration.create`.
3. `TrainingSessionsPage` owns `fetchSessions` and passes `onRegistered` to each `TrainingSessionCard`. The card POSTs directly with `fetch` and reports success through the callback.
4. Integration tests depend on `api/src/app` and the shared SQLite database. Unit tests mock `../../src/lib/prisma`.

### Layered Architecture
1. Controller Layer (`routes/training-sessions.ts`): parses `:id`, reads the body, translates thrown `{ status, error }` objects to HTTP responses, and returns a generic 500 body for anything else. It holds no business rules.
2. Service Layer (`trainingSessionService.ts`): validation (trimmed non-empty name and email, basic email pattern), session existence check, atomic capacity guard and insert. It throws `{ status, error }` objects.
3. Repository Layer (Prisma client): parameterized Prisma calls only. No raw SQL on the registration path.
4. Data Access Layer (SQLite): `training_sessions` (unchanged) and `registrations` with a cascading foreign key.
5. Presentation Layer (`app/`): `TrainingSessionsPage` (data ownership and refetch) → `TrainingSessionCard` (inline form, submit state, confirmation, inline errors) with styling in `TrainingSessionCard.css`.
6. Error Handling: route-level try/catch with hand-written `{ error }` bodies. The global handler in `api/src/app.ts` leaks stack traces, so this endpoint must not fall through to it.

## Operations

### Keep Unchanged - Registration backend (`schema.prisma`, `trainingSessionService.ts`, `training-sessions.ts`, `seed.ts`)
1. Responsibility: the registration persistence, service and route already satisfy the API acceptance criteria. Modify them only if a new test exposes a real defect, and in that case change the smallest possible surface.
2. Behaviours that tests must now pin:
   - Validation precedes any DB access (400 for missing, empty, whitespace-only or malformed email).
   - Existence is checked before the capacity guard (404, never a misleading 409).
   - The conditional update's affected-row count decides 409 and leaves no partial write.
   - Stored `name` and `email` are the trimmed values.
3. Do not touch `GET /search`, `admin.ts`, or the global error handler.

### Create Integration Test - returns 400 when required fields are missing
1. File: `api/tests/integration/registerForSession.returns400WhenFieldsMissing.test.ts`.
2. Setup: create a session with capacity 10 and `registered: 0`. Delete its registrations and the session in `afterEach`, and call `prisma.$disconnect()` in `afterAll`.
3. Cases (each posts to `/api/training-sessions/:id/registrations`):
   - body `{}` → 400 with `{ error: 'Name and email are required' }`.
   - `{ name: 'Ada' }` and `{ email: 'ada@example.com' }` → 400.
   - whitespace-only `name` (`'   '`) → 400.
   - `{ name: 'Ada', email: 'not-an-email' }` → 400 with `{ error: 'Invalid email format' }`.
4. Assertions after every case: no `Registration` row exists for the session and `registered` is still 0.

### Create Integration Test - returns 404 for an unknown session
1. File: `api/tests/integration/registerForSession.returns404ForUnknownSession.test.ts`.
2. Cases:
   - valid body to a session id that does not exist (for example `2147483647`) → 404 with `{ error: 'Training session not found' }`.
   - non-numeric id (`/api/training-sessions/abc/registrations`) → 404. This pins the deliberate difference from `GET /:id`.
3. No data is created, so no cleanup is needed.

### Create Integration Test - returns 409 when the session is full
1. File: `api/tests/integration/registerForSession.returns409WhenSessionFull.test.ts`.
2. Setup: look up the seeded session titled `Full Workshop Fixture` (`registered === capacity`). Fail with a clear message if it is absent (the seed has not been run). Never mutate or delete it.
3. Action: POST a valid `{ name, email }` to that session.
4. Assertions: status 409 with `{ error: 'Training session is full' }`; the session's `registered` and its registration row count are identical before and after.

### Create Integration Test - registered count increments and matches registration rows
1. File: `api/tests/integration/registerForSession.incrementsRegisteredCount.test.ts`.
2. Setup: create a session with capacity 3 and `registered: 0`, with the same cleanup as the other tests.
3. Cases:
   - Two successful registrations in sequence → `registered` is 2 and `registration.count({ where: { sessionId } })` is 2.
   - A third submission with a malformed email → 400, and the counter and row count both remain 2.
   - Last-seat behaviour: with capacity 1, fire two registrations concurrently with `Promise.all`. Exactly one response is 201 and the other is 409; `registered` is 1 and exactly one registration row exists.

### Update Unit Tests - `api/tests/unit/trainingSessionService.test.ts`
1. Responsibility: make the `createRegistration` rejection tests unable to pass vacuously.
2. Method: replace the `try { await ... } catch { expect }` pattern with `await expect(createRegistration(...)).rejects.toEqual({ status, error })`, or add `expect.assertions(n)`.
3. Cases to cover: empty name (400), empty email (400), whitespace-only name (400), invalid email format (400), unknown session (404, with `$transaction` not called), full session when `updateMany` returns `{ count: 0 }` (409), and trimmed values passed to `registration.create`.
4. Constraint: no `any`. Type the thrown value as `{ status: number; error: string }` with narrowing.

### Update Component - `app/src/components/TrainingSessionCard.tsx` (success confirmation)
1. Responsibility: show the confirmation message the acceptance criteria require.
2. Attributes: add local state `successMessage: string | null`, initially `null`.
3. Methods:
   - `handleSubmit`: at the start of a submission, clear `successMessage` along with `formError`. On `res.ok`, after closing the form and clearing the fields, call `setSuccessMessage('You are registered for this session.')` and then `onRegistered()`.
   - The "Register" button's click handler also clears `successMessage` when it reopens the form.
   - Render: inside `.session-card__registration`, render `<p className="session-card__success" role="status">{successMessage}</p>` when it is non-null, before the form or button.
4. Constraints: keep the existing double-submit guard, error mapping and disabled-while-submitting behaviour. When the session fills (`isFull`), the register control stays hidden but a previously set success message still shows. Do not change `TrainingSessionsPage.tsx` unless the card is remounted by the refetch, in which case fix the cause (keys) instead of lifting state.

### Verify Manually - UI acceptance criteria
1. Run `make dev`, open the sessions page, and confirm on a non-full session: the Register button is visible, the form collects name and email, a successful submission shows the confirmation and the new `registered / capacity` count, and a second submission still works.
2. Confirm on the full fixture session: the Register control is not shown and the "Full" badge is displayed.
3. Confirm the error messages for an invalid email (400 text from the server) and for a session that fills between page load and submit (409 text).

## Norms
1. Annotation Standards: this is TypeScript with no decorators. Use explicit parameter and return types on exported functions. Never use `any` or `as any`; use explicit types or `unknown` with narrowing.
2. Dependency Injection: none. Services import the shared Prisma client from `api/src/lib/prisma.ts`. Route handlers must not import or call Prisma for registration logic.
3. Exception Handling:
   - Services throw plain `{ status, error }` objects for 400, 404 and 409, and routes map them to `res.status(...).json({ error })`.
   - Anything unrecognized is logged with `console.error` and returned as a generic 500 body that exposes no internals.
   - No new error classes or error-handling middleware are introduced.
4. Data Validation: validation runs before any DB access. Trim string inputs, treat non-string values as missing, and apply the basic email pattern `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`.
5. Logging: `console.error` with a short context string in route catch blocks only. Never log request bodies, names or emails.
6. Testing Standards:
   - Jest + Supertest for integration tests, one acceptance criterion per file, named `registerForSession.<behaviour>.test.ts`.
   - Every test cleans up the rows it creates, never mutates seeded sessions, and disconnects Prisma in `afterAll`.
   - `make test` and `make lint` must pass with no disabled rules or skipped tests, and `make format-check` must pass.
7. Documentation Standards: comments explain why, not what, as in the existing code (for example the atomic-update and double-submit notes). No new README or doc files for this story.

## Safeguards
1. Functional Constraints: a successful registration creates exactly one `Registration` row and increments `registered` by exactly 1. A rejected request (400, 404, 409) changes no data.
2. Performance Constraints: registration is a single transaction of one conditional update and one insert. Do not add extra reads inside the transaction, and do not add polling or timers to the card.
3. Security Constraints:
   - Use parameterized Prisma calls only. Never build SQL strings on the registration path, and do not touch or copy the `$queryRawUnsafe` pattern in `GET /search`.
   - Error responses must not expose stack traces or internals. Do not rely on the global Express error handler for this endpoint.
   - There is no authentication, so name and email are self-asserted. Do not describe the flow as identity-verified in the UI or messages.
4. Integration Constraints: preserve the existing response shapes of `GET /api/training-sessions` and `GET /api/training-sessions/:id`. Keep `prisma db seed` working, with registrations deleted before sessions.
5. Business Rule Constraints:
   - `registered` must never exceed `capacity`. Fullness is judged by `registered >= capacity`, using the stored counter.
   - Duplicate emails are allowed and each consumes a seat. Session `status` does not gate registration.
   - A non-numeric `:id` on this endpoint returns 404.
6. Exception Handling Constraints:
   - Every rejection carries a clear message in `{ error: string }`.
   - Status mapping is fixed: 400 validation, 404 unknown session, 409 full, 500 unexpected.
   - 404 must take precedence over 409, so a missing session is never reported as full.
7. Technical Constraints: SQLite via `prisma db push` (no migrations directory). No new runtime dependencies in `api/` or `app/`. No UI test runner. Do not modify `api/src/routes/admin.ts`, the global error handler in `api/src/app.ts`, or the `GET /search` route.
8. Data Constraints: names and emails are stored trimmed. Registration `status` is `"registered"` for every row created by this story.
9. API Constraints: the endpoint is exactly `POST /api/training-sessions/:id/registrations` with a JSON body `{ name, email }`. The 201 body is the registration row (`id`, `sessionId`, `name`, `email`, `status`, `createdAt`), and all error bodies are `{ error: string }`.
