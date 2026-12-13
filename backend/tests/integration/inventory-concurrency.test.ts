import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePool, getClient, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';
import { cancelBooking, createBooking } from '../../src/repositories/booking.repository';
import { addEventSeats } from '../../src/repositories/event.repository';

const RUN_ID = randomUUID().slice(0, 8);
const EVENT_PREFIX = `EVT-INV-${RUN_ID}-`;

describe('PostgreSQL inventory concurrency', () => {
  let userId: string;

  beforeAll(async () => {
    const database = await query<{ name: string }>('SELECT current_database() AS name');
    if (database.rows[0]?.name !== 'seatflux_test') {
      throw new Error('Inventory concurrency tests require seatflux_test');
    }
    await runMigrations({ migrationsDir: path.resolve(__dirname, '../../database/migrations') });
    const user = await query<{ id: string }>(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id',
      ['Inventory Test', `${RUN_ID}@inventory-concurrency.seatflux.test`, 'unused-by-repository-tests'],
    );
    userId = user.rows[0].id;
  });

  afterAll(async () => {
    try {
      if (userId) {
        await query('DELETE FROM bookings WHERE user_id = $1', [userId]);
        await query('DELETE FROM events WHERE event_code LIKE $1', [`${EVENT_PREFIX}%`]);
        await query('DELETE FROM users WHERE id = $1', [userId]);
      }
    } finally {
      await closePool();
    }
  });

  async function createFixture(suffix: string): Promise<string> {
    const event = await query<{ id: string }>(
      `INSERT INTO events (event_code, name, venue, category, event_date, price, total_seats, available_seats)
       VALUES ($1, 'Inventory test', 'Arena', 'Concert', clock_timestamp() + interval '1 day', 10, 10, 10)
       RETURNING id`,
      [`${EVENT_PREFIX}${suffix}`],
    );
    return event.rows[0].id;
  }

  async function expectInventory(eventId: string, capacity: number, available: number): Promise<void> {
    const result = await query(
      `SELECT total_seats, available_seats, (
         SELECT COALESCE(SUM(tickets), 0)::integer FROM bookings
         WHERE event_id = events.id AND status = 'CONFIRMED'
       ) AS occupied FROM events WHERE id = $1`,
      [eventId],
    );
    expect(result.rows[0]).toEqual({
      total_seats: capacity, available_seats: available, occupied: capacity - available,
    });
  }

  async function waitForBlockedTransactions(blockerPid: number, count: number): Promise<void> {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const waiters = await query<{ count: number }>(
        `WITH RECURSIVE blocked(pid) AS (
           SELECT $1::integer
           UNION
           SELECT activity.pid FROM pg_stat_activity AS activity
           JOIN blocked ON blocked.pid = ANY(pg_blocking_pids(activity.pid))
         ) SELECT (count(*) - 1)::integer AS count FROM blocked`,
        [blockerPid],
      );
      if (waiters.rows[0].count >= count) return;
      await setTimeout(20);
    }
    throw new Error(`Expected ${count} transactions blocked by the event lock`);
  }

  it('restores seats exactly once for concurrent requests to cancel the same booking', async () => {
    const eventId = await createFixture('DUPLICATE');
    const { booking } = await createBooking({ userId, eventId, tickets: 4 });
    const cancel = () => cancelBooking({ userId, bookingId: booking.id });
    const results = await Promise.allSettled([cancel(), cancel()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { statusCode: 409 },
    });
    await expectInventory(eventId, 10, 10);
  });

  it('serializes cancellations of different bookings with a new booking and two additions', async () => {
    const eventId = await createFixture('MIXED');
    const first = await createBooking({ userId, eventId, tickets: 2 });
    const second = await createBooking({ userId, eventId, tickets: 3 });
    const [firstCancellation, secondCancellation, newBooking] = await Promise.all([
      cancelBooking({ userId, bookingId: first.booking.id }),
      cancelBooking({ userId, bookingId: second.booking.id }),
      createBooking({ userId, eventId, tickets: 4 }),
      addEventSeats(eventId, 6),
      addEventSeats(eventId, 9),
    ]);
    expect(firstCancellation.booking.status).toBe('CANCELLED');
    expect(secondCancellation.booking.status).toBe('CANCELLED');
    expect(newBooking.booking.status).toBe('CONFIRMED');
    await expectInventory(eventId, 25, 21);
  });

  it('rejects cancellation and seat addition when a locked event is rescheduled into the past', async () => {
    const eventId = await createFixture('RESCHEDULED');
    const { booking } = await createBooking({ userId, eventId, tickets: 3 });
    const control = await getClient();
    let results: Promise<PromiseSettledResult<unknown>[]> | undefined;
    try {
      await control.query('BEGIN');
      const pid = await control.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      await control.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      results = Promise.allSettled([
        cancelBooking({ userId, bookingId: booking.id }),
        addEventSeats(eventId, 5),
      ]);
      await waitForBlockedTransactions(pid.rows[0].pid, 2);
      await control.query(
        `UPDATE events SET event_date = clock_timestamp() - interval '1 minute' WHERE id = $1`,
        [eventId],
      );
      await control.query('COMMIT');
      expect(await results).toMatchObject([
        { status: 'rejected', reason: { statusCode: 409 } },
        { status: 'rejected', reason: { statusCode: 409 } },
      ]);
      await expectInventory(eventId, 10, 7);
    } finally {
      await control.query('ROLLBACK').finally(() => control.release());
      await results;
    }
  });

  it('records cancellation time after acquiring the event lock', async () => {
    const eventId = await createFixture('TIMESTAMP');
    const { booking } = await createBooking({ userId, eventId, tickets: 3 });
    const control = await getClient();
    let result: Promise<PromiseSettledResult<Awaited<ReturnType<typeof cancelBooking>>>[]> | undefined;
    try {
      await control.query('BEGIN');
      const pid = await control.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      await control.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      result = Promise.allSettled([cancelBooking({ userId, bookingId: booking.id })]);
      await waitForBlockedTransactions(pid.rows[0].pid, 1);
      const beforeUnlock = await control.query<{ time: Date }>('SELECT clock_timestamp() AS time');
      await control.query('COMMIT');
      const [cancelled] = await result;
      expect(cancelled.status).toBe('fulfilled');
      if (cancelled.status === 'fulfilled') {
        expect(cancelled.value.booking.cancelled_at?.getTime())
          .toBeGreaterThanOrEqual(beforeUnlock.rows[0].time.getTime());
      }
      await expectInventory(eventId, 10, 10);
    } finally {
      await control.query('ROLLBACK').finally(() => control.release());
      await result;
    }
  });
});
