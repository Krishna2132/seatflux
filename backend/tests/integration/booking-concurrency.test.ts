import path from 'node:path';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { closePool, query } from '../../src/config/database';
import { getActiveDatabaseUrl, loadEnv } from '../../src/config/env';
import { runMigrations } from '../../src/database/migration-runner';
import { createBooking } from '../../src/repositories/booking.repository';
import { createEvent } from '../../src/repositories/event.repository';
import { createAdminUser, createUser } from '../../src/repositories/user.repository';
import { signAccessToken } from '../../src/utils/jwt';
import { hashPassword } from '../../src/utils/password';

const TEST_EMAIL_DOMAIN = '@booking-concurrency.seatflux.test';
const TEST_CODE_PREFIX = 'EVT-BKCONC-';

function futureDate(daysAhead: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysAhead);
  date.setUTCHours(17, 0, 0, 0);
  return date;
}

describe('Booking concurrency & transactional safety (seatflux_test)', () => {
  let adminToken: string;
  let userAToken: string;
  let userBToken: string;
  let userAId: string;

  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run concurrency tests against unexpected database: ${dbCheck.rows[0]?.db}`,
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

    const passwordHash = await hashPassword('ConcurrencyPass123');
    const admin = await createAdminUser({
      name: 'Concurrency Admin',
      email: `admin${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });
    const userA = await createUser({
      name: 'Concurrency User A',
      email: `user-a${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });
    const userB = await createUser({
      name: 'Concurrency User B',
      email: `user-b${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });

    userAId = userA.id;
    adminToken = signAccessToken({ id: admin.id, role: 'ADMIN' });
    userAToken = signAccessToken({ id: userA.id, role: 'USER' });
    userBToken = signAccessToken({ id: userB.id, role: 'USER' });
  });

  afterEach(async () => {
    await cleanupTestFixtures();
  });

  afterAll(async () => {
    await closePool();
  });

  it('Scenario A: allows only one of two competing 4-ticket bookings when 5 seats remain', async () => {
    const event = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SCENARIO-A`,
      name: 'Scenario A Competing Pair',
      description: null,
      venue: 'Hall A',
      category: 'Concert',
      eventDate: futureDate(10),
      price: '100.00',
      totalSeats: 5,
    });

    const outcomes = await Promise.allSettled([
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 4 }),
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ tickets: 4 }),
    ]);

    const statuses = outcomes
      .map((outcome) => (outcome.status === 'fulfilled' ? outcome.value.status : 500))
      .sort((a, b) => a - b);

    expect(statuses).toEqual([201, 409]);

    const eventRow = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [event.id],
    );
    expect(eventRow.rows[0]?.available_seats).toBe(1);

    const bookingRows = await query<{ tickets: number; status: string }>(
      'SELECT tickets, status FROM bookings WHERE event_id = $1',
      [event.id],
    );
    expect(bookingRows.rows).toEqual([{ tickets: 4, status: 'CONFIRMED' }]);
  });

  it('Scenario B: fulfills exactly 10 of 20 simultaneous single-ticket requests without overselling', async () => {
    const event = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SCENARIO-B`,
      name: 'Scenario B Burst',
      description: null,
      venue: 'Main Stadium',
      category: 'Sports',
      eventDate: futureDate(12),
      price: '75.00',
      totalSeats: 10,
    });

    const requests = Array.from({ length: 20 }, (_unused, index) =>
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${index % 2 === 0 ? userAToken : userBToken}`)
        .send({ tickets: 1 }),
    );

    const outcomes = await Promise.allSettled(requests);
    const statuses = outcomes.map((outcome) =>
      outcome.status === 'fulfilled' ? outcome.value.status : 500,
    );

    expect(statuses.filter((status) => status === 201)).toHaveLength(10);
    expect(statuses.filter((status) => status === 409)).toHaveLength(10);

    const eventRow = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [event.id],
    );
    expect(eventRow.rows[0]?.available_seats).toBe(0);

    const bookingsCount = await query<{ total_bookings: string; total_tickets: string }>(
      `SELECT COUNT(*)::text AS total_bookings, COALESCE(SUM(tickets), 0)::text AS total_tickets
       FROM bookings
       WHERE event_id = $1 AND status = 'CONFIRMED'`,
      [event.id],
    );
    expect(bookingsCount.rows[0]).toEqual({ total_bookings: '10', total_tickets: '10' });
  });

  it('Scenario C: fulfills three simultaneous 2-ticket requests when exact capacity of 6 seats exists', async () => {
    const event = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SCENARIO-C`,
      name: 'Scenario C Exact Fit',
      description: null,
      venue: 'Studio C',
      category: 'Workshop',
      eventDate: futureDate(14),
      price: '120.00',
      totalSeats: 6,
    });

    const outcomes = await Promise.allSettled([
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 }),
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ tickets: 2 }),
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ tickets: 2 }),
    ]);

    const statuses = outcomes.map((outcome) =>
      outcome.status === 'fulfilled' ? outcome.value.status : 500,
    );
    expect(statuses).toEqual([201, 201, 201]);

    const eventRow = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [event.id],
    );
    expect(eventRow.rows[0]?.available_seats).toBe(0);

    const bookingsCount = await query<{ total_bookings: string }>(
      "SELECT COUNT(*)::text AS total_bookings FROM bookings WHERE event_id = $1 AND status = 'CONFIRMED'",
      [event.id],
    );
    expect(bookingsCount.rows[0]?.total_bookings).toBe('3');
  });

  it('Scenario D: rolls back seat deductions when failure occurs after inventory update before booking persistence', async () => {
    const event = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SCENARIO-D`,
      name: 'Scenario D Rollback',
      description: null,
      venue: 'Audit Hall',
      category: 'Conference',
      eventDate: futureDate(16),
      price: '210.00',
      totalSeats: 12,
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
            throw new Error('Controlled post-inventory failure');
          },
        },
      ),
    ).rejects.toThrow();

    const eventRow = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [event.id],
    );
    expect(eventRow.rows[0]?.available_seats).toBe(12);

    const bookingsCount = await query('SELECT id FROM bookings WHERE event_id = $1', [event.id]);
    expect(bookingsCount.rowCount).toBe(0);
  });

  it('Scenario E: rejects waiting booking request with 409 when event starts while lock is held', async () => {
    const soonStartInsert = await query<{ id: string; event_date: Date }>(
      `INSERT INTO events (
         event_code, name, description, venue, category, event_date, price, total_seats, available_seats
       ) VALUES ($1, $2, $3, $4, $5, clock_timestamp() + INTERVAL '500 milliseconds', $6, $7, $8)
       RETURNING id, event_date`,
      [
        `${TEST_CODE_PREFIX}SCENARIO-E`,
        'Scenario E Boundary Event',
        null,
        'Stage E',
        'Concert',
        '95.00',
        20,
        20,
      ],
    );
    const eventId = soonStartInsert.rows[0].id;
    const eventDate = soonStartInsert.rows[0].event_date;

    const controlPool = new Pool({
      connectionString: getActiveDatabaseUrl(loadEnv()),
      max: 2,
    });
    const lockClient = await controlPool.connect();

    try {
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [eventId]);

      const pendingBooking = request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 })
        .then((res) => res);

      const waitDeadline = Date.now() + 2000;
      let waiterBlocked = false;
      while (Date.now() < waitDeadline) {
        const lockWait = await controlPool.query<{ waiting_count: string }>(
          `SELECT COUNT(*)::text AS waiting_count
           FROM pg_stat_activity
           WHERE datname = 'seatflux_test'
             AND wait_event_type = 'Lock'
             AND query LIKE '%FOR UPDATE%'`,
        );
        if (Number(lockWait.rows[0]?.waiting_count) > 0) {
          waiterBlocked = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(waiterBlocked).toBe(true);

      const clockDeadline = Date.now() + 2000;
      while (Date.now() < clockDeadline) {
        const clockCheck = await lockClient.query<{ passed: boolean }>(
          'SELECT (clock_timestamp() > $1::timestamptz) AS passed',
          [eventDate],
        );
        if (clockCheck.rows[0]?.passed) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 30));
      }

      await lockClient.query('COMMIT');

      const response = await pendingBooking;
      expect(response.status).toBe(409);

      const eventAfter = await query<{ available_seats: number }>(
        'SELECT available_seats FROM events WHERE id = $1',
        [eventId],
      );
      expect(eventAfter.rows[0]?.available_seats).toBe(20);

      const bookingsCount = await query('SELECT id FROM bookings WHERE event_id = $1', [eventId]);
      expect(bookingsCount.rowCount).toBe(0);
    } finally {
      await lockClient.query('ROLLBACK').catch(() => undefined);
      lockClient.release();
      await controlPool.end();
    }
  });

  it('Scenario F: handles concurrent bookings across independent events without cross-event interference', async () => {
    const eventOne = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SCENARIO-F1`,
      name: 'Independent Event One',
      description: null,
      venue: 'Hall F1',
      category: 'Concert',
      eventDate: futureDate(15),
      price: '100.00',
      totalSeats: 8,
    });
    const eventTwo = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SCENARIO-F2`,
      name: 'Independent Event Two',
      description: null,
      venue: 'Hall F2',
      category: 'Theatre',
      eventDate: futureDate(18),
      price: '150.00',
      totalSeats: 12,
    });

    const outcomes = await Promise.allSettled([
      request(app)
        .post(`/api/events/${eventOne.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 3 }),
      request(app)
        .post(`/api/events/${eventTwo.id}/book`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ tickets: 5 }),
      request(app)
        .post(`/api/events/${eventOne.id}/book`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ tickets: 2 }),
      request(app)
        .post(`/api/events/${eventTwo.id}/book`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ tickets: 4 }),
    ]);

    expect(
      outcomes.every((outcome) => outcome.status === 'fulfilled' && outcome.value.status === 201),
    ).toBe(true);

    const invOne = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [eventOne.id],
    );
    const invTwo = await query<{ available_seats: number }>(
      'SELECT available_seats FROM events WHERE id = $1',
      [eventTwo.id],
    );

    expect(invOne.rows[0]?.available_seats).toBe(3);
    expect(invTwo.rows[0]?.available_seats).toBe(3);
  });

  it('Scenario G: serializes concurrent booking with an admin price update so unit and total prices remain consistent', async () => {
    const event = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SCENARIO-G`,
      name: 'Scenario G Price Race',
      description: null,
      venue: 'Hall G',
      category: 'Conference',
      eventDate: futureDate(20),
      price: '100.00',
      totalSeats: 10,
    });

    const [bookingOutcome, updateOutcome] = await Promise.allSettled([
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 3 }),
      request(app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ price: '250.00' }),
    ]);

    expect(bookingOutcome.status).toBe('fulfilled');
    expect(updateOutcome.status).toBe('fulfilled');

    if (bookingOutcome.status === 'fulfilled' && updateOutcome.status === 'fulfilled') {
      expect(bookingOutcome.value.status).toBe(201);
      expect(updateOutcome.value.status).toBe(200);

      const bookingId = bookingOutcome.value.body.booking.id as string;
      const storedBooking = await query<{ unit_price: string; total_price: string }>(
        'SELECT unit_price, total_price FROM bookings WHERE id = $1',
        [bookingId],
      );

      const pair = storedBooking.rows[0];
      const validPairs = [
        { unit_price: '100.00', total_price: '300.00' },
        { unit_price: '250.00', total_price: '750.00' },
      ];
      expect(validPairs).toContainEqual(pair);
    }
  });
});
