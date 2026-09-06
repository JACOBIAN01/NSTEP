## `.claude/rules/ui-ux.md`

````markdown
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

---

## 3. Color System

Primary:

```text
#174473
````

Accent:

```text
#2B78BC
```

Background:

```text
#FFFFFF
```

Supporting colors:

```text
#EAF2F8
#F5F9FC
#D9E2EC
#172B4D
#5B6B7A
```

Use semantic colors for:

```text
Success
Warning
Error
Information
```

Use colors consistently across the application.

Do not introduce unrelated dominant colors.

---

## 4. Typography

Typography should establish a clear hierarchy.

Use consistent levels for:

```text
Page Title
Section Title
Card Title
Body Text
Secondary Text
Metadata
```

Prioritize readability over decorative typography.

Avoid unnecessarily large headings.

Avoid excessive font-weight variation.

---

## 5. Spacing

Use a consistent spacing system throughout the application.

Maintain predictable spacing between:

* Sections
* Cards
* Form fields
* Buttons
* Headings
* Tables
* Navigation items

Avoid both:

* Excessive whitespace
* Overcrowded layouts

Spacing should communicate hierarchy.

---

## 6. Layout

Prefer:

* Clear content hierarchy
* Stable alignment
* Consistent containers
* Predictable navigation
* Balanced whitespace

The main content area should use available screen space effectively.

Avoid unnecessary centered layouts that make data-heavy screens difficult to use.

---

## 7. Cards

Cards should be used to group related information.

Good use cases:

* Slot summary
* Booking capacity for a slot
* Slot release status
* Admin slot-release summary

Cards should remain visually lightweight.

Prefer:

* Subtle borders
* Small or moderate radius
* Minimal shadows
* Clear internal spacing

Avoid excessive nested cards.

---

## 8. Borders and Shadows

Prefer subtle borders to communicate structure.

Use shadows sparingly.

Avoid:

* Heavy drop shadows
* Strong glowing effects
* Excessive elevation
* Decorative shadows

Visual hierarchy should primarily come from spacing, typography, and borders.

---

## 9. Border Radius

Use consistent corner radii across the application.

Prefer small to moderate radius values.

Avoid:

* Extremely rounded containers
* Pill-shaped cards
* Excessive rounded UI

Pills should primarily be reserved for:

* Status badges
* Small labels
* Compact metadata

---

## 10. Buttons

Buttons should clearly communicate their purpose.

Primary actions should be visually distinct.

Secondary actions should remain visually subordinate.

Destructive actions should use appropriate semantic styling.

Buttons should have:

* Clear labels
* Appropriate size
* Visible hover state
* Disabled state
* Loading state where applicable

Avoid icon-only buttons when the action is not obvious.

---

## 11. Forms

Forms should be simple and predictable.

Each input should have:

* A visible label
* Appropriate placeholder where useful
* Validation feedback
* Clear error state
* Clear focus state

Do not use placeholder text as the only label.

---

## 12. Navigation

Navigation should make the application's structure immediately understandable.

Recommended structure:

```text
Student
├── Book a Slot
└── My Bookings

Admin
├── Slot Template
├── Open/Close Slots
└── Bookings
```

Clearly indicate the current page, and never mix student and admin navigation in the same shell.

Avoid unnecessary navigation depth.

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

Use consistent status indicators.

Supported slot statuses:

```text
Open
Full
Closed
```

Status indicators should be understandable without relying only on color.

Use:

* Text
* Appropriate visual indicator
* Semantic color where useful

---

## 16. Data Visualization

Only visualize information when visualization improves understanding.

For example:

* Slot occupancy across a date range
* Slot release history

Do not add charts merely to make the dashboard look sophisticated.

Simple data should remain simple.

---

## 17. Tables

Use tables for structured information where comparison is important.

Examples:

* Students
* Slots
* Bookings

Tables should have:

* Clear headers
* Consistent alignment
* Readable rows
* Appropriate spacing
* Empty states
* Loading states

Avoid unnecessary visual decoration.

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

Prefer localized loading states.

Examples:

```text
Loading slots...
Loading bookings...
Booking...
Synchronizing booking log...
```

Avoid unnecessary full-screen loaders.

---

## 22. Empty States

Never leave important areas blank without explanation.

Examples:

```text
No slots are open for booking yet.

You haven't booked a slot yet.

No bookings yet for this release.
```

Where appropriate, explain the next action.

---

## 23. Error States

Errors should be:

* Clear
* Concise
* Actionable
* Non-technical

Example:

```text
Unable to load booking data.
Please try again.
```

Do not expose backend stack traces or raw API errors.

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

Use animation only when it improves interaction.

Appropriate:

* Hover transitions
* Focus transitions
* Loading indicators
* Small state transitions
* Sidebar transitions

Avoid:

* Parallax
* Particle effects
* Animated gradients
* Excessive page transitions
* Decorative motion
* Constant movement

Animations should be subtle and fast.

---

## 27. Modals

Use modals for focused actions such as:

* Booking confirmation
* Admin confirming a slot close/change with existing bookings
* Detailed booking information

Avoid using modals for information that can naturally exist on the page.

Do not create deeply nested dialogs.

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
View Bookings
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

When creating a new UI element, first check whether an existing component already solves the same problem.

Prefer extending or reusing an existing component over creating another visually similar component.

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
* Existing design patterns are respected.
* Typography is consistent.
* Spacing is consistent.
* Colors are consistent.
* Loading states exist where required.
* Empty states exist where required.
* Error states exist where required.
* Responsive behavior is reasonable.
* Accessibility has been considered.
* No unnecessary animations were introduced.
* No excessive decorative elements were added.
* The interface remains professional and easy to understand.

```
```
