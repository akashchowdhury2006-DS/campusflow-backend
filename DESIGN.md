# CampusFlow Design

## Users and Workflows
- Students (Harshil) filter published workshops, bookmark favorites, register for seats, or join the waitlist automatically when full.
- Chapter organizers (Aiden) create events in `DRAFT`, publish when ready, view registrants, and export formula-safe CSV rosters.

## Database Design
- `User`, `Club`, and `ClubMembership` (`OWNER`, `ORGANIZER`, `VOLUNTEER`) allow one student account to attend events and organize for specific clubs.
- `Event` stores `capacity`, `confirmedCount`, and lifecycle status (`DRAFT`, `PUBLISHED`, `CANCELLED`, `COMPLETED`).
- `Bookmark` uses a composite primary key `(userId, eventId)`.
- `Registration` enforces `@@unique([eventId, userId])` and indexes `(eventId, status, registeredAt)` for FIFO waitlist promotion.

## Key Decisions and Assumptions
- `SELECT ... FOR UPDATE` locks the `Event` row inside a PostgreSQL transaction so concurrent bursts never exceed `capacity`, and cancellations promote the earliest `WAITLISTED` row atomically.
- Sign-ups restrict emails to `@vitstudent.ac.in` and store structured registration numbers.
- CSV export prefixes cells starting with `=`, `+`, `-`, or `@` with a single quote to block spreadsheet formula injection.
- Single-campus scope with free events in v1.
