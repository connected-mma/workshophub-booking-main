# SPDD Analysis: Organiser Can View Registrations for a Session (WH-6)

## Original Business Requirement

Source: `stories/wh-6-organiser-can-view-registrations-for-a-session.md`

> # WH-6: Organiser can view registrations for a session
>
> ## Story metadata
>
> | Field | Value |
> | --- | --- |
> | Card URL | https://trello.com/c/OHmUTe1C/3-wh-6-organiser-can-view-registrations-for-a-session |
> | Card ARI | `ari:cloud:trello::card/workspace/6b19bd2d1c9ab7f9cff72826/6b2058ca3442c600d484f9d3` |
> | Title | WH-6: Organiser can view registrations for a session |
> | Status / column | To Do |
> | Board | Workshop Hub - Board |
> | Type / Priority | Story / Medium |
> | Branch | `wh-6-organiser-can-view-registrations-for-a-session` |
>
> ## Summary
>
> Training organisers need visibility into who has registered for each session. They need to see
> confirmed registrations and the waitlist to prepare for delivery and communicate with participants.
>
> As a training organiser, I want to view the list of registrations for a session so that I can see
> who is attending and who is waitlisted.
>
> This is a **trainee exercise story**. It is not implemented in the baseline template.
>
> ## Acceptance Criteria
>
> **User interactions:**
>
> - Clicking on a session card navigates the user to a session detail page (e.g., `/sessions/:id`)
> - The session detail page shows full session info (title, date, location, description) plus a "Registrations" section below
> - The Registrations section has two subsections: **Confirmed (N)** and **Waitlist (N)**
> - Each entry in both subsections shows: registrant name, email, and registration date
> - When both sections are empty, the page shows "No registrations yet"
> - Cancelled registrations are not shown
> - The page is accessible to anyone without login (consistent with the no-auth training model)
>
> **API behaviour:**
>
> - `GET /api/training-sessions/:id/registrations` returns HTTP 200 with the full registration list
> - The response includes separate arrays for `confirmed` and `waitlisted` registrations
> - Each registration includes: `id`, `name`, `email`, `status`, `createdAt`
> - Cancelled registrations are excluded from the response
> - Returns HTTP 404 if the session does not exist
>
> ## Out of Scope
>
> - Authentication or role-based access control
> - Export to CSV or other formats
> - Editing or cancelling registrations via this view
> - Pagination
>
> ## Suggested Tests
>
> - `GET /api/training-sessions/1/registrations` → 200 with confirmed and waitlisted arrays
> - Cancelled registrations not included in response
> - Returns 404 for unknown session
> - Response includes name, email, status per registration
>

## Domain Concept Identification

### Existing Concepts (from codebase)
- **TrainingSession**: a scheduled workshop with `capacity` and a denormalized `registered` count (`api/prisma/schema.prisma`). Already readable via `getSessionById` and `GET /api/training-sessions/:id`; the frontend `TrainingSession` type already mirrors it.
- **Registration**: one employee's claim on a seat, owned by a session (cascade delete). It already carries name, email, `status` and `createdAt`, which is everything the requirement asks to display. No schema change is needed to *read* it.
- **Registration status**: today the only value ever written is `registered` (service create and seed fixtures). The schema comment reserves lifecycle states for WH-3/WH-4.
- **Training sessions listing page**: `TrainingSessionsPage` renders `TrainingSessionCard`s. There is no routing library in `app/package.json` and `App.tsx` renders a single page.

### New Concepts Required
- **Session detail view**: a per-session page at `/sessions/:id` combining session info with registrations. It needs a navigation mechanism the frontend does not have today.
- **Registration roster**: a read model that groups a session's registrations into *confirmed* and *waitlisted* sets, excluding cancelled ones.
- **Organiser (viewer)**: a role in name only. The story is explicitly unauthenticated, so this is not a modelled concept.

### Key Business Rules
- Cancelled registrations are never shown or returned (Registration roster).
- Confirmed and waitlisted are separate groups, each with its own count (Registration roster).
- Unknown session returns 404 (TrainingSession).
- Both groups empty shows "No registrations yet" (Session detail view).
- Implicit: the lists should have a stable, meaningful order. Waitlist order is business-significant because WH-5 promotes the first waitlisted employee by `createdAt`, so oldest first is the natural order.
- Implicit: the count in each heading must match the entries listed.

## Strategic Approach

### Solution Direction
- **Backend**: add a read-only roster endpoint to the existing training-sessions router, with the query in the service layer (routes stay thin, no Prisma in routes, errors as `{ status, error }`). Reuse the existing session lookup to decide 404 first. Read-only, so no transaction or concurrency control is needed.
- **Frontend**: introduce a session detail page that fetches the session and its roster, reached by clicking a session card. Follow the existing page pattern (loading/error states, fetch with `VITE_API_URL`).
- **Data flow**: card click → `/sessions/:id` → fetch session + roster → render info and two subsections.
- The Express catch-all in `app.ts` already serves `index.html` for unknown paths in production, so deep links to `/sessions/:id` work with no server change in prod. The Vite dev server also falls back to `index.html`.

### Key Design Decisions
- **Status vocabulary mismatch** (the main decision): WH-6 speaks of `confirmed`/`waitlisted`, but the code writes `registered`. WH-3 (To Do) defines `confirmed | waitlisted | cancelled`. Options: (a) map `registered` to the confirmed array in this story; (b) migrate existing data and writers to `confirmed` now. → Recommend (a): treat `registered` as confirmed for the roster and leave the write path and tests from WH-2 untouched, then let WH-3 own the rename. This keeps WH-6 independent and small, at the cost of a temporary alias that must be revisited in WH-3.
- **Client routing**: options are adding `react-router-dom`, or hand-rolling `window.location` / History API handling. → Recommend `react-router-dom`. It is the idiomatic fit for `/sessions/:id` and back-button behaviour, but it is a new dependency and must be approved. A hand-rolled router is a viable zero-dependency fallback.
- **Roster fetch shape**: two requests (session, then roster) versus embedding session info in the roster response. → Recommend two requests, since the AC pins the roster response to `confirmed`/`waitlisted` arrays and the session endpoint already exists.
- **Card navigation versus the Register form**: the card already contains interactive controls, so the click target must not hijack them. → Recommend a dedicated title link or "View registrations" affordance on the card rather than making the whole card clickable.

### Alternatives Considered
- **Include registrations in `GET /api/training-sessions/:id`**: rejected, because it changes an existing, tested contract (WH-1) and exposes attendee emails on the public listing path.
- **Modal or inline expander instead of a detail page**: rejected, because the AC explicitly requires navigation to `/sessions/:id`.
- **Filter cancelled in the UI only**: rejected, because the AC requires the API to exclude them.

## Risk & Gap Analysis

### Requirement Ambiguities
- **Status naming**: the response "status" for confirmed entries is `confirmed` per WH-3 and the AC wording, but stored value is `registered`. What literal should the API return in each entry's `status`? Needs a decision (alias to `confirmed` in the response, or return the raw stored value).
- **"Registration date"** is assumed to be `createdAt`. Display format and timezone are unspecified (existing cards use `en-SG` formatting).
- **Response envelope**: the AC says "separate arrays for `confirmed` and `waitlisted`" but does not say whether counts are returned or derived from array length, nor whether the arrays are top-level keys.
- **Session `status` field** (`active` default): the story does not say whether non-active sessions can have their roster viewed.
- **Invalid (non-numeric) session id**: existing routes disagree. `GET /:id` returns 400 and `POST /:id/registrations` returns 404 (pinned by a test). The AC only mentions 404 for a missing session.

### Edge Cases
- Waitlist is empty while confirmed has entries (and vice versa): each subsection needs its own empty treatment, while "No registrations yet" appears only when both are empty.
- A session with only cancelled registrations should show "No registrations yet".
- Session id in the URL does not exist: the detail page needs a not-found state, not just the API 404.
- Loading and API-failure states on the detail page (consistent with WH-1 behaviour).
- Duplicate registrations by the same email are possible (duplicate prevention is out of scope for WH-2), so the roster may legitimately list the same person twice.
- Other clients see stale data: the roster is not live, so registering from the listing page and then opening the detail page must reflect the new entry (fetch on mount, no cache).

### Technical Risks
- **PII exposure**: the endpoint returns names and emails with no authentication, as the story requires. This is an accepted, explicit trade-off for the training model, but it should be recorded and must not be copied into a real deployment. Mitigation direction: document it, and keep the endpoint separate from the public listing endpoints.
- **Unauthenticated, unscoped routes elsewhere**: `routes/training-sessions.ts` already contains an intentional SQL-injection seed in `/search` and `routes/admin.ts` instantiates its own PrismaClient. The new roster query should use the Prisma client API with the typed id and must not copy either pattern.
- **Route ordering**: the new path nests under `/:id`, so there is no conflict with `/search`, but it should be registered with the other `/:id` routes.
- **New frontend dependency and routing**: introducing client routing touches `App.tsx` and the page structure, and `make lint` / `make build` must keep passing. There are no frontend tests today, so UI acceptance relies on manual verification.
- **Seed/test coupling**: integration tests hit the real SQLite DB, so roster tests need controlled fixtures, including a cancelled row. Because cancellation does not exist yet (WH-4), cancelled and waitlisted rows can only be created directly via Prisma in tests.

### Acceptance Criteria Coverage
| AC# | Description | Addressable? | Gaps/Notes |
|-----|-------------|--------------|------------|
| 1 | Clicking a session card navigates to a session detail page (e.g. `/sessions/:id`) | Partial | Needs a client routing mechanism that does not exist yet; click target must not conflict with the Register form |
| 2 | Detail page shows full session info plus a "Registrations" section | Yes | Reuses the existing session endpoint |
| 3 | Two subsections: Confirmed (N) and Waitlist (N) | Yes | Count source (array length vs. API field) to be decided |
| 4 | Each entry shows name, email, registration date | Yes | Date format unspecified |
| 5 | Both empty shows "No registrations yet" | Yes | Per-subsection empty state not specified |
| 6 | Cancelled registrations are not shown | Yes | Excluded at the API |
| 7 | Page accessible without login | Yes | Consistent with the current no-auth model; PII caveat above |
| 8 | `GET /api/training-sessions/:id/registrations` returns 200 with the full list | Yes | |
| 9 | Response has separate `confirmed` and `waitlisted` arrays | Partial | `registered` vs. `confirmed` vocabulary must be resolved |
| 10 | Each registration includes `id`, `name`, `email`, `status`, `createdAt` | Yes | All fields exist on the model |
| 11 | Cancelled registrations excluded from the response | Yes | |
| 12 | Returns 404 if the session does not exist | Yes | Non-numeric id behaviour needs a decision |
