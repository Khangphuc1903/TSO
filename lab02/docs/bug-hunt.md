# Bug Hunt Notes – Lab 08

> **Note:** The instructor-provided `Instructor/demos/bug-hunt/` demo app is not included in this repository. To practice the same 5-step debugging workflow (**Reproduce → Isolate → Hypothesise → Fix → Regression test**), we hunted and fixed a real state-synchronization bug in `lab02/client/src/App.tsx`.

---

## Bug 1: Newly Created Event Appears Under Unrelated Active Filter

- **Time spent:** ~12 minutes
- **Status:** Fixed & covered by regression test

### 1. Reproduce
1. Open Campus Event Board (`lab02/client`).
2. Select category filter **`Workshop`**.
3. Fill out the Create Event form with title **`Music Night`** and category **`Social`**, then click **Create Event**.
4. **Expected:** Only `Workshop` events remain visible; `Music Night` (`Social`) does not appear while `Workshop` filter is active.
5. **Actual:** `Music Night` immediately appeared in the `Workshop` list (and in the test, `queryByText('Music Night')` failed).

### 2. Isolate
- Narrowed down to `handleSubmit` in `lab02/client/src/App.tsx:54-68`.

### 3. Hypothesise (Before Fixing)
- **Hypothesis:** `handleSubmit` optimistically prepends `created` with `setEvents((prev) => [created, ...prev])` without checking `categoryFilter` or `searchQuery` or re-fetching from `/api/events`, bypassing server-side filtering and sorting.
- **Also observed:** When updating an event (`editingEvent`), `detailEvent` was not synced if the detail modal held that event.

### 4. Fix
- Updated `handleSubmit` in `lab02/client/src/App.tsx` to re-fetch `await loadEvents({ category: categoryFilter, q: searchQuery })` after `createEvent` / `updateEvent`, and sync `detailEvent` when `detailEvent?.id === updated.id`.

### 5. Regression Test
- Added `lab02/client/src/App.test.tsx` (`does not show a newly created Social event when Workshop filter is active`).
- Confirmed the test **failed** before the fix and **passed** after the fix.

---

## Case Where the Agent's First Guess Was Wrong
- In the first draft of `App.test.tsx`, the agent guessed the category filter `<select>` had an accessible label `/filter by category/i` and a single button matching `/create event/i`. Both queries failed (`Unable to find a label...` and `Found multiple elements...` due to `+ Create Event` in `BoardHeader`). Inspecting `EventFilterBar.tsx` and the rendered DOM isolated the exact accessible names (`Category` inside `role="search"` and `/^create event$/i`).
