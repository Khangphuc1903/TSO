# AI Engineering Log – Sang

## Entry 1 – Lab 03: US-03 (View Event Details)

- **Date:** 2026-12-07
- **Branch / Story:** `feat/us-03-event-details` (`US-03: View Event Details`)
- **Mode used:** Plan first → Step-by-step build → Verify & review

### 1. What the plan looked like
- Keep the Prisma schema unchanged since `Event` already stores `description`, `createdAt`, and `updatedAt`.
- Add `fetchEventById(id)` in `client/src/api/events.ts` so clicking an event actually calls `GET /api/events/:id` (matching AC-03.1) instead of only reusing list state.
- Create `client/src/components/EventDetailModal.tsx` to display full event details (`description`, `createdAt`, `updatedAt`, category, date/time, location, capacity) with loading and 404/error handling, Escape key, and backdrop close.
- Add automated server tests in `server/src/events.test.ts` for AC-03.1 (`description`, `createdAt`, `updatedAt` in `GET /api/events/:id`) and AC-03.2 (`GET /api/events/9999` returns HTTP `404` with `{ "error": "Event not found" }`).

### 2. What I changed or constrained in the plan
- Constrained the UI to a focused `EventDetailModal` using existing `.card`, `.btn`, `.badge`, and `.error-banner` classes in `App.css`, avoiding any new third-party modal/UI library (per `CLAUDE.md`).
- Made sure `handleDelete` in `App.tsx` also closes the detail modal if the currently inspected event is deleted, preventing stale UI state.

### 3. What the agent got right / wrong
- **Got right:** Matched existing TypeScript strict mode, `EventCategory` badge styling, and backend error format `{ "error": "Event not found" }`.
- **Caught during diff review:** Initially `EventList` only showed `ev.description` inline without calling `GET /api/events/:id` or showing `createdAt`/`updatedAt`, and `server/src/events.test.ts` did not explicitly test `GET /api/events/9999` returning `404`. Both gaps were closed in this story.

### 4. Verification Results
- `npm run lint`: Passed (`tsc --noEmit` on server, `tsc -b` on client).
- `npm run build`: Passed (`server` and `client` built cleanly).
- `npm test`: Passed (8/8 server API tests, including AC-03.1 and AC-03.2).

### 5. Exit Ticket
- **Changed/rejected line:** Rejected reusing the list item directly in `onViewDetails(ev)` without calling `fetchEventById(ev.id)` (`GET /api/events/:id`), because AC-03.1 requires `GET /api/events/:id` to return the full event object (and surface `404` if the event was deleted).
