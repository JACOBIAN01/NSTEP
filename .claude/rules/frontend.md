# Frontend Engineering Rules

## Purpose

These rules define frontend development standards for the Student Slot Booking System.

The frontend is a React + Tailwind CSS SPA (Vite) with two surfaces — the student booking flow and the admin slot-management panel — calling the Express API. It should be clean, maintainable, responsive, accessible, and consistent with the business rules in [CLAUDE.md](../../CLAUDE.md).

---

## 1. Before Changing Frontend Code

Before modifying a component:

1. Inspect the existing component.
2. Check related components and shared UI (`client/src/components/`).
3. Check existing styling patterns (Tailwind conventions already in use).
4. Check existing state management and API usage (`client/src/lib/`).
5. Reuse existing components and utilities where appropriate.

Do not introduce a new pattern when an established project pattern already exists.

---

## 2. Component Design

Components should have clear responsibilities.

Prefer:

```text
SlotList
SlotCard
BookButton
AdminSlotGrid
AdminHourTemplateEditor
AdminBookingsTable
LoginForm
```

Avoid large components that handle API calls, business logic, state management, and rendering all in one file.

Extract logic when the component becomes difficult to understand. Do not split every small piece of JSX into a separate component without a clear benefit.

---

## 3. Reusability

Create reusable components when the same UI or behavior appears multiple times.

Examples:

```text
Button
Modal
Badge          (e.g. OPEN / FULL / CLOSED status)
Card
Table
EmptyState
LoadingState
```

A component should be reusable because there is a real reuse case (e.g. the same status badge appears on both the student slot list and the admin grid), not because it theoretically could be reused.

---

## 4. State Management

Keep state as close as possible to where it is used.

Prefer:

* Local component state for local UI state (e.g. a form field, a modal open/closed)
* Shared state only where genuinely needed (e.g. the authenticated user/role, read once after login and used by route guards)
* Server data (slots, bookings) fetched through a consistent API layer, not duplicated into multiple local states

Do not introduce global state for simple local state. Do not duplicate the same source of truth (e.g. don't keep a separate local copy of `bookedCount` that can drift from what the API returns).

---

## 5. API Communication

Keep API communication separate from presentation logic.

Prefer a consistent structure:

```text
client/src/
  pages/
  components/
  lib/          # api.js (fetch wrapper), authContext
```

Handle Loading, Success, Empty, and Error states explicitly for every API-backed view (slot list, bookings list).

---

## 6. Data Handling

Do not modify server data merely to make it convenient for rendering unless the transformation is clearly required (e.g. grouping slots by date for display is fine; recomputing `bookedCount` client-side is not — always trust the server's value).

Keep data transformations predictable. Avoid deeply nested transformation logic inside JSX — prepare data before rendering.

---

## 7. Forms

Forms (login, admin hour-template editor) should:

* Validate user input
* Display useful validation errors
* Prevent invalid submissions
* Show submission/loading states
* Handle API errors (e.g. `INVALID_CREDENTIALS`, `FULL`, `ALREADY_BOOKED`) with clear messages
* Provide clear success feedback

Do not rely only on frontend validation for business rules (capacity, admin-open state) — the backend is authoritative.

---

## 8. Loading States

Every meaningful asynchronous UI operation should have a loading state.

Examples:

```text
Loading slots...
Booking...
Loading bookings...
Saving slot template...
```

Prefer localized loading indicators (e.g. a spinner on the Book button) over full-page loaders.

---

## 9. Empty States

Empty states should explain what is missing and, where relevant, what happens next.

Examples:

```text
No slots are open for booking yet. Check back once the admin releases the next weekend.

You haven't booked a slot yet.

No bookings yet for this weekend.
```

Avoid blank screens.

---

## 10. Error States

Errors should be understandable to users.

Prefer:

```text
This slot is now full. Please choose another.

Unable to load slots. Please try again.
```

Instead of exposing:

```text
MongoServerError: E11000 duplicate key...
```

Technical details stay in server logs, never the UI.

---

## 11. Accessibility

Use semantic HTML wherever possible: `button`, `nav`, `main`, `header`, `section`, `form`, `label`, `table`.

Interactive elements (book button, admin toggle switches) must be keyboard accessible.

Login inputs must have associated labels. Do not use clickable `div` elements when a `button` is appropriate.

Maintain sufficient visual contrast, especially for the OPEN/FULL/CLOSED status indicators — never convey status by color alone.

---

## 12. Responsive Design

The application should work well on desktop, laptop, and tablet — students may book from a phone-sized tablet browser over a weekend.

Prioritize a clear, usable slot-grid layout that adapts rather than simply shrinking. Avoid fixed dimensions that prevent responsive behavior.

---

## 13. Styling

Use Tailwind consistently.

* Prefer existing utility patterns once established.
* Reuse spacing/typography conventions.
* Avoid arbitrary values when existing design tokens are sufficient.
* Keep class names understandable.

Do not introduce another styling framework without a documented reason.

---

## 14. Visual Consistency

Maintain consistency across typography, spacing, colors, borders, radius, shadows, buttons, forms, tables, cards, and status indicators — see [ui-ux.md](ui-ux.md) for the full visual system.

A new component (e.g. a new admin screen) should look like it belongs to the existing application.

---

## 15. Navigation

Navigation should be predictable and reflect the two distinct roles:

```text
Student
  Login
  Book a Slot
  My Bookings

Admin
  Login
  Slot Template
  Open/Close Slots
  Bookings
```

Clearly indicate the active section. Do not mix student and admin navigation in the same shell.

---

## 16. Tables and Data

Use tables where comparison matters:

* Admin bookings list (student, slot date/hour, booked-at)
* Admin slot grid (date × hour, with capacity and open/closed state)

Tables should have clear headers, readable spacing, appropriate alignment, and useful empty/loading states.

---

## 17. Slot and Booking Views

Slot information should prioritize what a student or admin needs to decide/act:

* Date and hour
* Current capacity (`bookedCount`/5)
* Status: OPEN / FULL / CLOSED (text + color, never color alone)
* Book action (student) or open/close toggle (admin)

Do not build unnecessary detail views beyond what the product needs — this is a booking system, not a full scheduling platform.

---

## 18. Modals and Dialogs

Use a modal only where it genuinely helps focus, e.g.:

* Confirming a booking before it's submitted (optional, keep it lightweight)
* Admin confirming an irreversible action (e.g. closing a slot that already has bookings)

Avoid nesting multiple dialogs. Avoid a modal for things that fit naturally on the page (e.g. the slot list itself).

---

## 19. Animation

Keep animation subtle.

Allowed: hover transitions, button transitions, loading indicators, small state transitions (e.g. a slot card updating from OPEN to FULL).

Avoid: parallax, particle effects, animated gradients, excessive page transitions, decorative motion.

---

## 20. Performance

Avoid unnecessary frontend work.

Consider: unnecessary re-renders on the slot grid, duplicate API requests when polling for capacity updates, excessive client-side computation, unnecessary state updates.

Do not prematurely optimize (e.g. don't add real-time websockets for slot capacity unless polling is demonstrated to be insufficient).

---

## 21. Security

Never trust frontend restrictions as security boundaries.

The frontend may hide the admin nav from a student for usability, but the backend must enforce:

* Authorization (role checks)
* Booking ownership
* Business rules (capacity, admin-open state)
* Data integrity

Never expose JWT secrets, MongoDB connection strings, or Google service-account credentials in frontend code. The JWT itself lives only in an httpOnly cookie, never read or stored by JS.

---

## 22. Frontend Testing

Prioritize testing:

* Login form (valid/invalid credentials)
* Booking flow (success, full, not-open, already-booked)
* Admin slot toggle and template editing
* Error states
* Route guarding (student can't reach admin routes and vice versa)

Do not create tests solely for trivial markup.

---

## 23. Completion Checklist

Before completing a frontend task, verify:

* The requested behavior works.
* Existing behavior remains intact.
* Loading states are handled.
* Error states are handled.
* Empty states are handled where relevant.
* Responsive behavior is reasonable.
* Accessibility has been considered (status not conveyed by color alone).
* Existing UI patterns are followed.
* No unnecessary dependencies were introduced.
* No unrelated UI was changed.
