import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { closePool, query } from '../../src/config/database';
import { getAuthConfig, loadEnv } from '../../src/config/env';
import { runMigrations } from '../../src/database/migration-runner';
import { createEvent } from '../../src/repositories/event.repository';
import { createAdminUser, createUser } from '../../src/repositories/user.repository';
import { BookingHistoryItem } from '../../src/types/booking.types';
import { signAccessToken } from '../../src/utils/jwt';
import { hashPassword } from '../../src/utils/password';

const TEST_EMAIL_DOMAIN = '@bookings-api.seatflux.test';
const TEST_CODE_PREFIX = 'EVT-BKAPI-';
const MISSING_EVENT_ID = '00000000-0000-4000-8000-000000000000';

function futureDate(daysAhead: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysAhead);
  date.setUTCHours(16, 0, 0, 0);
  return date;
}

describe('Booking & History API (/api/events/:id/book & /api/bookings/me)', () => {
  let adminToken: string;
  let adminId: string;
  let userAToken: string;
  let userAId: string;
  let userBToken: string;
  let userBId: string;

  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run booking API tests against unexpected database: ${dbCheck.rows[0]?.db}`,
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

    const passwordHash = await hashPassword('BookingApiPass123');
    const admin = await createAdminUser({
      name: 'Booking API Admin',
      email: `admin${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });
    const userA = await createUser({
      name: 'Booking User A',
      email: `user-a${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });
    const userB = await createUser({
      name: 'Booking User B',
      email: `user-b${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });

    adminId = admin.id;
    userAId = userA.id;
    userBId = userB.id;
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

  describe('POST /api/events/:id/book', () => {
    it('creates a confirmed booking, reduces available seats, and persists DB state for authenticated USER and ADMIN', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}001`,
        name: 'API Booking Summit',
        description: 'Live ticket booking test event',
        venue: 'Mumbai Arena',
        category: 'Conference',
        eventDate: futureDate(10),
        price: '499.99',
        totalSeats: 10,
      });

      const userResponse = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });

      expect(userResponse.status).toBe(201);
      expect(userResponse.body.booking).toMatchObject({
        id: expect.any(String),
        eventId: event.id,
        tickets: 2,
        unitPrice: '499.99',
        totalPrice: '999.98',
        status: 'CONFIRMED',
        bookedAt: expect.any(String),
      });

      const adminResponse = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ tickets: 1 });

      expect(adminResponse.status).toBe(201);

      const eventRow = await query<{ total_seats: number; available_seats: number }>(
        'SELECT total_seats, available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(eventRow.rows[0]).toEqual({ total_seats: 10, available_seats: 7 });

      const bookingsRows = await query<{ user_id: string; total_price: string }>(
        'SELECT user_id, total_price FROM bookings WHERE id = $1',
        [userResponse.body.booking.id],
      );
      expect(bookingsRows.rows[0]).toEqual({ user_id: userAId, total_price: '999.98' });
    });

    it('rejects unauthenticated, invalid, and expired tokens with HTTP 401', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}AUTH`,
        name: 'Auth Guard Event',
        description: null,
        venue: 'Hall',
        category: 'Concert',
        eventDate: futureDate(8),
        price: '100.00',
        totalSeats: 10,
      });

      const { jwtSecret } = getAuthConfig(loadEnv());
      const expiredToken = jwt.sign({ sub: userAId, role: 'USER' }, jwtSecret, {
        algorithm: 'HS256',
        expiresIn: -10,
      });

      expect((await request(app).post(`/api/events/${event.id}/book`).send({ tickets: 1 })).status).toBe(401);
      expect(
        (
          await request(app)
            .post(`/api/events/${event.id}/book`)
            .set('Authorization', 'Bearer invalid.token.value')
            .send({ tickets: 1 })
        ).status,
      ).toBe(401);
      expect(
        (
          await request(app)
            .post(`/api/events/${event.id}/book`)
            .set('Authorization', `Bearer ${expiredToken}`)
            .send({ tickets: 1 })
        ).status,
      ).toBe(401);
    });

    it('rejects invalid event UUIDs, invalid ticket quantities, userId injection, and price manipulation with HTTP 400', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}VAL`,
        name: 'Validation Guard Event',
        description: null,
        venue: 'Hall',
        category: 'Concert',
        eventDate: futureDate(12),
        price: '200.00',
        totalSeats: 20,
      });

      const badIdRes = await request(app)
        .post('/api/events/not-a-uuid/book')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 1 });
      expect(badIdRes.status).toBe(400);

      for (const badBody of [
        {},
        { tickets: 0 },
        { tickets: -2 },
        { tickets: 1.5 },
        { tickets: '2' },
        { tickets: null },
        { tickets: true },
        { tickets: 1, userId: userBId },
        { tickets: 1, unitPrice: '0.01' },
        { tickets: 1, totalPrice: '0.01' },
        { tickets: 1, status: 'CANCELLED' },
      ]) {
        const res = await request(app)
          .post(`/api/events/${event.id}/book`)
          .set('Authorization', `Bearer ${userAToken}`)
          .send(badBody);
        expect(res.status).toBe(400);
      }

      const inventory = await query<{ available_seats: number }>(
        'SELECT available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(inventory.rows[0]?.available_seats).toBe(20);
    });

    it('rejects missing events (404), insufficient seats (409), sold-out events (409), and past events (409)', async () => {
      const missingRes = await request(app)
        .post(`/api/events/${MISSING_EVENT_ID}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 1 });
      expect(missingRes.status).toBe(404);

      const limited = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}LIMIT`,
        name: 'Limited Capacity Event',
        description: null,
        venue: 'Theatre',
        category: 'Theatre',
        eventDate: futureDate(10),
        price: '150.00',
        totalSeats: 2,
      });

      const insufficientRes = await request(app)
        .post(`/api/events/${limited.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 3 });
      expect(insufficientRes.status).toBe(409);

      const exhaustRes = await request(app)
        .post(`/api/events/${limited.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });
      expect(exhaustRes.status).toBe(201);

      const soldOutRes = await request(app)
        .post(`/api/events/${limited.id}/book`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ tickets: 1 });
      expect(soldOutRes.status).toBe(409);

      const pastInsert = await query<{ id: string }>(
        `INSERT INTO events (
           event_code, name, description, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, NOW() - INTERVAL '3 hours', $6, $7, $8)
         RETURNING id`,
        [`${TEST_CODE_PREFIX}PAST`, 'Past Event', null, 'Archive Hall', 'Concert', '75.00', 25, 25],
      );

      const pastRes = await request(app)
        .post(`/api/events/${pastInsert.rows[0].id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 1 });
      expect(pastRes.status).toBe(409);
    });
  });

  describe('GET /api/bookings/me', () => {
    it('requires authentication and returns empty bookings array when user has no bookings', async () => {
      const unauthRes = await request(app).get('/api/bookings/me');
      expect(unauthRes.status).toBe(401);

      const emptyRes = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userAToken}`);

      expect(emptyRes.status).toBe(200);
      expect(emptyRes.body).toEqual({ bookings: [] });
    });

    it('returns user-isolated history sorted newest-first with confirmed/cancelled statuses and historical prices', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}HIST`,
        name: 'Snapshot Concert',
        description: null,
        venue: 'Grand Hall',
        category: 'Concert',
        eventDate: futureDate(18),
        price: '150.00',
        totalSeats: 50,
      });

      const firstBook = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });
      expect(firstBook.status).toBe(201);

      const priceChange = await request(app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ price: '299.00' });
      expect(priceChange.status).toBe(200);

      const secondCancelled = await query<{ id: string }>(
        `INSERT INTO bookings (
           user_id, event_id, tickets, unit_price, total_price, status, booked_at, cancelled_at
         ) VALUES ($1, $2, $3, $4, $5, 'CANCELLED', NOW() + INTERVAL '5 seconds', NOW() + INTERVAL '10 seconds')
         RETURNING id`,
        [userAId, event.id, 1, '150.00', '150.00'],
      );

      await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ tickets: 1 });

      await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ tickets: 4 });

      const userARes = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userAToken}`);
      expect(userARes.status).toBe(200);

      const userABookings = userARes.body.bookings as BookingHistoryItem[];
      expect(userABookings).toHaveLength(2);
      expect(userABookings.map((item) => item.id)).toEqual([
        secondCancelled.rows[0].id,
        firstBook.body.booking.id,
      ]);
      expect(userABookings[0]?.status).toBe('CANCELLED');
      expect(userABookings[0]?.cancelledAt).toEqual(expect.any(String));
      expect(userABookings[1]).toMatchObject({
        unitPrice: '150.00',
        totalPrice: '300.00',
        status: 'CONFIRMED',
        cancelledAt: null,
        event: {
          id: event.id,
          eventCode: `${TEST_CODE_PREFIX}HIST`,
          name: 'Snapshot Concert',
          venue: 'Grand Hall',
          category: 'Concert',
        },
      });

      const userBRes = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userBToken}`);
      expect(userBRes.status).toBe(200);
      expect(userBRes.body.bookings).toHaveLength(1);
      expect(userBRes.body.bookings[0]?.unitPrice).toBe('299.00');

      const adminRes = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.bookings).toHaveLength(1);

      const adminDbCheck = await query<{ id: string }>(
        'SELECT id FROM bookings WHERE user_id = $1',
        [adminId],
      );
      expect(adminRes.body.bookings[0]?.id).toBe(adminDbCheck.rows[0]?.id);
    });
  });

  describe('POST /api/bookings/:id/cancel', () => {
    it('allows the booking owner to cancel, restores available seats, preserves price snapshots, and reflects in history', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}CAN-OK`,
        name: 'Cancellable API Concert',
        description: null,
        venue: 'City Arena',
        category: 'Concert',
        eventDate: futureDate(14),
        price: '249.99',
        totalSeats: 20,
      });

      const bookRes = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 3 });
      expect(bookRes.status).toBe(201);
      const bookingId = bookRes.body.booking.id as string;

      const priceUpd = await request(app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ price: '399.00' });
      expect(priceUpd.status).toBe(200);

      const cancelRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.booking).toMatchObject({
        id: bookingId,
        eventId: event.id,
        tickets: 3,
        unitPrice: '249.99',
        totalPrice: '749.97',
        status: 'CANCELLED',
        bookedAt: expect.any(String),
        cancelledAt: expect.any(String),
      });

      const eventRow = await query<{ total_seats: number; available_seats: number }>(
        'SELECT total_seats, available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(eventRow.rows[0]).toEqual({ total_seats: 20, available_seats: 20 });

      const historyRes = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userAToken}`);
      expect(historyRes.status).toBe(200);
      expect(historyRes.body.bookings).toHaveLength(1);
      expect(historyRes.body.bookings[0]).toMatchObject({
        id: bookingId,
        status: 'CANCELLED',
        unitPrice: '249.99',
        totalPrice: '749.97',
        cancelledAt: expect.any(String),
      });
    });

    it('rejects unauthenticated requests (401), invalid UUIDs/unexpected payloads (400), and missing bookings (404)', async () => {
      const unauthRes = await request(app).post(`/api/bookings/${MISSING_EVENT_ID}/cancel`);
      expect(unauthRes.status).toBe(401);

      const badIdRes = await request(app)
        .post('/api/bookings/not-a-uuid/cancel')
        .set('Authorization', `Bearer ${userAToken}`);
      expect(badIdRes.status).toBe(400);

      const unexpectedBodyRes = await request(app)
        .post(`/api/bookings/${MISSING_EVENT_ID}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ status: 'CANCELLED', userId: userBId });
      expect(unexpectedBodyRes.status).toBe(400);

      const missingRes = await request(app)
        .post(`/api/bookings/${MISSING_EVENT_ID}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`);
      expect(missingRes.status).toBe(404);
    });

    it('prevents another user or ADMIN from cancelling a booking (403) and blocks duplicate cancellations (409)', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}CAN-AUTH`,
        name: 'Ownership Guard Concert',
        description: null,
        venue: 'Arena O',
        category: 'Concert',
        eventDate: futureDate(12),
        price: '120.00',
        totalSeats: 15,
      });

      const bookRes = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 4 });
      const bookingId = bookRes.body.booking.id as string;

      const otherUserRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userBToken}`);
      expect(otherUserRes.status).toBe(403);

      const adminRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(403);

      const firstCancelRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`);
      expect(firstCancelRes.status).toBe(200);

      const duplicateCancelRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`);
      expect(duplicateCancelRes.status).toBe(409);

      const seatsCheck = await query<{ available_seats: number }>(
        'SELECT available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(seatsCheck.rows[0]?.available_seats).toBe(15);
    });

    it('rejects cancelling a booking once the associated event has started (409)', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}CAN-START`,
        name: 'Started Event Guard',
        description: null,
        venue: 'Stage S',
        category: 'Concert',
        eventDate: futureDate(10),
        price: '90.00',
        totalSeats: 10,
      });

      const bookRes = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ tickets: 2 });
      const bookingId = bookRes.body.booking.id as string;

      await query("UPDATE events SET event_date = NOW() - INTERVAL '5 minutes' WHERE id = $1", [
        event.id,
      ]);

      const startedRes = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userAToken}`);
      expect(startedRes.status).toBe(409);

      const dbBooking = await query<{ status: string }>(
        'SELECT status FROM bookings WHERE id = $1',
        [bookingId],
      );
      expect(dbBooking.rows[0]?.status).toBe('CONFIRMED');

      const dbEvent = await query<{ available_seats: number }>(
        'SELECT available_seats FROM events WHERE id = $1',
        [event.id],
      );
      expect(dbEvent.rows[0]?.available_seats).toBe(8);
    });
  });
});
