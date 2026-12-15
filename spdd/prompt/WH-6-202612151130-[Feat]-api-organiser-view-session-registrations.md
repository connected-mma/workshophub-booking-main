# Organiser Can View Registrations for a Session (WH-6)

## Requirements

Give training organisers visibility into who is attending and who is waitlisted for a session, by adding a read-only registration roster to the API and a session detail page that shows the session together with its Confirmed and Waitlist registrations.

Scope and boundaries:

- Extend the existing three-layer shape (Express route → service → Prisma) with one read-only endpoint, `GET /api/training-sessions/:id/registrations`. No schema change.
- Add a session detail page at `/sessions/:id`, reached from the session card, that shows full session info and a "Registrations" section with **Confirmed (N)** and **Waitlist (N)** subsections.
- Cancelled registrations are never returned or shown.
- The page and endpoint are unauthenticated, consistent with the no-auth training model. Roles, export, editing or cancelling from this view, and pagination are out of scope.
- The existing `Register` form on the card keeps working unchanged.

Value: organisers can prepare for delivery and contact participants without database access, and the roster contract (`confirmed` / `waitlisted` arrays) is ready for WH-3 (waitlist), WH-4 (cancellation) and WH-5 (promotion) to populate.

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

    class RegistrationRosterEntry {
        +Int id
        +String name
        +String email
        +String status
        +DateTime createdAt
    }

    class RegistrationRosterResponse {
        +RegistrationRosterEntry[] confirmed
        +RegistrationRosterEntry[] waitlisted
    }

    class ServiceError {
        +Int status
        +String error
    }

    class SessionDetailPage {
        +TrainingSession session
        +RegistrationRosterResponse roster
        +Boolean loading
        +String error
    }

    TrainingSession "1" -- "0..*" Registration : has
    Registration --> RegistrationRosterEntry : maps to
    RegistrationRosterEntry "0..*" --o "1" RegistrationRosterResponse : grouped in
    ServiceError ..> TrainingSession : 404 when missing
    SessionDetailPage --> RegistrationRosterResponse : renders
    SessionDetailPage --> TrainingSession : renders
```

Notes:

- `TrainingSession` and `Registration` are unchanged. `RegistrationRosterEntry` has the same fields as `Registration` minus `sessionId`; in the API it is a plain object, not a new Prisma model.
- Stored `Registration.status` is currently `registered` (the only value written by WH-2 and the seed). WH-3 will introduce `confirmed`, `waitlisted` and `cancelled`. The roster treats stored `registered` and `confirmed` as confirmed, `waitlisted` as waitlisted, and everything else (including `cancelled`) as excluded.
- The frontend adds a `RegistrationRoster` type to `app/src/types/index.ts` mirroring the response.

## Approach

1. **API contract:**
   - `GET /api/training-sessions/:id/registrations` returns `200` with `{ confirmed: RosterEntry[], waitlisted: RosterEntry[] }`. Each entry is `{ id, name, email, status, createdAt }`.
   - Decision: the `status` field in each entry is normalised, so confirmed entries always report `confirmed` and waitlisted entries report `waitlisted`, regardless of whether the stored value is the legacy `registered` or the future `confirmed`. This keeps the contract stable when WH-3 renames the stored value.
   - Decision: a non-numeric `:id` returns `404` (matching `POST /:id/registrations`), and an unknown session returns `404` with `{ error: 'Training session not found' }`. The roster does not depend on the session's own `status`.
   - Counts are not returned; the UI derives `(N)` from array length so a heading can never disagree with its list.

2. **Data access:**
   - The service checks the session exists, then reads the session's registrations with `status` in the confirmed or waitlisted sets, ordered by `createdAt` ascending then `id` ascending (oldest first, which is the order WH-5 promotes in). Splitting into the two arrays happens in the service.
   - Prisma client API only, with a typed integer id. No raw SQL, and the unsafe pattern in `GET /search` is not copied. Read-only, so no transaction or concurrency control is needed.

3. **Frontend navigation:**
   - Add `react-router-dom` (v6) as the one new frontend dependency. `App.tsx` defines two routes: `/` (the existing listing page) and `/sessions/:id` (the new detail page).
   - Each card gets a title link to `/sessions/:id`, so the existing Register form buttons keep their own click behaviour and the whole card is not turned into a click target.
   - Production already serves `index.html` for unknown paths (the catch-all in `api/src/app.ts`), and the Vite dev server falls back to `index.html`, so deep links work with no server change.

4. **Detail page behaviour:**
   - `SessionDetailPage` reads `:id`, fetches `/api/training-sessions/:id` and `/api/training-sessions/:id/registrations` on mount (no caching, so a fresh registration shows up), and follows the page-state pattern of `TrainingSessionsPage` (loading, error, not-found).
   - Header shows title, date, time, location, delivery mode and description. Below it, a "Registrations" section shows **Confirmed (N)** and **Waitlist (N)**. Each entry shows name, email and registration date. A subsection with no entries shows a short empty line. When both are empty, the section shows "No registrations yet" instead.

5. **Test strategy:**
   - Integration tests in `api/tests/integration/` follow the one-assertion-focus-per-file pattern of the `registerForSession.*` tests. Each test creates its own session and rows through Prisma (including `waitlisted` and `cancelled` rows, since WH-3/WH-4 do not exist yet) and deletes them afterward. The seeded sessions are read-only.
   - Unit tests mock Prisma at the service boundary and must fail if nothing is thrown.
   - Write tests first, one per acceptance criterion. UI criteria are verified manually, because `app/` has no test runner.

6. **Delivery constraints:**
   - `make test` and `make lint` must pass, with no `any`, no disabled rules, and no skipped tests. `make format-check` and `make build` must pass for both packages.
   - Adding a dependency changes `pnpm-lock.yaml`; commit it with the change.

## Structure

### Inheritance Relationships
1. No new interfaces, abstract classes or inheritance. The service layer is plain exported functions and the route layer is an Express `Router`.
2. `RegistrationRosterEntry` and `RegistrationRosterResponse` are TypeScript types (an exported `interface` in the service file for the API, and a matching one in `app/src/types/index.ts`), not Prisma models.
3. Service rejections stay plain `{ status: number, error: string }` objects, not `Error` subclasses.

### Dependencies
1. The `GET /:id/registrations` handler in `api/src/routes/training-sessions.ts` calls `getSessionRegistrations` in `api/src/services/trainingSessionService.ts`.
2. `getSessionRegistrations` depends only on the shared Prisma client in `api/src/lib/prisma.ts`: `trainingSession.findUnique` then `registration.findMany`.
3. `App.tsx` depends on `react-router-dom` (`BrowserRouter`, `Routes`, `Route`). `TrainingSessionCard` depends on `Link`. `SessionDetailPage` depends on `useParams` and the `/api/training-sessions` endpoints.
4. Integration tests depend on `api/src/app`, the shared SQLite database, and the fixture helper `api/tests/helpers/rosterFixtures.ts`. Unit tests mock `../../src/lib/prisma`.

### Layered Architecture
1. Controller Layer (`routes/training-sessions.ts`): parses `:id` (non-numeric means 404), translates thrown `{ status, error }` objects to HTTP responses, and returns a generic 500 body for anything else. It holds no business rules and no Prisma calls.
2. Service Layer (`trainingSessionService.ts`): session existence check, status filtering and ordering, grouping into `confirmed` / `waitlisted`, status normalisation.
3. Repository Layer (Prisma client): parameterized Prisma calls only.
4. Data Access Layer (SQLite): `training_sessions` and `registrations`, both unchanged.
5. Presentation Layer (`app/`): `App` (routing) → `TrainingSessionsPage` → `TrainingSessionCard` (title link), and `SessionDetailPage` (session info and roster) with styling in `SessionDetailPage.css`.
6. Error Handling: route-level try/catch with hand-written `{ error }` bodies. The global handler in `api/src/app.ts` leaks stack traces, so this endpoint must not fall through to it.

## Operations

### Add Service Function - `getSessionRegistrations` in `api/src/services/trainingSessionService.ts`
1. Responsibility: return a session's active registrations grouped as confirmed and waitlisted.
2. Types (exported from the same file):
   - `RosterEntry`: `{ id: number; name: string; email: string; status: 'confirmed' | 'waitlisted'; createdAt: Date }`
   - `RegistrationRoster`: `{ confirmed: RosterEntry[]; waitlisted: RosterEntry[] }`
3. Method: `getSessionRegistrations(sessionId: number): Promise<RegistrationRoster>`
   - Logic:
     - `prisma.trainingSession.findUnique({ where: { id: sessionId } })`; if null, `throw { status: 404, error: 'Training session not found' }`.
     - `prisma.registration.findMany({ where: { sessionId, status: { in: ['registered', 'confirmed', 'waitlisted'] } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })`, with `select` limited to `id, name, email, status, createdAt`.
     - Map each row to a `RosterEntry`: stored `waitlisted` becomes `waitlisted`; stored `registered` or `confirmed` becomes `confirmed`.
     - Split into the two arrays preserving order, and return `{ confirmed, waitlisted }`. Always return both arrays, empty if there are no rows.
4. Constraints: no `any`; no writes; no raw SQL; cancelled and unknown statuses are never returned.

### Add Route - `GET /:id/registrations` in `api/src/routes/training-sessions.ts`
1. Responsibility: map HTTP to `getSessionRegistrations`.
2. Logic:
   - `const id = parseInt(req.params.id, 10)`; if `isNaN(id)`, respond `404` with `{ error: 'Training session not found' }` (deliberately like `POST /:id/registrations`, not like `GET /:id`).
   - `try` `res.status(200).json(await getSessionRegistrations(id))`.
   - `catch`: if the error has a numeric `status`, respond with that status and `{ error }`; otherwise `console.error` and respond `500` with `{ error: 'Failed to fetch registrations' }`.
3. Constraints: register next to the other `/:id` routes (above the `export default`); import only from the service; do not touch `/search` or the existing handlers.

### Create Test Helper - `api/tests/helpers/rosterFixtures.ts`
1. Responsibility: shared fixture setup and teardown for the roster integration tests.
2. Methods:
   - `createTempSession()`: creates a throwaway `TrainingSession` through Prisma (title "WH-6 Roster Test Session", capacity 10, `registered` 0, a date in 2030) and returns it.
   - `deleteSessions(ids: number[])`: deletes those sessions with `deleteMany`. Their registrations are removed by the cascading foreign key.
3. Constraints: no `any`; never touches the seeded sessions.

### Create Integration Tests - `api/tests/integration/`
Follow the setup/teardown pattern of `registerForSession.returns201WithRegistrationDetails.test.ts`. Each file that needs data creates its own session with `createTempSession()`, adds rows with Prisma, and removes the session in `afterAll` with `deleteSessions`. The 404 file needs no fixture.
1. `getRegistrations.returns200WithConfirmedAndWaitlisted.test.ts`: session with two `registered`, one `waitlisted` row → `200`, body has `confirmed` (length 2) and `waitlisted` (length 1).
2. `getRegistrations.excludesCancelled.test.ts`: add a `cancelled` row → it appears in neither array.
3. `getRegistrations.returns404ForUnknownSession.test.ts`: `/api/training-sessions/999999/registrations` → `404`, and a non-numeric id → `404`.
4. `getRegistrations.includesRequiredFields.test.ts`: each entry has `id`, `name`, `email`, `status`, `createdAt`; confirmed entries have status `confirmed`, waitlisted entries have status `waitlisted`; entries contain exactly those five fields (no `sessionId`).
5. `getRegistrations.ordersOldestFirst.test.ts`: rows with distinct `createdAt` come back oldest first within each array.
6. `getRegistrations.returnsEmptyArraysWhenNone.test.ts`: session with no rows → `200` with `{ confirmed: [], waitlisted: [] }`.

### Update Unit Tests - `api/tests/unit/trainingSessionService.test.ts`
1. Add tests for `getSessionRegistrations` with a mocked Prisma: 404 object thrown when the session is missing (the test must fail if nothing is thrown), status normalisation of `registered` to `confirmed`, grouping, and that the `findMany` query filters out cancelled statuses.

### Add Dependency - `react-router-dom`
1. Run `pnpm add react-router-dom@^6` in `app/`, which updates `app/package.json` and `pnpm-lock.yaml`. Approved by the user and installed as `^6.30.6`.

### Update Types - `app/src/types/index.ts`
1. Add `RosterEntry` (`id`, `name`, `email`, `status: 'confirmed' | 'waitlisted'`, `createdAt: string`) and `RegistrationRoster` (`confirmed: RosterEntry[]`, `waitlisted: RosterEntry[]`).

### Update Component - `app/src/App.tsx`
1. Wrap the app in `BrowserRouter` inside `App.tsx` (`main.tsx` is unchanged). Keep the header, and make the "WorkshopHub" heading a `Link` back to `/`. Render `Routes` with `/` → `TrainingSessionsPage` and `/sessions/:id` → `SessionDetailPage`.

### Update Component - `app/src/components/TrainingSessionCard.tsx`
1. Make the title a `Link` to `/sessions/${session.id}` with the class `session-card__title-link`, styled in `TrainingSessionCard.css` with a primary-colour, underlined hover state. Do not wrap the card or change the registration form, success or error behaviour.

### Create Page - `app/src/pages/SessionDetailPage.tsx` and `SessionDetailPage.css`
1. Responsibility: show session info and the roster.
2. State: `session: TrainingSession | null`, `roster: RegistrationRoster | null`, `loading`, `error`, `notFound`.
3. Logic:
   - Read `id` from `useParams`. On mount, fetch the session and the roster in parallel with `Promise.all` and `API_BASE` (same `VITE_API_URL` constant as the other components).
   - A `404` from either request sets `notFound` and renders "Training session not found." with a "Back to all sessions" link. Other non-OK responses or network errors set `error` and render "Failed to load this training session." with the same link.
   - While loading, render "Loading session..."
   - Render a back link, then the session header (title, description, and a definition list with date, time, location and delivery mode), then `<h3>Registrations</h3>`.
   - If both arrays are empty, render "No registrations yet". Otherwise render **Confirmed (N)** and **Waitlist (N)** subsections, each a list whose entries show name, email and "Registered <date>" (`createdAt` formatted with the same `en-SG` style as the cards). An empty subsection shows "None".
4. Constraints: no `any`; effects clean up with an `ignore` flag so an unmounted page never sets state; reuse the existing `page-state` classes.

### Verify Manually - UI acceptance criteria
1. Run `make dev`. Click a card title → `/sessions/:id` shows session info and the Registrations section. Register someone from the listing, return, and confirm they appear under Confirmed (N) with the right count.
2. Insert a waitlisted and a cancelled row (via Prisma Studio or a script): the waitlisted one shows under Waitlist (N), the cancelled one is absent. A session with no rows shows "No registrations yet". Check a bad id such as `/sessions/9999`, a hard refresh on `/sessions/1`, and the browser back button.

## Norms

1. Annotation Standards: none (no decorators in this stack). Exported service functions are plain `async function`s; route handlers use `Request` / `Response` types from Express; React components are function components with typed props.
2. Dependency Injection: none. Routes import service functions directly, and services import the shared Prisma client from `api/src/lib/prisma.ts`. Routes must not import or call Prisma.
3. Exception Handling:
   - Services throw plain `{ status, error }` objects. The route maps them to HTTP, and anything else becomes a generic `500` with a fixed message.
   - Do not leak `err.message`, stack traces or SQL in response bodies; do not rely on the global handler in `app.ts`.
4. Data Validation: parse `:id` with `parseInt(..., 10)` and reject `NaN` before any DB access. Query only on typed values; never interpolate input into SQL.
5. Logging: `console.error` with a short context string for unexpected route failures, as in the existing handlers. Never log attendee emails.
6. Documentation Standards: comments explain non-obvious decisions only (the `registered` → `confirmed` alias, the 404 for a non-numeric id, the oldest-first order that WH-5 relies on). No `any` or `as any`; no disabled lint rules; no skipped tests. Follow the existing Prettier formatting (no semicolons, single quotes).
7. Test Fixtures: shared fixture helpers live in `api/tests/helpers/`. Every test removes the sessions it creates, and the seeded sessions are never mutated.

## Safeguards

1. Functional Constraints: the endpoint is read-only and never changes any registration or the session's `registered` count. Cancelled registrations never appear in the response or on the page. Both arrays are always present in a `200` response.
2. Performance Constraints: at most two database queries per request (`findUnique` and `findMany`), no N+1. No pagination is needed at training scale, and this is out of scope per the story.
3. Security Constraints: the endpoint exposes names and emails without authentication, as the story requires for the training model; this must be recorded and must not be carried into a real deployment. Prisma client API only, with no raw SQL, and the injectable `GET /search` pattern and the unauthenticated `admin.ts` pattern are not to be copied. Error bodies carry no internals.
4. Integration Constraints: existing contracts (`GET /api/training-sessions`, `GET /:id`, `POST /:id/registrations`) and their tests are unchanged. The existing Register form and its messages still work. The seeded "Full Workshop Fixture" session and its two rows are not mutated by tests.
5. Business Rule Constraints: waitlist entries are ordered oldest first (`createdAt`, then `id`), the order WH-5 promotes in. Stored `registered` and `confirmed` both count as confirmed. Unknown statuses are excluded rather than guessed.
6. Exception Handling Constraints:
   - A missing session or non-numeric id returns `404` with `{ error: 'Training session not found' }`.
   - Unexpected failures return `500` with `{ error: 'Failed to fetch registrations' }` and nothing else.
   - The detail page shows a not-found state and a generic failure state; neither shows raw server text.
7. Technical Constraints: TypeScript strict, no `any`. The only new dependency is `react-router-dom` (needs user approval to install). No schema change, and no new environment variables.
8. Data Constraints: entry fields are exactly `id`, `name`, `email`, `status`, `createdAt`, with `status` normalised to `confirmed` or `waitlisted` and `createdAt` an ISO 8601 string. Counts come from array length only.
9. API Constraints: `GET /api/training-sessions/:id/registrations` returns `200` `{ confirmed, waitlisted }`, `404` for an unknown session or non-numeric id, and `500` on unexpected failure. No query parameters, no auth headers, and no change to CORS.
