# 0001 - MongoDB and Google Sheets Hybrid Datastore

Status: Accepted

## Context
The original brief specified a single Excel (.xlsx) file as the datastore. Two constraints made that unworkable:
- Deployment target is Vercel (serverless) — there is no persistent local filesystem, so a local .xlsx file cannot survive across function invocations or redeploys.
- Expected concurrency is 100+ students booking at once — enforcing the 5-student-per-slot cap correctly requires atomic writes, which a flat file (or the Google Sheets API) cannot safely provide at that scale.

## Decision
Split storage by entity rather than mirroring everything into both stores:
- **Student credentials** live in a Google Sheet, read live via the Sheets API on every login (admin manages students by editing the sheet directly — no separate admin UI needed for student CRUD).
- **Slots, bookings, and admin config/release log** live in MongoDB. A `findOneAndUpdate` with a `bookedCount < 5` filter plus `$inc`, wrapped in a transaction with the booking insert, enforces the capacity cap and no-double-booking rule atomically.
- **Bookings are mirrored to a Google Sheet** (`BookingLog` tab) as a best-effort, asynchronous, non-blocking write after the MongoDB transaction commits. MongoDB remains the sole source of truth; a Sheets outage never blocks, slows, or loses a booking (failures are recorded in a `sync_failures` collection and retried by a scheduled job).

## Consequences
- Two systems to operate instead of one, but each is used for what it's actually good at: Sheets for admin-editable low-volume data (credentials), Mongo for high-concurrency transactional data (bookings).
- Google Sheets API read quota becomes the ceiling on login throughput, since credentials are always read live (no cache) per explicit product decision — acceptable given student logins are not expected to spike as sharply as the booking-open moment.
- Requires a MongoDB replica set (standard on Atlas and most managed Mongo) for multi-document transactions.
