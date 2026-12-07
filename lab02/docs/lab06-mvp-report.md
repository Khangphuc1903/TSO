# Lab 06 – Rapid UI with AI + MVP Checkpoint Report

## Part A – 2 UI Options Explored

**Key Screen:** `Campus Event Board` (Main Event Discovery & Management Screen)

### Option A: Card Grid + Summary Header
- **Layout:** 2-column responsive card grid with a top summary header showing total events and filled seats, plus a seat-occupancy progress bar per card.
- **Pros:** High visual clarity for scanning event title, category badge, date/time, location, and remaining seats at a glance.

### Option B: Compact List + Category Tabs
- **Layout:** Single-column compact list with quick category filter pills (`All`, `Workshop`, `Seminar`, `Social`, `Club`) and a `Clear filters` action.
- **Pros:** Faster keyboard navigation and vertical scanning when many events are listed.

### Selected Design (Combined)
Combined **Option A's card grid, summary header, and seat progress bar** with **Option B's quick category filter pills and a Cards/List view toggle** in `client/src/components/generated/`.

---

## Part B – Integration & Mini Design System
- **Generated Components:** `BoardHeader.tsx`, `EventFilterBar.tsx`, `EventCardGrid.tsx` in `client/src/components/generated/`, wired to real `/api/events` state in `App.tsx` (no server code modified).
- **Design Tokens:** `client/src/styles/tokens.css` defines 1 primary colour (`#3730a3`), 1 accent (`#0f766e`), neutral greys (`#ffffff`–`#0f172a`), 2 heading sizes (`1.875rem`, `1.25rem`), 1 body size (`0.9375rem`), and a spacing scale (`--space-1` to `--space-8`).
- **Rule Added to `CLAUDE.md`:** *"Use only the tokens in `styles/tokens.css` for colours and spacing."*

---

## Part C – Responsive (375 px) & Accessibility Audit (Top 5 Fixes)

| # | Issue Found | Fix Applied |
|---|---|---|
| 1 | `.event-actions` buttons overflowed horizontally at `375px` width | Added `flex-wrap: wrap` and responsive padding/grid stacking (`@media (max-width: 640px)`) in `App.css` |
| 2 | Missing visible keyboard focus ring on buttons and toggle pills | Added global `:focus-visible` outline (`3px solid var(--color-primary)`) and skip-to-content link |
| 3 | Low contrast on secondary metadata (`#64748b` on `#f8fafc` ~4.35:1) | Switched metadata/label colours to `--color-neutral-600` (`#475569`, >7:1 contrast) |
| 4 | Modal did not move focus into dialog on open | Focused the `Close` button via `useRef` when `EventDetailModal` opens; `Escape` and backdrop close verified |
| 5 | Missing explicit `aria-required` and `progressbar` semantics | Added `aria-required="true"` to required form fields in `EventForm` and `role="progressbar"` with `aria-valuenow/min/max` on seat meters |

---

## PR Checklist (`feat/ui-event-board`)
- [x] Main flow (create, filter/search, RSVP, view details, edit, delete) works end-to-end with real Express + SQLite API
- [x] Design tokens in `client/src/styles/tokens.css` + rule in `CLAUDE.md`
- [x] Works at `375px` mobile width without horizontal scroll
- [x] Keyboard `Tab` navigation & visible focus states verified
- [x] All inputs have `<label>` and `aria-required` where applicable
- [x] Unit, API, and Playwright E2E tests pass

## MVP Demo Script (3 minutes)
1. **User & Problem:** University students and club organizers struggle with scattered event announcements across chat groups, so Campus Event Board centralizes event discovery and seat RSVP in one place.
2. **Live Main Flow:** Create a new event (`Hội thảo AI & Robotics`), filter by category/search, RSVP to increment the live seat counter, open the detail modal, edit or delete the event — all persisted in SQLite.
3. **What's Next:** Capture class feedback as GitHub issues labelled `mvp-feedback` and prioritize organizer authentication and `.ics` calendar export.

## Exit Ticket
- **Better than coding agent:** Rapidly exploring two distinct visual layouts and colour/spacing hierarchies in one shot.
- **Worse than coding agent:** Generated mock data and disconnected handlers instead of respecting existing TypeScript types, API contracts, and Playwright locators.
