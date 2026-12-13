# Booking cancellation and event inventory

PostgreSQL serializes changes to each event with an event row lock. Booking takes that lock before decrementing availability and recording a confirmed booking. Cancellation first looks up the booking and checks ownership, then locks the event followed by the booking, and checks ownership and status again. Seat addition locks the event and adds the same positive integer to both capacity and availability.

Eligibility is checked with PostgreSQL's current clock after the lock is acquired. The final event update also requires an upcoming event. Cancellation timestamps use the start time of the cancellation update statement, which begins after both locks have been acquired.

Cancellation updates the booking and restores availability in one transaction. Duplicate requests see the cancelled status and only one transaction restores seats. The update preserves `total_seats`, `tickets`, `unit_price`, and `total_price`. Cancelled rows stay in user history and continue to protect the related event from deletion.

Seat addition preserves `total_seats - available_seats`. PostgreSQL checks inventory bounds and rejects additions that exceed its integer capacity. A missing event returns `404`, and a started event or overflow returns `409`. Failed transactions roll back before the connection is released.

The PostgreSQL [inventory concurrency suite](../backend/tests/integration/inventory-concurrency.test.ts) covers duplicate cancellation, mixed booking/cancellation/addition transactions, an event rescheduled while requests wait on a database lock, and cancellation timestamps under contention. The existing booking and event repository suites cover overselling, overflow, foreign keys, and rollback.
