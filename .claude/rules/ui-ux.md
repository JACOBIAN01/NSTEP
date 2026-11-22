# UI/UX Engineering Rules

## Purpose

These rules define the visual and interaction standards for the Student Slot Booking System.

The interface should feel professional, academic, technical, trustworthy, and production-ready.

---

## 1. Design Principles

Prioritize:

1. Clarity
2. Consistency
3. Usability
4. Accessibility
5. Visual hierarchy
6. Responsive behavior
7. Subtle visual polish

Do not sacrifice usability for visual effects.

---

## 2. Visual Identity

The application should feel:

- Academic
- Professional
- Technical
- Mature
- Trustworthy
- Clean

Avoid designs that feel:

- Playful
- Gaming-oriented
- Futuristic
- Overly decorative
- AI-generated
- Marketing-heavy

The delivered treatment takes its cues from Apple's design language, which is a form of restraint rather than a style: platform typography, generous whitespace, grouped inset lists, hairline separators, faint elevation, and fast subtle motion. That is compatible with "academic and mature" — it is the same instinct. It is emphatically **not** glassmorphism, gradient hero blocks, or animated decoration, all of which would land squarely in the "avoid" list above.

---

## 3. Color System

Every colour is a **token**, declared once in `client/src/index.css` under `@theme` and used as a Tailwind utility. Never write a hex literal in a component — `client/src` contains none, and it should stay that way.

| Token | Value | Use |
|---|---|---|
| `canvas` | `#F5F9FC` | The page ground, set on `body` |
| `surface` | `#FFFFFF` | Cards, the app bar, inputs |
| `surface-subtle` | `#EAF2F8` | Table headers, chips, active nav, hover fills |
| `border` | `#D9E2EC` | Default hairline |
| `border-strong` | `#C3D0DD` | Hover state on a bordered control |
| `ink` | `#172B4D` | Primary text |
| `ink-muted` | `#5B6B7A` | Secondary text, labels, metadata |
| `brand` | `#174473` | Primary action, active nav |
| `brand-hover` | `#2B78BC` | Primary hover, focus rings |

Semantic pairs — a readable foreground plus a tint for fills:

| Token | Value | Paired tint |
|---|---|---|
| `success` | `#15803D` | `success-soft` `#E8F5ED` |
| `warning` | `#B45309` | `warning-soft` `#FDF3E7` |
| `danger` | `#B3261E` | `danger-soft` `#FDECEA` |

The brand navy is the product's only visual identity — reserve it for the single primary action on a screen and the active navigation state. If it appears everywhere, it signals nothing.

Light mode only. There are no dark-mode tokens, and adding them is a deliberate decision, not a default.

Do not introduce unrelated dominant colors, and do not add a token for a one-off shade — reuse the nearest existing one.

---

## 4. Typography

The typeface is the platform's own — SF on Apple devices, with a real fallback chain elsewhere — set through the `--font-sans` token. `body` carries subpixel antialiasing, which is most of what makes text read as crafted rather than default.

Two display sizes are tokenised, both with tightened tracking, because letter-spacing is what stops large text looking merely big:

| Token | Size | Tracking | Use |
|---|---|---|---|
| `text-display` | 28px | -0.021em | Page title, via `PageHeader` |
| `text-title` | 20px | -0.014em | Dialog and section titles |

Everything below that uses Tailwind's default scale — `text-sm` for body and controls, `text-xs` for metadata.

The hierarchy is carried by **size, weight and colour together**, not size alone:

| Level | Pattern |
|---|---|
| Page title | `text-display font-semibold text-ink` |
| Section title | `text-sm font-semibold text-ink-muted` |
| Body | `text-sm text-ink` |
| Emphasis in a row | `font-medium text-ink` |
| Metadata | `text-xs text-ink-muted` |

Use `font-medium` and `font-semibold` only. Avoid `font-bold` and above — at these sizes it reads as shouting.

---

## 5. Spacing

Spacing is Tailwind's default 4px scale. The rhythm actually in use:

| Context | Pattern |
|---|---|
| Page container | `px-4 py-8 sm:px-6` |
| Below the page header | `mb-6` (built into `PageHeader`) |
| Between major sections | `space-y-8` |
| Between form fields | `space-y-4` / `space-y-5` |
| Card padding | `p-5` (`Card`), `p-6` for dialogs |
| List row | `px-4 py-3.5` |
| Table cell | `px-4 py-3` |
| Inline gap between controls | `gap-2` |

Prefer these over inventing a new value. Spacing should communicate hierarchy — a larger gap means a weaker relationship — so avoid both excessive whitespace and overcrowded layouts.

---

## 6. Layout

`AppShell` renders the chrome only — a sticky, translucent, blurred bar over a `border-border` hairline. Each page owns its own `<main>` container, because the right width depends on how dense the screen is:

| Screen | Container |
|---|---|
| Login | `max-w-sm`, vertically centred |
| Book a Slot, My Bookings | `max-w-3xl` |
| Admin Sessions | `max-w-5xl` |
| Admin Slot Grid | `max-w-6xl` |
| App bar contents | `max-w-6xl` |

Width tracks density. A date-by-hour table in a narrow centred column was the worst readability problem this app had — do not put a wide table back into one. Centred layouts are for focused single tasks (login), not for data.

---

## 7. Cards

Cards should be used to group related information.

Good use cases:

* Slot summary
* Booking capacity for a slot
* Slot release status
* Admin slot-release summary

Use the `Card` component rather than rebuilding the surface: `rounded-card border border-border bg-surface shadow-card`, with `p-5` padding.

Pass `padded={false}` when the card wraps a full-bleed list or table, and add `overflow-hidden` so rows clip to the rounded corner.

Cards should remain visually lightweight — one hairline, one faint shadow, clear internal spacing. Avoid nesting a card inside a card; use a `rounded-control bg-canvas` block for a grouped region instead (as the per-day hour editor does).

---

## 8. Borders and Shadows

Structure comes from hairline borders. Elevation is a deliberate, three-step scale — depth should be felt, not seen:

| Token | Use |
|---|---|
| `shadow-card` | Resting surfaces: cards, buttons |
| `shadow-raised` | Something lifted above the page |
| `shadow-overlay` | Modal dialogs only |

Every one is faint and tinted with the ink colour rather than pure black, so shadows read as depth rather than dirt.

Do not exceed `shadow-overlay`, and never use a shadow decoratively — no glows, no coloured shadows, no elevation on something that isn't lifted. Visual hierarchy still comes primarily from spacing, typography and colour; shadow only separates a surface from what is behind it.

---

## 9. Border Radius

Two tokens, used consistently:

| Token | Value | Use |
|---|---|---|
| `rounded-control` | 8px | Buttons, inputs, inline alerts, grouped blocks |
| `rounded-card` | 14px | Cards, dialogs, empty states |

`rounded-full` is reserved for genuinely pill-shaped elements: status badges and the removable hour-block chips. Never a pill-shaped card or a fully rounded container.

Do not introduce a third radius. If something needs a different corner, it probably needs to be one of these two.

---

## 10. Buttons

Use the `Button` component. It carries four variants and three sizes:

| Variant | Use |
|---|---|
| `primary` | The one main action on a screen. Brand fill. |
| `secondary` | Subordinate actions. Bordered, on `surface`. |
| `destructive` | Deletions and other irreversible actions. |
| `ghost` | Low-emphasis actions: table row actions, Log Out. |

Sizes are `sm`, `md` (default) and `lg`.

At most one `primary` button should be visible per screen region. If two actions compete for primary, one of them isn't primary.

Every button gets a visible focus ring, a hover state, a 2% press scale, and a disabled state. **`loading` implies `disabled`** — a slow request must not be double-submitted. Pass `loadingLabel` to say what is happening ("Booking...", "Removing..."), which is more useful than a spinner alone.

Avoid icon-only buttons where the action isn't obvious; where one is unavoidable, it must carry an `aria-label` (as the hour-block chip's remove control does).

---

## 11. Forms

Use the `Field` component for text inputs. It renders a visible label, wires `htmlFor`/`id` (generating an id when none is given), and handles the description, error and focus states.

`Field` points `aria-describedby` at the description and the error together, so a screen reader gets the hint *and* the failure rather than one replacing the other, and sets `aria-invalid` when errored.

Do not use placeholder text as the only label. Add `autoComplete` on credential inputs.

Form failures render as an inline alert with `role="alert"`; successes as `role="status"`. Both use the `*-soft` tint with matching text: `rounded-control bg-danger-soft px-4 py-3 text-sm text-danger`.

---

## 12. Navigation

Navigation should make the application's structure immediately understandable.

Recommended structure:

```text
Student
├── Book a Slot
└── My Bookings

Admin
├── Release/Manage Slots
├── Sessions
├── Coverage
└── Marks
```

Both roles use `AppShell`, configured by `StudentShell` and `AdminShell`. Never mix student and admin navigation in one shell — the two are separate products that happen to share a token layer.

The active page is a filled pill: `bg-surface-subtle font-semibold text-brand`. Weight and background both change, so the current page is legible without relying on colour.

The bar shows who is signed in — the username for a student (from `GET /auth/me`, already fetched by the route guard), and the admin's own name for an admin (from `GET /admin/me`, sourced from the Admin sheet's Name column and carried in the JWT — see `backend.md` rule 6). It hides below `sm` to protect the nav links.

Avoid unnecessary navigation **depth** — there is no third level, and nothing is reached only through a submenu. Breadth is a weaker constraint: the admin has three links because Coverage answers a question neither of the others can (who has *not* booked, which a list of bookings cannot show). Marks is the fourth, for the same reason: how marks are *spread* — per mentor, per day, and across Mid-Point and Final together — is not answerable from Sessions or Coverage, which list students and states rather than score distributions. The bar's links wrap on a narrow screen rather than overflowing it. Add a fifth only for a question that is genuinely unanswerable from the existing pages, not for a different view of the same data.

---

## 13. Dashboard

The student view should answer important questions quickly:

* Who am I?
* Which slots are currently open for booking?
* Have I already booked a slot in the currently open release?
* Is my slot confirmed, and for when?

Do not overload the view with secondary information.

---

## 14. Booking Flow

The student booking view should clearly communicate:

```text
Open Slots (date + hour)
      ↓
Capacity & Status (OPEN / FULL)
      ↓
Book Action
      ↓
Confirmation
      ↓
My Bookings
```

The most important information should appear first.

---

## 15. Status Indicators

Use the `Badge` component. Its tones map to the states the app actually has:

| Tone | Label used | Where |
|---|---|---|
| `open` | Open | Slot is open and under capacity |
| `full` | Full | Slot is at the 4-student cap |
| `closed` | Closed / Unavailable | Admin has closed it, its start time has passed, or the student already booked elsewhere in the release |
| `booked` | Booked / Confirmed | The student's own booking |
| `danger` | — | Available for error states |

**The label always carries the meaning; colour only reinforces it.** This is non-negotiable — never ship a status conveyed by colour alone, and never reduce a badge to a bare coloured dot.

The student's slot states (`open`, `full`, `closed`, `bookedByMe`, `blockedByOtherBooking`, `alreadyEvaluated`) come from the API and map to tones in `statusFor`. Keep that mapping in one function per page rather than inline in JSX.

The admin views add a second, time-derived status, mapped onto the same five tones rather than new ones:

| Status | Tone | Label | Where |
|---|---|---|---|
| `ongoing` | `open` | Ongoing | The session, or the student, being examined now |
| `next` | `full` | Next | The single earliest not-yet-started one |
| `scheduled` | `closed` (list) / `booked` (roster) | Scheduled | Anything further out |
| `done` | `closed` | Done | Finished, with nothing outstanding |
| `unmarked` | `danger` | Marks pending | Finished, but marks are still missing |

Red is reserved for the one state that is *actionable*. Colouring every past session red would leave the list mostly red within a week, at which point red distinguishes nothing. `scheduled` and `done` deliberately share a tone in the list: the word and the row tint separate them, and it is the word that carries the meaning.

On the sessions list, once a session has started (`ongoing`, `done`, `unmarked`) the occupancy badge gives way to a `closed` "Closed" badge — the slot no longer takes bookings — with the count kept as plain text.

On the sessions list, each student in a finished session also carries a text suffix — Present, Absent or Marks pending — judged against that session's own evaluation, so the state is never colour alone.

`unmarked` exists only on the sessions list, never on the roster — the roster *is* the marking screen, so flagging a student there would restate what the admin is already looking at.

These statuses come from `client/src/lib/sessionStatus.js`, which delegates its instant comparison to `vivaCountdown.js` rather than repeating it. The tone and class maps stay page-local, one table per page.

`VivaBar`'s countdown pill is the one status indicator that is not a `Badge`, because it is chrome rather than a row's state: `warning` while counting down, `success` while the window is open, and absent entirely otherwise. It obeys the same rule — the text says what is happening, the colour only reinforces it. Note the wording never claims a viva has *begun*, only that the window is open: the schedule is derived from booking order and real vivas overrun, so the app cannot know when an examiner actually calls someone.

---

## 16. Data Visualization

Only visualize information when visualization improves understanding.

For example:

* Slot occupancy across a date range
* Slot release history

The one chart in the app is the Marks tab's distribution: student counts per 10-mark range as bars, with a smooth monotone curve through their tops. It is a hand-built SVG (geometry in `lib/distributionChart.js`, no charting library), coloured from tokens, carries its own title so a copied image explains itself, and has a visually hidden table of the same counts. Copy image / Download PNG (`lib/chartExport.js`) inline the computed styles before rasterising, because a pasted image cannot see Tailwind classes.

Do not add charts merely to make the dashboard look sophisticated.

Simple data should remain simple.

---

## 17. Tables

Use tables for structured information where comparison is important.

Examples:

* Students
* Slots
* Sessions

The established pattern is a table inside `<Card padded={false} className="overflow-hidden">`:

* Header: `border-b border-border bg-surface-subtle/60`, cells `px-4 py-3 font-medium text-ink-muted`
* Body: `divide-y divide-border`, cells `px-4 py-3`
* Row hover: `transition duration-200 ease-smooth hover:bg-surface-subtle/40`
* Row actions right-aligned in the last column, as `ghost` buttons
* `whitespace-nowrap` on cells that must not wrap (dates, times, usernames)

**Wrap every table in its own `overflow-x-auto` container.** A narrow viewport must scroll the table, never the page.

Tables always need an empty state and a loading state — use `EmptyState` and a skeleton, never a bare blank region.

Where a list is a set of related rows rather than a comparison grid, prefer a grouped inset list (a `divide-y` `<ul>` inside a `Card`) over a table. The student booking view uses this deliberately: it reads as a set of choices, not a spreadsheet.

---

## 18. Timeline

The bookings timeline (admin view) should make booking activity easy to understand.

A timeline item may show:

```text
Student Name
Slot Date & Hour
Booked At
Status
```

The timeline should visually communicate chronological order.

Historical information should appear stable and trustworthy.

---

## 19. Booking Presentation

Booking information should prioritize what admin/student need to verify a reservation.

Display relevant information such as:

* Student name
* Slot date and hour
* Booked-at timestamp
* Status (confirmed / full / closed)

Avoid overwhelming users with unnecessary internal fields (e.g. raw MongoDB ids, sync-failure metadata).

---

## 20. Code Presentation

Not applicable to this project — there is no code-display feature in the Student Slot Booking System. Retained as a placeholder heading for structural consistency with the wider rules set; skip this section.

---

## 21. Loading States

Every asynchronous section should communicate that data is loading.

Use a skeleton from `PageSkeletons` for a whole view. It matches the page's width and layout, so content arrives without the page jumping. Build new ones from `PageSkeleton` and `Skeleton`, with a label naming what is loading:

```text
Loading slots...
Loading your bookings...
Checking session...
```

`PageSkeleton` carries `role="status"` and hides its placeholder shapes from assistive technology, so the label is what gets announced. The pulse stops under `prefers-reduced-motion`.

For an action rather than a view, use the button's own `loading` state with a `loadingLabel` — "Booking...", "Releasing...", "Removing..." — which keeps the feedback where the click happened.

Avoid full-screen loaders. Never leave an async region with no indication at all.

---

## 22. Empty States

Never leave important areas blank without explanation. Use `EmptyState`, which takes a `title`, a `description` and an optional `action`.

The title says what is missing; the description says what happens next:

| Title | Description |
|---|---|
| No slots are open yet | Check back once your administrator releases the next set of slots. |
| You haven't booked a slot yet | Open Book a Slot to choose from the currently released slots. |
| No bookings yet | Sessions appear here as soon as students claim released slots. |

A title with no next step is a dead end — always answer "so what do I do now?" where an answer exists.

---

## 23. Error States

Errors should be clear, concise, actionable and non-technical.

Render them as an inline alert, not a modal:

```text
rounded-control bg-danger-soft px-4 py-3 text-sm text-danger
```

Always set `role="alert"` so it is announced. Successes use the same shape with `bg-success-soft text-success` and `role="status"`.

Place the alert where the failure happened. In particular, **a dialog must report its own failures inside itself** — a page-level message sits behind the backdrop and cannot be read.

Do not expose backend stack traces or raw API errors. Note that the API's error envelope is already user-facing prose (`error.message`), so surfacing it directly is correct; the fallback when a response carries no message is the generic "Request failed."

---

## 24. Accessibility

Follow accessible interaction patterns.

Ensure:

* Semantic HTML
* Keyboard navigation
* Visible focus states
* Accessible labels
* Sufficient color contrast
* Meaningful button names
* Accessible form controls

Do not communicate important information through color alone.

---

## 25. Responsive Design

The application must work on:

* Desktop
* Laptop
* Tablet

Desktop is the primary target.

Layouts should adapt gracefully rather than simply shrinking.

Avoid horizontal overflow where possible.

Tables and data-heavy interfaces should have intentional responsive behavior.

---

## 26. Animation

Motion is feedback, never decoration. One duration and one curve, so every transition in the app feels like the same system:

```text
transition duration-200 ease-smooth
```

`--ease-smooth` is `cubic-bezier(0.32, 0.72, 0, 1)` — a fast start that settles, which reads as responsive rather than floaty.

Appropriate uses: hover and focus transitions, the 2% press scale on buttons, row hover fills, loading indicators, a slot card moving between states.

Avoid parallax, particle effects, animated gradients, page transitions, entrance animations on load, and anything that moves without being provoked by the user.

**`prefers-reduced-motion: reduce` is honoured globally** in `index.css`, which collapses all transitions and animations. Never bypass it with an inline style or a JS-driven animation that ignores the query.

---

## 27. Modals

Reserve modals for confirming an irreversible action. The only one in the app is the slot-deletion confirmation, which is the right bar: it destroys bookings.

The pattern:

* Backdrop `fixed inset-0 z-20 bg-ink/30 backdrop-blur-sm`
* Panel `rounded-card border border-border bg-surface p-6 shadow-overlay`
* `role="dialog"`, `aria-modal="true"`, `aria-labelledby` pointing at the title
* `Escape` closes it
* `autoFocus` on the confirming action
* The confirmation must **name what it will destroy** and how much of it, before it happens
* Its errors render inside the panel (see rule 23)

Avoid modals for information that can live on the page. Do not nest dialogs. Do not use a modal for a routine confirmation — a booking does not need one.

---

## 28. Notifications

Notifications should communicate meaningful events.

Examples:

```text
Slot booked successfully.

Slot updated successfully.

Unable to synchronize booking log.
```

Avoid excessive notifications.

Do not notify users for every minor UI event.

---

## 29. Icons

Use icons consistently.

Icons should support meaning rather than replace important text.

Avoid:

* Random icon styles
* Excessive icons
* Decorative icons with no purpose

Icon-only controls must provide an accessible label.

---

## 30. Microcopy

Use concise, professional language.

Prefer:

```text
Book Slot
View My Bookings
View Sessions
Not Booked
```

Avoid:

```text
Let's Get Started!!!
Click Here!!!
Awesome!!!
```

The interface should feel like a professional, trustworthy student booking platform.

---

## 31. Responsive Navigation

On smaller screens:

* Navigation should remain accessible.
* Content should remain readable.
* Important actions should remain reachable.
* Tables should not become unusable.

Do not simply hide important functionality on smaller screens.

---

## 32. Performance and UX

Avoid unnecessary visual complexity that impacts performance.

Do not introduce:

* Heavy animation libraries
* Large UI frameworks
* Large visual assets
* Unnecessary client-side processing

Prefer lightweight solutions using the existing stack.

---

## 33. Consistency Rule

Before building any UI element, check the component inventory in rule 36. Nine components cover almost everything this app needs.

Prefer extending an existing component (a new `Button` variant, a new `Badge` tone) over creating a visually similar sibling. Two components that look alike will drift apart.

Shared formatting belongs in `client/src/lib/format.js`, not re-derived per page — it holds the one distinction that is easy to get wrong: slot **dates** render in UTC because they are IST calendar strings, while `bookedAt` **instants** convert to IST.

The application should feel like one coherent product.

---

## 34. Design Decision Rule

When choosing between two visually valid approaches, prefer the one that:

1. Communicates information faster.
2. Requires less user interaction.
3. Has clearer hierarchy.
4. Matches existing UI patterns.
5. Is easier to maintain.
6. Looks professional without unnecessary decoration.

---

## 35. UI/UX Completion Checklist

Before completing a UI/UX task, verify:

* The interface matches the product requirements.
* **No hex literal was added** — `grep -rF '[#' client/src` returns nothing.
* An existing component was reused rather than a similar new one created (rule 36).
* Typography uses the documented levels; no `font-bold` or heavier.
* Spacing uses the documented rhythm.
* Colours come from tokens, and `brand` is still reserved for the primary action.
* Radii are `rounded-control` or `rounded-card`; pills only for badges and chips.
* Elevation does not exceed `shadow-overlay`.
* Motion is `duration-200 ease-smooth`, and reduced-motion is not bypassed.
* Loading states exist where required, with a label naming what is loading.
* Empty states exist where required, and say what to do next.
* Error states exist, use `role="alert"`, and appear where the failure happened.
* Status is conveyed by text as well as colour.
* Interactive elements are keyboard reachable with a visible focus ring.
* Tables scroll inside their own container, not the page.
* Responsive behaviour is reasonable at tablet width.
* `npm run build` and `npm run lint` both pass in `client/`.
* The interface remains professional and easy to understand.

---

## 36. Component Inventory

Everything lives in `client/src/components/`. Check here first.

| Component | Purpose | Notes |
|---|---|---|
| `Button` | All actions | 4 variants, 3 sizes; `loading` implies `disabled` |
| `Badge` | Status | 5 tones; label always carries the meaning |
| `Card` | Grouping surface | `padded={false}` for full-bleed lists and tables |
| `Field` | Text input | Label, description, error, generated id |
| `PageHeader` | Page title | Title, optional description and actions; owns its `mb-6` |
| `EmptyState` | Nothing to show | Title, description, optional action |
| `Skeleton` / `PageSkeleton` | Loading placeholders | `PageSkeleton` holds the page width, `role="status"`, labelled |
| `PageSkeletons` | One skeleton per page layout | Check here before composing a new one |
| `AppShell` | Application chrome | Sticky translucent bar; renders no content container. Takes an optional `banner` node, rendered before the identity and never hidden |
| `StudentShell` / `AdminShell` | Role configuration of `AppShell` | Links, identity, logout |
| `RequireStudent` / `RequireAdmin` | Route guard | Checks `/auth/me`, renders the matching shell, redirects otherwise |
| `EvaluationCard` | One evaluation's marks | Criterion rows and total, or an unevaluated state |
| `StudentProfileView` | A student's directory record | Shared by the student's own profile and the admin's view of it |
| `StudentBookingsProvider` | Fetches `/bookings/me` once per shell | Its context and hook live in `lib/studentBookings.js`, so the component file exports only a component |
| `VivaBar` | The app bar's viva countdown | Renders only while counting down or while the window is open |
| `SeatsLeftPill` | The app bar's "N of 295 seats left" | Renders only once an admin sets a seat total; warning tone at zero |
| `buttonStyles.buttonClassName` | Button look for a `Link` | Use instead of nesting a `Button` inside a `Link` |

Two page-local components are deliberately **not** shared, because there is exactly one use of each: `HourBlockEditor` and `ConfirmDeleteDialog`, both in `AdminSlotGrid.jsx`. Promote them only if a second real use appears — not speculatively.

---

## 37. Token Reference

All tokens are declared in `client/src/index.css` under `@theme`. Tailwind generates the utilities, so a token name is directly usable (`bg-canvas`, `text-ink-muted`, `rounded-card`, `shadow-overlay`, `ease-smooth`).

| Namespace | Tokens |
|---|---|
| Colour | `canvas`, `surface`, `surface-subtle`, `border`, `border-strong`, `ink`, `ink-muted`, `brand`, `brand-hover`, `success`, `success-soft`, `warning`, `warning-soft`, `danger`, `danger-soft` |
| Type | `text-display`, `text-title` |
| Radius | `rounded-control`, `rounded-card` |
| Elevation | `shadow-card`, `shadow-raised`, `shadow-overlay` |
| Motion | `ease-smooth` |
| Font | `--font-sans` |

Tailwind tree-shakes unused theme variables, so a token that no utility references will not appear in the built stylesheet. That is expected — it does not mean the token is broken.

To change the theme, edit these values. Because no component holds a literal colour, that is the whole job.
