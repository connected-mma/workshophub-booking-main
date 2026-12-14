# SPDD Analysis: Employee Registration for an Available Training Session (WH-2)

> Baseline note: this analysis reflects the codebase as of branch `wh-2a-employee-can-register-for-an-available-training-session` (HEAD `db202f9`). It supersedes `GGQPA-XXX-202609291422-[Analysis]-employee-session-registration.md`, which was written before the implementation existed. Where the earlier analysis raised open questions, this one records how the code currently answers them.

## Original Business Requirement

Source: `stories/wh-2-employee-can-register-for-an-available-training-session.md`

>
> # WH-2: Employee can register for an available training session
>
> ## Story metadata
>
> | Field | Value |
> | --- | --- |
> | Clone card ID | `6abb304af02a141033195f9a` |
> | Clone card ARI | `ari:cloud:trello::card/workspace/6aa996534e71639d8e083b9a/6abb304af02a141033195f9a` |
> | Clone card URL | https://trello.com/c/J2E4yaCr/1-wh-2-employee-can-register-for-an-available-training-session |
> | Title | WH-2: Employee can register for an available training session |
> | Status / column | In Progress |
> | Original (source) card ID | WH-2 |
> | Source card URL | https://trello.com/c/FElt0vX1/2-wh-2-employee-can-register-for-an-available-training-session |
> | Source board | [DO NOT CHANGE] APAC Agentic Training |
> | Type / Priority | Story / Medium |
> | Branch | `wh-2-employee-can-register-for-an-available-training-session` |
>
> > The original card `WH-2` is read-only and must never be modified (no status change, comment, or edit).
>
> ## Summary
>
> Employees can currently browse training sessions (WH-1). The next step is allowing them to
> register. Registration is the core transactional action of WorkshopHub — it increments the
> `registered` count on a session and records the employee's details.
>
> As an employee, I want to register for an available training session so that I can secure my
> place before it fills up.
>
> An employee submits their name and email to register. The system confirms the registration and
> shows the updated capacity. If the session is full, the employee cannot register (see WH-3 for
> the waitlist).
>
> This is a **trainee exercise story**. It is not implemented in the baseline template.
>
> ## Acceptance Criteria
>
> **User interactions:**
>
> - A register button or form is visible on each session card (or session detail page)
> - The employee provides their name and email to register
> - On success, the `registered` count increments by 1
> - On success, a confirmation message is shown to the employee
> - If `registered >= capacity`, the register button is disabled or hidden
>
> **API behaviour:**
>
> - `POST /api/training-sessions/:id/registrations` accepts `{ name, email }` and returns HTTP 201
>   with registration details
> - Returns HTTP 400 if required fields are missing
> - Returns HTTP 409 if the session is full (see WH-3 for waitlist)
> - Returns HTTP 404 if the session does not exist
>
> ## Out of Scope
>
> - Duplicate registration prevention
> - Waitlist behaviour when full (WH-3)
> - Cancellation (WH-4)
> - Email notification (WH-8)
> - Authentication or SSO
>
> ## Suggested Tests
>
> - `POST /api/training-sessions/1/registrations { name, email }` → 201
> - `POST /api/training-sessions/1/registrations {}` → 400, missing fields
> - `POST /api/training-sessions/999/registrations` → 404
> - `POST` when session is full → 409
> - `registered` count increments after successful registration
>
> ## Clarifications / Notes
>
> Resolved with the requester before any file or branch was created:
>
> 1. **UI location** — the registration form lives **inline on each session card**
>    (`app/src/components/TrainingSessionCard.tsx`): a "Register" button that reveals name/email
>    fields, plus a confirmation message and the refreshed `registered / capacity` count. No new
>    detail page or modal; the app has no session detail route today.
> 2. **Persistence** — add a **new Prisma `Registration` model** to `api/prisma/schema.prisma`
>    (fields roughly: `id`, `sessionId` → `TrainingSession`, `name`, `email`, `status`,
>    `createdAt`), applied with `prisma db push`, keeping the seed working. Real persistence so
>    WH-3 (waitlist) and WH-4 (cancellation) can build on it later.
> 3. **Tests** — cover the ACs with **integration tests in `api/tests/integration/`** (extending
>    the existing `training-sessions.test.ts` style) for 201 / 400 / 404 / 409 and the `registered`
>    count increment; no UI test runner work in `app/` for this story.
> 4. **Slug** — story file and branch use the card key form `wh-2-employee-can-register-...`
>    (confirmed with the requester), not the raw clone hex ID.
>
> ## Repo touch points (for implementation)
>
> - `api/src/routes/training-sessions.ts` — existing session routes; add the
>   `POST /:id/registrations` endpoint here.
> - `api/src/services/trainingSessionService.ts` — service layer used by the routes.
> - `api/prisma/schema.prisma` — currently only has `TrainingSession`; needs `Registration`.
> - `app/src/components/TrainingSessionCard.tsx` — session card UI; register form goes here.
> - `app/src/pages/TrainingSessionsPage.tsx` — page that fetches/renders sessions.
> - `api/tests/integration/training-sessions.test.ts`, `api/tests/unit/trainingSessionService.test.ts`
>   — existing test patterns to follow.

## Domain Concept Identification

### Existing Concepts (from codebase)

- **TrainingSession**: the bookable workshop and the aggregate root of this requirement. It carries a `capacity` ceiling and a denormalized `registered` counter, plus an unenforced `status` flag. It now owns a one-to-many relation to `Registration`. Served by the sessions API and rendered as cards.
- **Registration** (introduced on this branch): a persisted record that one attendee holds a place in one session, with name, email, a lifecycle `status` (default `registered`) and creation time. The schema comment reserves the lifecycle for WH-3/WH-4. Deleting a session cascades to its registrations.
- **Capacity counters (`capacity` / `registered`)**: the sole occupancy truth consumed by both API and UI. The card derives "spots left" and the full state from this pair.
- **Capacity guard**: implemented as a conditional counter update in the service layer, where "affected a row" means "had room". It is now the single enforcement point for the full rule.
- **Registration submission interaction (UI)**: the card holds local form state (show form, name, email, submitting, error) and notifies its parent through an `onRegistered` callback so the page can refresh session data.
- **Service-thrown outcome convention**: services throw plain `{ status, error }` objects and routes map them to HTTP responses. Registration follows it for 400, 404 and 409.
- **Test conventions**: Jest + supertest integration tests on the shared SQLite file, and unit tests that mock Prisma at the service boundary. One integration test exists so far (201 path) and creates and deletes its own session.
- **Employee / attendee (still implicit)**: there is no user or identity entity. The attendee is a free-form name + email pair, so registration links to nothing else.

### New Concepts Required

None at the domain level. The concepts the earlier analysis flagged as new are already present. What remains is **coverage and verification** of the existing concepts:

- **Registration outcome contract**: the full set of observable results (201 / 400 / 404 / 409 / 500) needs to be pinned by tests. Only the 201 outcome is pinned today.
- **Write-test isolation strategy**: the repo now has a purpose-made full session in the seed and a create-and-delete pattern in the 201 test. This needs to be applied consistently by the remaining tests.

### Key Business Rules

- **Capacity invariant**: `registered` must never exceed `capacity`. A registration against a full session is rejected with 409. Governs `TrainingSession` ↔ `Registration`.
- **Atomic occupancy update**: the counter increment and the registration insert succeed or fail together. This is currently one database transaction in which the conditional increment authorizes the insert. Governs `Registration` → `TrainingSession`.
- **Required and well-formed attendee details**: name and email must be non-empty after trimming, and email must have a basic `x@y.z` shape. Violations return 400 before any DB access. This goes further than the story ("missing fields") and closes the earlier empty-string and email-format ambiguity.
- **Session existence**: an unknown id yields 404, checked before the capacity decision so a missing session is never reported as full.
- **Non-numeric id yields 404 on POST**: this is deliberately different from `GET /:id`, which returns 400, and the route comment says a test pins it. The story does not specify this behaviour.
- **Stored values are trimmed**: name and email are persisted in trimmed form, which may differ from the submitted input.
- **Implicit: no identity verification**: anyone can register any name or email, because authentication is out of scope.
- **Implicit: duplicates allowed**: the same email can register repeatedly and each registration consumes a seat. The capacity invariant counts registrations, not distinct people.
- **Implicit: the counter is the capacity truth**: fullness is judged from `registered`, not from counting registration rows. Seed or manual edits to the counter are authoritative.
- **Implicit: session `status` does not gate registration**: `status` is display-only and no code reads it.

## Strategic Approach

### Solution Direction

The three-layer shape is already in place, so the strategy now is to **close the verification gap**, not to design. The route maps HTTP to the service, the service owns validation, existence and capacity, and Prisma persists `Registration` next to `TrainingSession`. The UI is an inline card form, and the page refreshes after success. Remaining work is to pin the untested ACs (400, 404, 409, count increment) in integration tests and in service unit tests, and to confirm the UI behaviours (disabled or hidden button when full, confirmation message, error mapping) match the ACs. The test-first workflow (`test-writer` agent, one failing test per criterion) fits this remaining work.

### Key Design Decisions

- **Keep the denormalized counter, updated transactionally** → keep as implemented. It preserves every existing consumer and matches the AC that the `registered` count increments. Trade-off: the counter can drift from the row count if anything bypasses the service, so tests should assert counter == rows after operations.
- **Capacity decision as a conditional update inside a transaction** → keep as implemented. It removes the check-then-write race on the last seat without a separate lock. Trade-off: the service reads `capacity` in a pre-check and uses it in the guard, so a capacity edit between those two steps is a tiny window. That is acceptable at this scale.
- **Capacity and validation rules in the service layer** → keep as implemented. It satisfies the team rule that routes never call Prisma for domain logic and keeps the rules unit-testable. One wrinkle is that the route file still imports Prisma directly for the intentionally vulnerable `/search` route. That is pre-existing, so don't touch or copy it.
- **Test data strategy: dedicated full-session fixture plus create-and-delete sessions** → follow the existing pattern. The seed now creates a "Full Workshop Fixture" with `registered === capacity` for 409 tests, and write tests create and clean up their own sessions. This avoids mutating the seeded sessions in the shared dev DB.
- **UI freshness: refetch via the parent callback after success** → keep. A refetch is slower than a local mutation but never shows a stale count.
- **Non-numeric id on POST** → currently 404, deliberately different from the GET route. Recommend confirming this with the story owner, since consistency with GET (400) was the earlier recommendation. Either choice is fine as long as it is explicit and pinned by a test.

### Alternatives Considered

- **Deriving `registered` from `COUNT(registrations)`**: rejected. It would change the list endpoint, the admin route, the seed and the card UI, and the AC frames success as the counter incrementing.
- **Check-then-update in application code**: rejected. It races on the last seat, and the conditional update removes the race.
- **Client-side guard only for the full state**: rejected as the sole guard. The server 409 is the real enforcement, and the disabled button is a convenience.
- **A new detail page or modal**: rejected by clarification 1 and by the absence of routing in the app.

## Risk & Gap Analysis

### Requirement Ambiguities

- **Non-numeric id on POST (404 vs 400)**: the story only defines 404 for a missing session. The implementation returns 404 for a non-numeric id, the opposite of `GET /:id`. Needs a product decision and a pinning test.
- **Validation stricter than the story**: the code rejects whitespace-only fields and malformed emails with 400, and the story says only "missing fields". Confirm this is intended, and keep any "missing fields" test from conflating the two messages.
- **"Registration details" payload**: the 201 body is the raw `Registration` row (`id`, `sessionId`, `name`, `email`, `status`, `createdAt`) and does not include the updated session counts. The UI therefore relies on a refetch for the new `registered / capacity`. Confirm that is acceptable for AC "shows the updated capacity".
- **Session `status` gating**: it is unstated whether a non-`active` session accepts registrations. Today it does.
- **Capacity edge values**: for `capacity` of 0 or a counter that is already over capacity (possible through direct DB edits), the guard treats the session as full. Confirm that is the intended boundary.
- **Duplicate-confirmation semantics**: a repeat registration looks identical to a first one, which the story accepts by putting it out of scope.

### Edge Cases

- **Last-spot race**: handled by construction through the conditional update. It has no concurrency test, so the guarantee is currently unverified.
- **Counter drift**: any write path outside `createRegistration` (the unauthenticated `admin.ts` route, direct DB edits) can desync the counter from the registration rows.
- **Pre-check versus transaction window**: the existence read and the capacity guard are separate steps. A session deleted between them would surface as a 500 from the transaction (foreign key failure on insert) instead of a 404.
- **Shared-DB test pollution**: integration tests run against the dev SQLite file. The 201 test cleans up after itself, but a failed test that skips `afterEach` could leave a row behind. The full-session fixture is also shared and must never be mutated by tests.
- **Seed ordering and cascade**: `seed.ts` deletes registrations before sessions and also relies on the FK cascade. Re-seeding wipes all real registrations, which is expected for dev but worth stating.
- **Stale UI**: the button may stay enabled for a session that filled after page load. The server 409 handles it and the card must show that error clearly.
- **Double submit**: the card tracks a `submitting` flag as a guard. The behaviour is worth verifying in the UI, because no UI test runner exists in `app/`.
- **Adjacent intentional vulnerability**: `GET /search` in the same router is a deliberate SQL injection (Workshop 8 exercise). Registration changes must leave it alone.

### Technical Risks

- **Test coverage gap**: only the 201 integration test exists. The 400, 404 and 409 paths, the count increment (partially covered inside the 201 test), and the service unit tests are missing, even though the story and the team norms require `make test` to cover the ACs. Impact: regressions go undetected. Mitigation direction: one test per AC, written test-first.
- **Error surface**: the route handles thrown `{ status, error }` objects and falls back to a generic 500 message, so internals do not leak. Unexpected Prisma errors (such as the FK window above) become 500s rather than meaningful codes.
- **`any` and Prisma import rules**: the registration code follows the norms (no `any`, service-layer DB access). The service functions take `string` parameters even though request values are `unknown` at runtime, so the type signature overstates what is guaranteed. The code compensates with `typeof` checks.
- **Schema via `db push` on SQLite**: teammates and CI must re-push and re-seed after pulling, because there is no migration history.
- **No UI tests**: UI acceptance criteria (button visibility, disabled when full, confirmation message) can be checked only manually or by smoke test, per clarification 3.

### Acceptance Criteria Coverage

| AC# | Description | Addressable? | Gaps/Notes |
|-----|-------------|--------------|------------|
| 1 | A register button or form is visible on each session card | Yes | Implemented on the card; manual verification only (no UI test runner) |
| 2 | The employee provides their name and email to register | Yes | Form state exists; validation is stricter than the story (trim and email format) |
| 3 | On success, the `registered` count increments by 1 | Yes | Implemented transactionally; asserted inside the 201 test, but no dedicated test and no counter == rows check |
| 4 | On success, a confirmation message is shown to the employee | Yes | Depends on a UI refetch for fresh counts; manual verification only |
| 5 | If `registered >= capacity`, the register button is disabled or hidden | Yes | Computed from the card's `spotsLeft`; stale list data is mitigated by the server 409 |
| 6 | `POST .../registrations` accepts `{ name, email }`, returns 201 with registration details | Yes | Covered by the existing integration test; payload is the raw registration row (no session counts) |
| 7 | Returns 400 if required fields are missing | Partial | Implemented, but no test pins it; whitespace-only and malformed-email cases go beyond the story |
| 8 | Returns 409 if the session is full | Partial | Implemented via conditional update; no test yet, though the seed provides a full-session fixture |
| 9 | Returns 404 if the session does not exist | Partial | Implemented, but untested; non-numeric id behaviour (404) differs from GET (400) and needs a decision |

Coverage: 6 fully addressable / 3 partial. All partials are verification or specification gaps, not design blockers.

**Open questions to resolve before REASONS Canvas**: (1) non-numeric id on POST (404 vs 400), (2) whether the stricter validation (trim and email format) is the intended contract, (3) whether the 201 body should include updated session counts or the UI refetch is the intended contract, (4) whether session `status` should gate registration, (5) whether to add a concurrency test for the last seat.
