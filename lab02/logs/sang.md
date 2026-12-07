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

---

## Entry 2 – Lab 04: Testing with AI & CI

- **Date:** 2026-12-07
- **Branch:** `Sang_lab4`
- **Mode used:** Test-first (red → commit → implement → green) + Weak-test hunt + E2E + CI

### 1. Test setup
- Extracted Express app into `server/src/app.ts` (without `listen`) and wired `server/src/index.ts` to call `app.listen`.
- Configured Vitest + Supertest in `server/` using an isolated SQLite database (`DATABASE_URL=file:./test.db`) synced via `server/tests/globalSetup.ts`.
- Configured Vitest + `@testing-library/react` + `@testing-library/jest-dom` + `jsdom` in `client/`.
- Configured Playwright in `lab02/playwright.config.ts` with `webServer` starting both `server` and `client`.

### 2. Test-first feature (US-06: Filter & Search)
- Wrote 4 acceptance tests in `server/tests/events-filter.test.ts` first, confirmed all 4 failed, and committed them (`2f2e5ef`) before writing any implementation code.
- Implemented `eventQuerySchema` and `GET /api/events?category=...&q=...` filtering in `server/` and the filter bar in `client/` without modifying the test file.

### 3. Weak-test hunt
- **Found:** In `server/tests/events.test.ts`, `GET /api/events/:id` previously asserted `expect(res.body.createdAt).toBeDefined()` and `expect(res.body.updatedAt).toBeDefined()`. That is weak because any defined value (including an empty string `""` or invalid date string) would pass.
- **Fixed:** Replaced with `typeof ... === 'string'` and `Number.isNaN(Date.parse(...)) === false` checks so invalid or empty timestamps fail immediately.

### 4. Verification & CI
- Added edge-case/error tests (invalid `:id` 400, capacity `<= 0` 400, `PUT`/`DELETE` 404), 6 client component tests (`EventForm.test.tsx`, `EventDetailModal.test.tsx`), and 1 Playwright E2E test (`e2e/events.spec.ts`).
- Added `.github/workflows/ci.yml` to run lint, unit/API tests, and Playwright E2E on every PR and push to `main`.
