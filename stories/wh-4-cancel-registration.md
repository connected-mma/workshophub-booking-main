# WH-4: Cancel registration

## Story metadata

| Field | Value |
| --- | --- |
| Card ID | `6b2058ca3442c600d484f9d0` |
| Card ARI | `ari:cloud:trello::card/workspace/6b19bd2d1c9ab7f9cff72826/6b2058ca3442c600d484f9d0` |
| Card URL | https://trello.com/c/TkFd7Dxe/2-wh-4-cancel-registration |
| Title | WH-4: Cancel registration |
| Status / column | In Progress |
| Board | Workshop Hub - Board |
| Type / Priority | Story / Medium |
| Branch | `wh-4-cancel-registration` |

## Summary

An employee may need to cancel their confirmed registration. This frees up a seat that can be
offered to the first person on the waitlist (WH-5). Cancellation should update the `registered`
count and trigger waitlist promotion.

As a registered employee, I want to cancel my registration so that I can release my place for
someone else.

The employee cancels using their registration ID. The system marks the registration as
cancelled, decrements the registered count, and shows the updated state in the UI.

This is a **trainee exercise story**. It is not implemented in the baseline template.

## Acceptance Criteria

**User interactions:**

- A "Cancel Registration" button is visible on the session card or registration confirmation
  page for an employee who has a confirmed registration
- Clicking "Cancel" shows a confirmation prompt: "Are you sure you want to cancel your
  registration for [Session Title]?"
- After confirming, the page shows a success message: "Your registration has been cancelled"
- The session card updates to reflect the new registered/capacity count (e.g., "11 / 20
  registered (9 spots left)")
- If the employee has already cancelled, the Cancel button is not shown (or is disabled with
  label "Cancelled")

**API behaviour:**

- `DELETE /api/training-sessions/:id/registrations/:registrationId` returns HTTP 200 with
  `{ status: "cancelled" }`
- On cancellation, the registration status changes to `cancelled` in the database
- On cancellation, the session's `registered` count decrements by 1
- Returns HTTP 404 if the registration does not exist
- Returns HTTP 409 if the registration is already cancelled
- After cancellation, waitlist promotion (WH-5) is triggered

## Out of Scope

- Email confirmation of cancellation (WH-8)
- Cancellation by organiser
- Authentication — the registration ID serves as the identity token for training simplicity

## Suggested Tests

- `DELETE /api/.../registrations/1` → 200, status "cancelled"
- `DELETE /api/.../registrations/999` → 404
- `DELETE` already-cancelled registration → 409
- `registered` count decrements after cancellation
- Waitlist promotion triggered after cancellation

## Clarifications / Notes

Resolved with the requester before implementation:

1. **UI location** — the Cancel button lives **inline on each session card**
   (`app/src/components/TrainingSessionCard.tsx`). The `registrationId` returned at
   registration is kept in `localStorage` so Cancel survives a reload. Clicking it shows the
   confirmation prompt, then the success message and the refreshed `registered / capacity`
   count. No new detail page or route.
2. **Waitlist promotion** — **out of scope, no hook.** WH-5 is not built, so cancel only sets
   `status = cancelled` and decrements `registered`. WH-5 will plug into the cancel service
   later (and add `promotedRegistrationId` to the response, which WH-4 does not specify).
3. **Status value** — keep the existing **`registered`** default
   (`api/prisma/schema.prisma`); no schema change. Cancelling sets `cancelled`; a registration
   already `cancelled` returns 409. Any `confirmed` rename belongs to WH-3.
4. **Trello card status** — move the card from "To Do" to "IN PROGRESS" on Workshop Hub -
   Board.
5. **Duplicate cards** — noted only: WH-5 and WH-10 on the board have the same title and
   description ("Promote first waitlisted employee after cancellation"). No action in WH-4.

## Repo touch points (for implementation)

- `api/src/routes/training-sessions.ts` — add the `DELETE /:id/registrations/:registrationId`
  endpoint (thin mapping only).
- `api/src/services/trainingSessionService.ts` — cancellation logic (404/409, status change,
  `registered` decrement).
- `api/prisma/schema.prisma` — `Registration.status` already exists; no new model needed.
- `app/src/components/TrainingSessionCard.tsx` — Cancel button, confirmation prompt, success
  message.
- `api/tests/integration/training-sessions.test.ts`, `api/tests/unit/trainingSessionService.test.ts`
  — existing test patterns to follow.
