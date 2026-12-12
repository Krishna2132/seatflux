import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';
import {
  cancelBooking,
  createBooking,
  findBookingsByUserId,
} from '../../src/repositories/booking.repository';
import { createEvent, updateEvent } from '../../src/repositories/event.repository';
import { createUser } from '../../src/repositories/user.repository';
import { hashPassword } from '../../src/utils/password';

const TEST_EMAIL_DOMAIN = '@booking-repo.seatflux.test';
const TEST_CODE_PREFIX = 'EVT-BKREPO-';
const MISSING_EVENT_ID = '00000000-0000-4000-8000-000000000000';

function futureDate(daysAhead: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysAhead);
  date.setUTCHours(14, 0, 0, 0);
  return date;
}

describe('booking repository (seatflux_test)', () => {
  let userAId: string;
  let userBId: string;

  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run booking repository tests against unexpected database: ${dbCheck.rows[0]?.db}`,
      );
    }

    await runMigrations({
      migrationsDir: path.resolve(__dirname, '../../database/migrations'),
    });
  });

  async function cleanupTestFixtures(): Promise<void> {
    await query(
      `DELETE FROM bookings
       WHERE event_id IN (SELECT id FROM events WHERE event_code LIKE $1)
          OR user_id IN (SELECT id FROM users WHERE email ILIKE $2)`,
      [`${TEST_CODE_PREFIX}%`, `%${TEST_EMAIL_DOMAIN}`],
    );
    await query('DELETE FROM events WHERE event_code LIKE $1', [`${TEST_CODE_PREFIX}%`]);
    await query('DELETE FROM users WHERE email ILIKE $1', [`%${TEST_EMAIL_DOMAIN}`]);
  }

  beforeEach(async () => {
    await cleanupTestFixtures();

    const passwordHash = await hashPassword('BookingRepoPass123');
    const userA = await createUser({
      name: 'Booking Repo User A',
      email: `user-a${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });
    const userB = await createUser({
      name: 'Booking Repo User B',
      email: `user-b${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });

    userAId = userA.id;
    userBId = userB.id;
  });

  afterEach(async () => {
    await cleanupTestFixtures();
  });

  afterAll(async () => {
    await closePool();
  });

  it('persists single and multiple ticket bookings atomically with CONFIRMED status, exact NUMERIC totals, and full seat exhaustion', async () => {
    const event = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}001`,
      name: 'Decimal Precision Concert',
      description: 'Live concert',
      venue: 'Mumbai Arena',
      category: 'Concert',
      eventDate: futureDate(10),
      price: '499.99',
      totalSeats: 10,
    });

    const singleResult = await createBooking({
      userId: userAId,
      eventId: event.id,
      tickets: 1,
    });

    expect(singleResult.booking.user_id).toBe(userAId);
    expect(singleResult.booking.event_id).toBe(event.id);
    expect(singleResult.booking.tickets).toBe(1);
    expect(singleResult.booking.unit_price).toBe('499.99');
    expect(singleResult.booking.total_price).toBe('499.99');
    expect(singleResult.booking.status).toBe('CONFIRMED');
    expect(singleResult.booking.cancelled_at).toBeNull();
    expect(singleResult.remainingSeats).toBe(9);

    const multiResult = await createBooking({
      userId: userAId,
      eventId: event.id,
      tickets: 3,
    });

    expect(multiResult.booking.tickets).toBe(3);
    expect(multiResult.booking.unit_price).toBe('499.99');
    expect(multiResult.booking.total_price).toBe('1499.97');
    expect(multiResult.remainingSeats).toBe(6);

    const exhaustResult = await createBooking({
      userId: userBId,
      eventId: event.id,
      tickets: 6,
    });

    expect(exhaustResult.remainingSeats).toBe(0);

    const eventRow = await query<{ total_seats: number; available_seats: number }>(
      'SELECT total_seats, available_seats FROM events WHERE id = $1',
      [event.id],
    );
    expect(eventRow.rows[0]).toEqual({ total_seats: 10, available_seats: 0 });
  });

  it('calculates exact decimals including free events and rejects NUMERIC(10, 2) overflow without modifying inventory', async () => {
    const freeEvent = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}FREE`,
      name: 'Free Community Workshop',
      description: null,
      venue: 'Community Hall',
      category: 'Workshop',
      eventDate: futureDate(8),
      price: '0.00',
      totalSeats: 20,
    });

    const freeBooking = await createBooking({
      userId: userAId,
      eventId: freeEvent.id,
      tickets: 4,
    });
    expect(freeBooking.booking.unit_price).toBe('0.00');
    expect(freeBooking.booking.total_price).toBe('0.00');

    const expensiveEvent = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}OVERFLOW`,
      name: 'High Price Gala',
      description: null,
      venue: 'Grand Ballroom',
      category: 'Conference',
      eventDate: futureDate(12),
      price: '50000000.00',
      totalSeats: 5,
    });

    let overflowError: unknown;
    try {
      await createBooking({
        userId: userAId,
        eventId: expensiveEvent.id,
        tickets: 3,
      });
    } catch (error) {
      overflowError = error;
    }

    expect(overflowError).toBeInstanceOf(Error);
    expect((overflowError as { statusCode?: number }).statusCode).toBe(400);

    const inventory = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [expensiveEvent.id],
    );
    expect(inventory.rows[0]?.available_seats).toBe(5);

    const bookingsCount = await query(
      'SELECT id FROM bookings WHERE event_id = $1',
      [expensiveEvent.id],
    );
    expect(bookingsCount.rowCount).toBe(0);
  });

  it('rejects insufficient seats, sold-out events, nonexistent events, past events, and already-started events while preserving inventory', async () => {
    let missingError: unknown;
    try {
      await createBooking({
        userId: userAId,
        eventId: MISSING_EVENT_ID,
        tickets: 1,
      });
    } catch (error) {
      missingError = error;
    }
    expect((missingError as { statusCode?: number }).statusCode).toBe(404);

    const limitedEvent = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}LIMIT`,
      name: 'Limited Capacity Event',
      description: null,
      venue: 'Small Theatre',
      category: 'Theatre',
      eventDate: futureDate(15),
      price: '120.00',
      totalSeats: 3,
    });

    let insufficientError: unknown;
    try {
      await createBooking({
        userId: userAId,
        eventId: limitedEvent.id,
        tickets: 4,
      });
    } catch (error) {
      insufficientError = error;
    }
    expect((insufficientError as { statusCode?: number }).statusCode).toBe(409);

    await createBooking({ userId: userAId, eventId: limitedEvent.id, tickets: 3 });

    let soldOutError: unknown;
    try {
      await createBooking({
        userId: userBId,
        eventId: limitedEvent.id,
        tickets: 1,
      });
    } catch (error) {
      soldOutError = error;
    }
    expect((soldOutError as { statusCode?: number }).statusCode).toBe(409);

    const pastInsert = await query<{ id: string }>(
      `INSERT INTO events (
         event_code, name, description, venue, category, event_date, price, total_seats, available_seats
       ) VALUES ($1, $2, $3, $4, $5, NOW() - INTERVAL '1 hour', $6, $7, $8)
       RETURNING id`,
      [`${TEST_CODE_PREFIX}PAST`, 'Past Event', null, 'Old Hall', 'Concert', '75.00', 30, 30],
    );
    const pastEventId = pastInsert.rows[0].id;

    let pastError: unknown;
    try {
      await createBooking({ userId: userAId, eventId: pastEventId, tickets: 1 });
    } catch (error) {
      pastError = error;
    }
    expect((pastError as { statusCode?: number }).statusCode).toBe(409);

    const justStartedInsert = await query<{ id: string }>(
      `INSERT INTO events (
         event_code, name, description, venue, category, event_date, price, total_seats, available_seats
       ) VALUES ($1, $2, $3, $4, $5, clock_timestamp(), $6, $7, $8)
       RETURNING id`,
      [
        `${TEST_CODE_PREFIX}STARTED`,
        'Just Started Event',
        null,
        'Live Stage',
        'Concert',
        '90.00',
        25,
        25,
      ],
    );
    const justStartedId = justStartedInsert.rows[0].id;

    let startedError: unknown;
    try {
      await createBooking({ userId: userAId, eventId: justStartedId, tickets: 1 });
    } catch (error) {
      startedError = error;
    }
    expect((startedError as { statusCode?: number }).statusCode).toBe(409);

    const preserved = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [pastEventId],
    );
    expect(preserved.rows[0]?.available_seats).toBe(30);
  });

  it('rolls back seat deduction when a failure happens after inventory update and before booking persistence', async () => {
    const event = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}ROLLBACK`,
      name: 'Rollback Safety Event',
      description: null,
      venue: 'Safe Hall',
      category: 'Conference',
      eventDate: futureDate(14),
      price: '250.00',
      totalSeats: 15,
    });

    await expect(
      createBooking(
        {
          userId: userAId,
          eventId: event.id,
          tickets: 5,
        },
        {
          afterInventoryUpdateHook: () => {
            throw new Error('Simulated failure before booking insert');
          },
        },
      ),
    ).rejects.toThrow();

    const eventAfter = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [event.id],
    );
    expect(eventAfter.rows[0]?.available_seats).toBe(15);

    const bookingsAfter = await query('SELECT id FROM bookings WHERE event_id = $1', [event.id]);
    expect(bookingsAfter.rowCount).toBe(0);
  });

  it('queries user-specific booking history in descending order with historical prices, cancelled records, and past events preserved', async () => {
    const event = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}HIST`,
      name: 'Historical Snapshot Summit',
      description: null,
      venue: 'Heritage Centre',
      category: 'Conference',
      eventDate: futureDate(20),
      price: '199.99',
      totalSeats: 50,
    });

    const first = await createBooking({
      userId: userAId,
      eventId: event.id,
      tickets: 2,
    });

    await updateEvent(event.id, { price: '399.00' });

    const pastCancelledEvent = await query<{ id: string }>(
      `INSERT INTO events (
         event_code, name, description, venue, category, event_date, price, total_seats, available_seats
       ) VALUES ($1, $2, $3, $4, $5, NOW() - INTERVAL '2 days', $6, $7, $8)
       RETURNING id`,
      [
        `${TEST_CODE_PREFIX}HIST-PAST`,
        'Past Workshop',
        null,
        'Archive Studio',
        'Workshop',
        '49.00',
        40,
        40,
      ],
    );
    const pastEventId = pastCancelledEvent.rows[0].id;

    const cancelledBooking = await query<{ id: string }>(
      `INSERT INTO bookings (
         user_id, event_id, tickets, unit_price, total_price, status, booked_at, cancelled_at
       ) VALUES ($1, $2, $3, $4, $5, 'CANCELLED', NOW() + INTERVAL '5 seconds', NOW() + INTERVAL '10 seconds')
       RETURNING id`,
      [userAId, pastEventId, 1, '49.00', '49.00'],
    );

    await createBooking({
      userId: userBId,
      eventId: event.id,
      tickets: 1,
    });

    const userAHistory = await findBookingsByUserId(userAId);
    expect(userAHistory).toHaveLength(2);
    expect(userAHistory.map((item) => item.id)).toEqual([
      cancelledBooking.rows[0].id,
      first.booking.id,
    ]);

    expect(userAHistory[0]?.status).toBe('CANCELLED');
    expect(userAHistory[0]?.cancelled_at).toBeInstanceOf(Date);
    expect(userAHistory[0]?.event_code).toBe(`${TEST_CODE_PREFIX}HIST-PAST`);

    expect(userAHistory[1]?.unit_price).toBe('199.99');
    expect(userAHistory[1]?.total_price).toBe('399.98');
    expect(userAHistory[1]?.event_code).toBe(`${TEST_CODE_PREFIX}HIST`);

    const userBHistory = await findBookingsByUserId(userBId);
    expect(userBHistory).toHaveLength(1);
    expect(userBHistory[0]?.unit_price).toBe('399.00');
  });

  describe('cancelBooking (seatflux_test)', () => {
    it('cancels a confirmed booking atomically, records cancelled_at, restores available_seats, and preserves price snapshots and total_seats', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}CAN-OK`,
        name: 'Cancellable Concert',
        description: null,
        venue: 'Mumbai Hall',
        category: 'Concert',
        eventDate: futureDate(12),
        price: '199.99',
        totalSeats: 20,
      });

      const booked = await createBooking({
        userId: userAId,
        eventId: event.id,
        tickets: 4,
      });
      await updateEvent(event.id, { price: '349.00' });

      const cancelled = await cancelBooking({
        bookingId: booked.booking.id,
        userId: userAId,
      });

      expect(cancelled.booking.id).toBe(booked.booking.id);
      expect(cancelled.booking.status).toBe('CANCELLED');
      expect(cancelled.booking.cancelled_at).toBeInstanceOf(Date);
      expect(cancelled.booking.tickets).toBe(4);
      expect(cancelled.booking.unit_price).toBe('199.99');
      expect(cancelled.booking.total_price).toBe('799.96');
      expect(cancelled.booking.booked_at.getTime()).toBe(booked.booking.booked_at.getTime());
      expect(cancelled.remainingSeats).toBe(20);

      const eventRow = await query<{ total_seats: number; available_seats: number }>(
        'SELECT total_seats, available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(eventRow.rows[0]).toEqual({ total_seats: 20, available_seats: 20 });

      const history = await findBookingsByUserId(userAId);
      expect(history).toHaveLength(1);
      expect(history[0]?.status).toBe('CANCELLED');
      expect(history[0]?.cancelled_at).toBeInstanceOf(Date);
    });

    it('rejects missing bookings (404), non-owner cancellations (403), duplicate cancellations (409), and started events (409)', async () => {
      let missingError: unknown;
      try {
        await cancelBooking({ bookingId: MISSING_EVENT_ID, userId: userAId });
      } catch (error) {
        missingError = error;
      }
      expect((missingError as { statusCode?: number }).statusCode).toBe(404);

      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}CAN-RULES`,
        name: 'Rule Guard Concert',
        description: null,
        venue: 'Arena R',
        category: 'Concert',
        eventDate: futureDate(14),
        price: '100.00',
        totalSeats: 10,
      });
      const booked = await createBooking({
        userId: userAId,
        eventId: event.id,
        tickets: 3,
      });

      let ownerError: unknown;
      try {
        await cancelBooking({ bookingId: booked.booking.id, userId: userBId });
      } catch (error) {
        ownerError = error;
      }
      expect((ownerError as { statusCode?: number }).statusCode).toBe(403);

      const stillConfirmed = await query<{ status: string }>(
        'SELECT status FROM bookings WHERE id = $1',
        [booked.booking.id],
      );
      expect(stillConfirmed.rows[0]?.status).toBe('CONFIRMED');

      await cancelBooking({ bookingId: booked.booking.id, userId: userAId });

      let duplicateError: unknown;
      try {
        await cancelBooking({ bookingId: booked.booking.id, userId: userAId });
      } catch (error) {
        duplicateError = error;
      }
      expect((duplicateError as { statusCode?: number }).statusCode).toBe(409);

      const seatsAfterDuplicate = await query<{ available_seats: number }>(
        'SELECT available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(seatsAfterDuplicate.rows[0]?.available_seats).toBe(10);

      const secondBooking = await createBooking({
        userId: userAId,
        eventId: event.id,
        tickets: 2,
      });
      await query("UPDATE events SET event_date = NOW() - INTERVAL '1 minute' WHERE id = $1", [
        event.id,
      ]);

      let startedError: unknown;
      try {
        await cancelBooking({ bookingId: secondBooking.booking.id, userId: userAId });
      } catch (error) {
        startedError = error;
      }
      expect((startedError as { statusCode?: number }).statusCode).toBe(409);

      const afterStarted = await query<{ available_seats: number }>(
        'SELECT available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(afterStarted.rows[0]?.available_seats).toBe(8);
    });

    it('rolls back booking cancellation completely if seat restoration or final commit hook fails', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}CAN-ROLLBACK`,
        name: 'Rollback Cancel Event',
        description: null,
        venue: 'Safe Venue',
        category: 'Conference',
        eventDate: futureDate(15),
        price: '150.00',
        totalSeats: 10,
      });
      const booked = await createBooking({
        userId: userAId,
        eventId: event.id,
        tickets: 4,
      });

      await expect(
        cancelBooking(
          { bookingId: booked.booking.id, userId: userAId },
          {
            afterBookingUpdateHook: () => {
              throw new Error('Simulated failure before seat restoration');
            },
          },
        ),
      ).rejects.toThrow();

      await expect(
        cancelBooking(
          { bookingId: booked.booking.id, userId: userAId },
          {
            afterSeatRestorationHook: () => {
              throw new Error('Simulated failure before commit');
            },
          },
        ),
      ).rejects.toThrow();

      const bookingAfter = await query<{ status: string; cancelled_at: Date | null }>(
        'SELECT status, cancelled_at FROM bookings WHERE id = $1',
        [booked.booking.id],
      );
      expect(bookingAfter.rows[0]).toEqual({ status: 'CONFIRMED', cancelled_at: null });

      const seatsAfter = await query<{ available_seats: number }>(
        'SELECT available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(seatsAfter.rows[0]?.available_seats).toBe(6);
    });
  });
});
