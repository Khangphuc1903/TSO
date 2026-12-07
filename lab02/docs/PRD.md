# Product Requirements Document (PRD) v1 – Campus Event Board

## 1. Overview
**Campus Event Board** is a lightweight web application for university students and club organizers to publish, browse, update, and manage campus events in one central place.

- **Target Users:**
  - **Organizer:** Student or club lead who creates, edits, and deletes event listings.
  - **Student:** Any student browsing upcoming events by category or date.
- **Timeline:** 7 weeks of part-time team work (4–5 members).
- **M1 Scope (Lab 02):** Working full-stack scaffold with complete CRUD for the core `Event` entity.

---

## 2. User Stories (MoSCoW Prioritization)

### Must Have (M1 – M2 Core)

#### US-01: Create a Campus Event (Must)
> As an **Organizer**, I want to create a new event with a title, date/time, location, category, capacity, and optional description so that students can discover it on the board.

**Acceptance Criteria:**
- **AC-01.1:** Given I am on the Event Board page and fill in a valid title (`"AI Workshop"`), future/valid date, location (`"Room B204"`), category (`"Workshop"`), and capacity (`50`), when I click **Create Event**, then a `POST /api/events` request returns HTTP `201`, the new event appears at the top of the event list, and it persists after a page reload.
- **AC-01.2:** Given the `title` field is empty or whitespace-only, when I submit the create form, then I see the inline error `"Title is required"` and no `POST /api/events` request is sent.
- **AC-01.3:** Given an invalid payload is sent to `POST /api/events` (e.g., missing `location` or `capacity <= 0`), when the server validates the request with `zod`, then it responds with HTTP `400` and JSON `{ "error": "..." }`.

#### US-02: View & Browse Event List (Must)
> As a **Student**, I want to view all scheduled events sorted by event date so that I can see what is happening on campus.

**Acceptance Criteria:**
- **AC-02.1:** Given 20 events exist in the SQLite database, when I open the home page, then `GET /api/events` returns HTTP `200` and all 20 events render in `< 1 s` on localhost showing title, category badge, date/time, location, and capacity.
- **AC-02.2:** Given 0 events exist in the database, when I open the home page, then I see an empty state message `"No events yet. Create the first event!"`.

#### US-03: View Event Details (Must)
> As a **Student**, I want to inspect a single event's full details (including description) so that I know what the event covers before attending.

**Acceptance Criteria:**
- **AC-03.1:** Given an event with `id = 1` exists, when `GET /api/events/1` is requested (or the user clicks the event card), then the API returns HTTP `200` with the full event object including `description`, `createdAt`, and `updatedAt`.
- **AC-03.2:** Given no event exists with `id = 9999`, when `GET /api/events/9999` is requested, then the API returns HTTP `404` with `{ "error": "Event not found" }`.

#### US-04: Edit an Existing Event (Must)
> As an **Organizer**, I want to update an event's title, date/time, location, category, capacity, or description so that students always see accurate information when plans change.

**Acceptance Criteria:**
- **AC-04.1:** Given an event exists in the list, when I click **Edit**, change the location to `"Auditorium A"`, and click **Save Changes**, then `PUT /api/events/:id` returns HTTP `200`, the updated location is shown immediately, and it persists after a page reload.
- **AC-04.2:** Given I am editing an event and clear the `title` field, when I click **Save Changes**, then I see `"Title is required"` and the database record remains unchanged.

#### US-05: Delete an Event (Must)
> As an **Organizer**, I want to delete a cancelled or mistaken event so that outdated listings do not confuse students.

**Acceptance Criteria:**
- **AC-05.1:** Given an event exists on the board, when I click **Delete** and confirm in the confirmation prompt, then `DELETE /api/events/:id` returns HTTP `200` (or `204`), the event disappears from the list, and `GET /api/events/:id` subsequently returns HTTP `404`.
- **AC-05.2:** Given I click **Delete** and click **Cancel** in the confirmation prompt, then no `DELETE` request is sent and the event remains in the list and database.

---

### Should Have (Later Milestones)
- **US-06 (Should):** Filter events by category (`Workshop`, `Seminar`, `Social`, `Club`) and search by keyword in title/location.
- **US-07 (Should):** Student RSVP / seat counter (increment/decrement `registeredCount` up to `capacity`).

### Could Have
- **US-08 (Could):** Export event details to `.ics` calendar file.
- **US-09 (Could):** Organizer authentication with campus email login.

### Won't Have (This Semester)
- **US-10 (Won't):** Paid ticketing or payment gateway integration.
- **US-11 (Won't):** Native mobile apps (iOS / Android).

---

## 3. Out of Scope
The following are explicitly **out of scope** for this project to keep it achievable in 7 weeks:
- User payments, paid tickets, or refunds.
- Real-time chat or comment threads on events.
- Email/SMS/push notifications.
- Multi-campus or multi-tenant organization billing.
- Native mobile applications.
