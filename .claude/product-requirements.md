# Product Requirements

## Business rules (fixed scope)
1. Students log in with credentials ADMIN creates/provides — no self-signup.
2. After login, students see available slots and can book one.
3. Bookable days: Saturday and Sunday only, starting 12 September 2025.
4. Slots released in phases: admin opens the next 4 weekends first, then opens further weekends later (rolling, admin-controlled).
5. Each slot is exactly 1 hour long.
6. Admin controls which slots (date + hour) are open/visible to students — nothing is bookable unless admin explicitly enabled it.
7. Booking logic: empty slot → becomes active with that student; under-capacity slot → student joins it (no new slot created); hard cap of 5 students/slot; full slot shows FULL/blocked.
8. Timezone: IST (Asia/Kolkata) for all slot times.
9. Slot hours are configurable by admin, not hardcoded (admin defines the hour-block template).
10. Admin gets a minimal UI: open/close slots, view bookings — not a manually-edited file.

## Data store decisions
- Student credentials: Google Sheet, read live via Sheets API on every login. No MongoDB cache.
- Slots / bookings / admin config: MongoDB, chosen for atomic-write safety under 100+ concurrent bookings.
- Booking → Sheets sync: real-time from the user's perspective, implemented as async/best-effort so Sheets never blocks or loses a booking.
- Auth: predefined username/password per student (no OTP, no self-signup); admin uses a single env-var password.
- Deployment: Vercel (serverless) — rules out any locally-persisted file store.
- Concurrency target: 100+ simultaneous students at slot-release moments.

See [architecture.md](../docs/architecture.md), [data-model.md](../docs/data-model.md), and [ADR 0001](../docs/architecture-decision-record/0001-mongodb-and-google-sheets-hybrid-datastore.md) for the implementation of these decisions.
