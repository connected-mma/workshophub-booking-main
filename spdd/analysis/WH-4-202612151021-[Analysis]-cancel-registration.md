# SPDD Analysis: Cancel Registration (WH-4)

> Baseline note: this analysis reflects branch `wh-4-cancel-registration` after merging `main` (which includes the WH-2 registration implementation). Waitlist behaviour (WH-3) and promotion (WH-5) are not implemented and are out of scope for this story.

## Original Business Requirement

Source: `stories/wh-4-cancel-registration.md`

> # WH-4: Cancel registration
>
> ## Story metadata
>
> | Field | Value |
> | --- | --- |
> | Card ID | `6b2058ca3442c600d484f9d0` |
> | Card ARI | `ari:cloud:trello::card/workspace/6b19bd2d1c9ab7f9cff72826/6b2058ca3442c600d484f9d0` |
> | Card URL | https://trello.com/c/TkFd7Dxe/2-wh-4-cancel-registration |
> | Title | WH-4: Cancel registration |
> | Status / column | In Progress |
> | Board | Workshop Hub - Board |
> | Type / Priority | Story / Medium |
> | Branch | `wh-4-cancel-registration` |
>
> ## Summary
>
> An employee may need to cancel their confirmed registration. This frees up a seat that can be
> offered to the first person on the waitlist (WH-5). Cancellation should update the `registered`
> count and trigger waitlist promotion.
>
> As a registered employee, I want to cancel my registration so that I can release my place for
> someone else.
>
> The employee cancels using their registration ID. The system marks the registration as
> cancelled, decrements the registered count, and shows the updated state in the UI.
>
> This is a **trainee exercise story**. It is not implemented in the baseline template.
>
> ## Acceptance Criteria
>
> **User interactions:**
>
> - A "Cancel Registration" button is visible on the session card or registration confirmation
>   page for an employee who has a confirmed registration
> - Clicking "Cancel" shows a confirmation prompt: "Are you sure you want to cancel your
>   registration for [Session Title]?"
> - After confirming, the page shows a success message: "Your registration has been cancelled"
> - The session card updates to reflect the new registered/capacity count (e.g., "11 / 20
>   registered (9 spots left)")
> - If the employee has already cancelled, the Cancel button is not shown (or is disabled with
>   label "Cancelled")
>
> **API behaviour:**
>
> - `DELETE /api/training-sessions/:id/registrations/:registrationId` returns HTTP 200 with
>   `{ status: "cancelled" }`
> - On cancellation, the registration status changes to `cancelled` in the database
> - On cancellation, the session's `registered` count decrements by 1
> - Returns HTTP 404 if the registration does not exist
> - Returns HTTP 409 if the registration is already cancelled
> - After cancellation, waitlist promotion (WH-5) is triggered
>
> ## Out of Scope
>
> - Email confirmation of cancellation (WH-8)
> - Cancellation by organiser
> - Authentication — the registration ID serves as the identity token for training simplicity
>
> ## Suggested Tests
>
> - `DELETE /api/.../registrations/1` → 200, status "cancelled"
> - `DELETE /api/.../registrations/999` → 404
> - `DELETE` already-cancelled registration → 409
> - `registered` count decrements after cancellation
> - Waitlist promotion triggered after cancellation
>
> ## Clarifications / Notes
>
> Resolved with the requester before implementation:
>
> 1. **UI location** — the Cancel button lives **inline on each session card**
>    (`app/src/components/TrainingSessionCard.tsx`). The `registrationId` returned at
>    registration is kept in `localStorage` so Cancel survives a reload. Clicking it shows the
>    confirmation prompt, then the success message and the refreshed `registered / capacity`
>    count. No new detail page or route.
> 2. **Waitlist promotion** — **out of scope, no hook.** WH-5 is not built, so cancel only sets
>    `status = cancelled` and decrements `registered`. WH-5 will plug into the cancel service
>    later (and add `promotedRegistrationId` to the response, which WH-4 does not specify).
> 3. **Status value** — keep the existing **`registered`** default
>    (`api/prisma/schema.prisma`); no schema change. Cancelling sets `cancelled`; a registration
>    already `cancelled` returns 409. Any `confirmed` rename belongs to WH-3.
> 4. **Trello card status** — move the card from "To Do" to "IN PROGRESS" on Workshop Hub -
>    Board.
> 5. **Duplicate cards** — noted only: WH-5 and WH-10 on the board have the same title and
>    description ("Promote first waitlisted employee after cancellation"). No action in WH-4.
>
> ## Repo touch points (for implementation)
>
> - `api/src/routes/training-sessions.ts` — add the `DELETE /:id/registrations/:registrationId`
>   endpoint (thin mapping only).
> - `api/src/services/trainingSessionService.ts` — cancellation logic (404/409, status change,
>   `registered` decrement).
> - `api/prisma/schema.prisma` — `Registration.status` already exists; no new model needed.
> - `app/src/components/TrainingSessionCard.tsx` — Cancel button, confirmation prompt, success
>   message.
> - `api/tests/integration/training-sessions.test.ts`, `api/tests/unit/trainingSessionService.test.ts`
>   — existing test patterns to follow.

## Domain Concept Identification

### Existing Concepts (from codebase)

- **TrainingSession**: a scheduled workshop with a fixed `capacity` and a denormalized `registered` counter. It owns its registrations (deleting a session cascades to them). The counter is the source of truth for the "N / capacity registered" display and for the full/not-full decision.
- **Registration**: one employee's claim on a seat in one session. It carries name, email and a lifecycle `status` that today only ever holds `registered`. The schema comment explicitly reserves the lifecycle for WH-3/WH-4. Its numeric id is returned to the client when it is created.
- **Registration creation (WH-2)**: increments the session counter and inserts the registration as one atomic unit. The counter increment is conditional on capacity, so it can never exceed capacity. This is the mirror image of what cancellation must do.
- **Service-layer error contract**: services reject with `{ status, error }` and routes map that to HTTP; validation and existence checks happen before any state change. Cancellation should reuse this contract.
- **Session card (UI)**: already owns the register form, success and error messages, and asks the page to refetch so the displayed count is server-authoritative. It already has a "Cancel" button inside the open register form, which closes the form and has nothing to do with cancelling a registration.

### New Concepts Required

- **Cancellation (a registration lifecycle transition)**: `registered` → `cancelled`, a one-way move that releases the seat. It is the first real use of the reserved lifecycle.
- **Registration identity token held by the employee**: the story treats the registration id as the only proof of identity. The browser must remember the id returned at registration, because nothing in the current API lets a client look up its own registrations (there is no list-registrations endpoint until WH-6).
- **Cancellation confirmation and result feedback (UI)**: a confirm step, then a success message and refreshed count.

### Key Business Rules

- **A seat is released exactly once** (Registration, TrainingSession): cancelling a `registered` registration moves it to `cancelled` and decrements `registered` by 1; cancelling it again is a conflict and must not decrement a second time.
- **The counter and the registration status must never disagree** (TrainingSession, Registration): the status change and the decrement succeed or fail together.
- **A registration belongs to one session** (implicit): the registration id only identifies a registration within the session in the URL. An id that exists under a different session is "not found", not a cancellation of that other session's seat.
- **Only a currently held seat can be cancelled** (implicit): `cancelled` registrations are not cancellable and not shown a Cancel button. Cancellation never produces a negative `registered` count.
- **Identity is possession of the id** (explicit): no authentication; the id is the token. This is a deliberate training-scope simplification, not an oversight.
- **Promotion is a downstream concern** (explicit in the card, deferred by decision): the freed seat is what WH-5 will offer to the waitlist. WH-4 only has to leave the data in a state WH-5 can build on.

## Strategic Approach

### Solution Direction

- Follow the established vertical slice: a thin DELETE route that parses the ids and maps errors, a service function that owns the rules and persistence, and a card UI that calls the endpoint and asks the page to refetch.
- Mirror WH-2's transactional shape in reverse: inside one transaction, flip the registration to `cancelled` only if it is currently `registered` for that session, and decrement the session counter only if that flip actually happened. The affected-row count of the conditional change is the authority for 404 vs 409 vs success, so two concurrent cancels cannot both decrement.
- Keep the existing `registered` status value (no schema change). `cancelled` is a new value in the same free-text column.
- On the client, remember the registration id returned at registration in `localStorage` (keyed per session), show Cancel on the card only when an id is held, and clear it after a successful cancel or when the server says it no longer exists.
- Waitlist promotion is deliberately not wired in. The cancel service is the natural seam where WH-5 will later add promotion inside the same transaction (the WH-5 card requires cancellation and promotion to be atomic), so WH-4 should keep its transaction boundary clean rather than add a placeholder.

### Key Design Decisions

- **Where Cancel lives**: inline on the session card, not a new page → keeps scope small and matches where registration already happens; costs a dependency on browser-local storage, which is acceptable because identity is already "possession of the id".
- **Storing the id client-side**: `localStorage` rather than component state → survives reload, which is the realistic case for cancelling later; trade-off is that it is per-browser and can go stale (for example after a DB reset), so stale ids must degrade gracefully.
- **Status value**: keep `registered` as the cancellable state → no schema or seed churn and consistent with WH-2 tests; the card's "confirmed" wording is treated as informal. A `confirmed` rename belongs with WH-3, which introduces `waitlisted`.
- **404 vs 409 decision source**: derive from the conditional update's result and a follow-up existence check, not from a read-then-write → avoids a race where two cancels both pass the check.
- **Promotion**: out of scope, no hook → no dead code; WH-5 owns the integration and the `promotedRegistrationId` response field.

### Alternatives Considered

- **Dedicated registration/confirmation page with the Cancel button**: rejected, the app has no routing for session detail and would need new navigation just to host one button.
- **Hard-delete the registration row**: rejected, the card and later stories (WH-6 excludes cancelled, WH-9 audit history) assume a `cancelled` status record is kept; deleting would also make the 409 "already cancelled" case impossible to distinguish from 404.
- **Recompute `registered` from a count of active registrations instead of decrementing**: rejected, the existing model and WH-2 use the denormalized counter with a conditional increment, and changing the source of truth is a bigger change than this story warrants.
- **Add a no-op promotion hook now**: rejected, untested placeholder code with no behaviour.
- **Put cancel logic in the route handler**: rejected, violates the team norm that routes do not touch Prisma.

## Risk & Gap Analysis

### Requirement Ambiguities

- **"Confirmed registration" vs the stored status**: the card says `confirmed` (and mentions `cancelled`), but stored data uses `registered`. Resolved by decision to keep `registered`, but the story text and tests should say which value is meant to avoid confusion.
- **Non-numeric ids in the URL**: WH-2's POST pins a 404 for a non-numeric session id (a deliberate difference from GET, which returns 400). The story is silent for DELETE for both `:id` and `:registrationId`. Needs a pinned choice; 404 is the consistent default.
- **Registration under the wrong session**: the story lists 404 only for "registration does not exist". Treating a mismatched session id as 404 is implied but not stated.
- **Success message wording vs the card's existing message**: the card shows "You are registered for this session." after registering. Where the cancel success message appears relative to that is unspecified.
- **Confirmation prompt mechanism**: "shows a confirmation prompt" does not say whether this is the browser's native confirm dialog or an in-page control; this affects testability.
- **Response body beyond `{ status: "cancelled" }`**: WH-5 expects `promotedRegistrationId` later. WH-4 should stay minimal, but the later addition will change the response shape for any consumer.

### Edge Cases

- **Double cancel (two tabs, or double click)**: the second must return 409 and must not decrement again; the UI must also guard double submission as the register form does.
- **Concurrent cancel and register on a full session**: freeing a seat while someone is registering should end with a consistent counter and no over-capacity.
- **Stale client id**: after a DB reset or reseed, a stored id may not exist (404) or may now point to a different registration. The UI should clear the stored id on 404 and not show a broken state.
- **Several registrations from one browser for the same session**: duplicate prevention is out of scope for WH-2, so one browser can hold more than one id for a session; the client storage and Cancel button need a defined rule (for example, cancel the most recent, or keep a list).
- **Page refetch after cancel**: the count shown must come from the server (as after registration), including when the cancelled seat makes a previously full session available again so the Register button returns.
- **Registered counter already out of step with registrations**: the seed keeps them consistent today, but a decrement must never take the counter below zero.
- **Any client can cancel any registration by guessing ids**: ids are small sequential integers. This is accepted by the story, but should be stated as a known, intentional limitation.

### Technical Risks

- **Counter drift**: if the status change and decrement are not in one transaction with a conditional guard, double cancels or crashes can leave `registered` wrong. Mitigation direction: single transaction, decrement only when the conditional status change affected a row.
- **Integration test isolation**: integration tests use the real SQLite DB and share state. Cancel tests mutate the counter and statuses, so each test needs its own registration fixture and the suite may need `make reset-db` when state leaks. Seed data has only one purpose-made full session with two registrations; tests should create their own registrations rather than rely on those.
- **Naming collision in the card**: the existing "Cancel" button closes the register form. Adding a second "Cancel" action invites confusion and accessibility/test-selector ambiguity; the new control needs a distinct label ("Cancel Registration", as the card says) and name.
- **Client storage is an untested path**: the repo has no frontend test runner (tests exist only in `api/`), so the localStorage behaviour has no automated coverage. This risk is accepted but should be called out, with lint and build as the only automated checks.
- **Known deviations not to copy**: `api/src/routes/admin.ts` builds its own Prisma client and is unauthenticated, and `training-sessions.ts` has a deliberately injectable `/search` route. Neither should be extended by this story.

### Acceptance Criteria Coverage

| AC# | Description                                                                                                                 | Addressable? | Gaps/Notes                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------- |
| 1   | "Cancel Registration" button visible on the session card or confirmation page for an employee with a confirmed registration | Yes          | Depends on the client remembering the registration id; "confirmed" maps to stored status `registered`                |
| 2   | Clicking Cancel shows the confirmation prompt with the session title                                                        | Yes          | Mechanism (native confirm vs in-page) not specified                                                                  |
| 3   | After confirming, shows "Your registration has been cancelled"                                                              | Yes          | Placement relative to the existing registration success message unspecified                                          |
| 4   | Session card updates the registered/capacity count                                                                          | Yes          | Achieved by the existing refetch-after-action pattern                                                                |
| 5   | Already-cancelled employee does not see the Cancel button (or sees it disabled as "Cancelled")                              | Yes          | Either behaviour allowed; clearing the stored id after cancel satisfies it                                           |
| 6   | `DELETE /api/training-sessions/:id/registrations/:registrationId` returns 200 `{ status: "cancelled" }`                     | Yes          | None                                                                                                                 |
| 7   | Registration status changes to `cancelled` in the database                                                                  | Yes          | Uses the existing free-text status column                                                                            |
| 8   | Session `registered` count decrements by 1                                                                                  | Yes          | Must be atomic with the status change                                                                                |
| 9   | 404 if the registration does not exist                                                                                      | Yes          | Define behaviour for a registration under a different session and for non-numeric ids                                |
| 10  | 409 if the registration is already cancelled                                                                                | Yes          | Needs a conditional update to be race-safe                                                                           |
| 11  | After cancellation, waitlist promotion (WH-5) is triggered                                                                  | Partial      | WH-5 is not built; by decision this is deferred, so no promotion is triggered in WH-4 and the AC is unmet until WH-5 |
