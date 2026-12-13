import path from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { closePool, query } from '../../src/config/database';
import { getAuthConfig, loadEnv } from '../../src/config/env';
import { runMigrations } from '../../src/database/migration-runner';
import { createAdminUser, createUser } from '../../src/repositories/user.repository';
import { PublicEvent } from '../../src/types/event.types';
import { signAccessToken } from '../../src/utils/jwt';
import { hashPassword } from '../../src/utils/password';

const TEST_EMAIL_DOMAIN = '@events-api.seatflux.test';
const TEST_CODE_PREFIX = 'EVT-API-';
const MISSING_EVENT_ID = '00000000-0000-4000-8000-000000000000';

function futureIso(daysAhead: number, hourUtc = 12): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysAhead);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date.toISOString();
}

describe('Event Management & Search API (/api/events)', () => {
  let adminToken: string;
  let userToken: string;
  let userId: string;

  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run event API tests against unexpected database: ${dbCheck.rows[0]?.db}`,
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

    const passwordHash = await hashPassword('EventApiTestPass123');
    const admin = await createAdminUser({
      name: 'Events Admin',
      email: `admin${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });
    const regularUser = await createUser({
      name: 'Events User',
      email: `user${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });

    userId = regularUser.id;
    adminToken = signAccessToken({ id: admin.id, role: 'ADMIN' });
    userToken = signAccessToken({ id: regularUser.id, role: 'USER' });
  });

  afterEach(async () => {
    await cleanupTestFixtures();
  });

  afterAll(async () => {
    await closePool();
  });

  describe('Authentication & token enforcement', () => {
    it('rejects unauthenticated, invalid, and expired tokens across all event endpoints with 401', async () => {
      const { jwtSecret } = getAuthConfig(loadEnv());
      const expiredToken = jwt.sign({ sub: userId, role: 'USER' }, jwtSecret, {
        algorithm: 'HS256',
        expiresIn: -10,
      });

      const unauthenticatedGet = await request(app).get('/api/events');
      expect(unauthenticatedGet.status).toBe(401);

      const unauthenticatedSearch = await request(app).get('/api/events/search?name=tech');
      expect(unauthenticatedSearch.status).toBe(401);

      const unauthenticatedPost = await request(app).post('/api/events').send({});
      expect(unauthenticatedPost.status).toBe(401);

      const unauthenticatedPut = await request(app).put(`/api/events/${MISSING_EVENT_ID}`).send({});
      expect(unauthenticatedPut.status).toBe(401);

      const unauthenticatedDelete = await request(app).delete(`/api/events/${MISSING_EVENT_ID}`);
      expect(unauthenticatedDelete.status).toBe(401);

      const invalidTokenGet = await request(app)
        .get('/api/events')
        .set('Authorization', 'Bearer malformed.jwt.token');
      expect(invalidTokenGet.status).toBe(401);

      const expiredTokenGet = await request(app)
        .get('/api/events')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(expiredTokenGet.status).toBe(401);
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('adds capacity and availability without changing occupied seats', async () => {
      const created = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}ADD`,
          name: 'Inventory Workshop',
          venue: 'Arena',
          category: 'Conference',
          eventDate: futureIso(3),
          price: '25.00',
          totalSeats: 10,
        });
      expect(created.status).toBe(201);
      const id = created.body.event.id as string;
      const booked = await request(app)
        .post(`/api/events/${id}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 3 });
      expect(booked.status).toBe(201);

      const response = await request(app)
        .post(`/api/events/${id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 5 });
      expect(response.status).toBe(200);
      expect(response.body.event).toMatchObject({ id, totalSeats: 15, availableSeats: 12 });

      const overflow = await request(app)
        .post(`/api/events/${id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 2147483647 });
      expect(overflow.status).toBe(409);
      const inventory = await query('SELECT total_seats, available_seats FROM events WHERE id = $1', [id]);
      expect(inventory.rows[0]).toEqual({ total_seats: 15, available_seats: 12 });
    });

    it('enforces authentication, administrator role, and strict validation', async () => {
      const endpoint = `/api/events/${MISSING_EVENT_ID}/add-seats`;
      expect((await request(app).post(endpoint).send({ seats: 4 })).status).toBe(401);
      expect((await request(app).post(endpoint).set('Authorization', `Bearer ${userToken}`).send({ seats: 4 })).status).toBe(403);

      for (const payload of [{}, { seats: 0 }, { seats: 1.5 }, { seats: '4' }, { seats: 4, extra: true }]) {
        const response = await request(app).post(endpoint)
          .set('Authorization', `Bearer ${adminToken}`).send(payload);
        expect(response.status).toBe(400);
      }

      const invalidId = await request(app).post('/api/events/not-a-uuid/add-seats')
        .set('Authorization', `Bearer ${adminToken}`).send({ seats: 4 });
      expect(invalidId.status).toBe(400);
      const missing = await request(app).post(endpoint)
        .set('Authorization', `Bearer ${adminToken}`).send({ seats: 4 });
      expect(missing.status).toBe(404);
    });
  });

  describe('POST /api/events', () => {
    it('allows an ADMIN to create a future event with HTTP 201 and initializes availableSeats', async () => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `  ${TEST_CODE_PREFIX.toLowerCase()}001  `,
          name: 'Technology Summit',
          description: 'A technology and developer conference',
          venue: 'Mumbai Convention Centre',
          category: 'Conference',
          eventDate: '2027-03-15T10:00:00+05:30',
          price: 499,
          totalSeats: 100,
        });

      expect(response.status).toBe(201);
      expect(response.body.event).toMatchObject({
        eventCode: `${TEST_CODE_PREFIX}001`,
        name: 'Technology Summit',
        description: 'A technology and developer conference',
        venue: 'Mumbai Convention Centre',
        category: 'Conference',
        eventDate: '2027-03-15T04:30:00.000Z',
        price: '499.00',
        totalSeats: 100,
        availableSeats: 100,
      });

      const stored = await query<{ available_seats: number; price: string }>(
        'SELECT available_seats, price FROM events WHERE id = $1',
        [response.body.event.id],
      );
      expect(stored.rows[0]).toEqual({ available_seats: 100, price: '499.00' });
    });

    it('rejects regular USER creation attempts with HTTP 403', async () => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}FORBIDDEN`,
          name: 'Unauthorized Event',
          venue: 'Main Hall',
          category: 'Concert',
          eventDate: futureIso(10),
          price: 100,
          totalSeats: 50,
        });

      expect(response.status).toBe(403);
    });

    it('rejects invalid creation payloads with HTTP 400 and duplicate event codes with HTTP 409', async () => {
      const badDateResponse = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}BAD`,
          name: 'Past Event',
          venue: 'Hall',
          category: 'Concert',
          eventDate: '2020-01-01T10:00:00Z',
          price: -5,
          totalSeats: 0,
        });
      expect(badDateResponse.status).toBe(400);

      const first = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}DUP`,
          name: 'Original Event',
          venue: 'Hall A',
          category: 'Concert',
          eventDate: futureIso(15),
          price: 150,
          totalSeats: 60,
        });
      expect(first.status).toBe(201);

      const duplicate = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX.toLowerCase()}dup`,
          name: 'Duplicate Event',
          venue: 'Hall B',
          category: 'Concert',
          eventDate: futureIso(20),
          price: 200,
          totalSeats: 80,
        });
      expect(duplicate.status).toBe(409);
    });
  });

  describe('GET /api/events & GET /api/events/search', () => {
    it('lists upcoming events chronologically for authenticated users, including sold-out events and excluding past events', async () => {
      const laterRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}LIST-2`,
          name: 'Later Future Event',
          venue: 'Arena B',
          category: 'Concert',
          eventDate: futureIso(25),
          price: 250,
          totalSeats: 100,
        });
      expect(laterRes.status).toBe(201);

      const soldOutRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}LIST-1`,
          name: 'Sold Out Upcoming Event',
          venue: 'Arena A',
          category: 'Sports',
          eventDate: futureIso(8),
          price: 180,
          totalSeats: 50,
        });
      expect(soldOutRes.status).toBe(201);
      await query('UPDATE events SET available_seats = 0 WHERE id = $1', [soldOutRes.body.event.id]);

      await query(
        `INSERT INTO events (
           event_code, name, description, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          `${TEST_CODE_PREFIX}LIST-PAST`,
          'Past Event',
          null,
          'Archive Hall',
          'Workshop',
          new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
          '40.00',
          20,
          10,
        ],
      );

      const listRes = await request(app)
        .get('/api/events')
        .set('Authorization', `Bearer ${userToken}`);

      expect(listRes.status).toBe(200);
      const events = listRes.body.events as PublicEvent[];
      const scoped = events.filter((event) => event.eventCode.startsWith(TEST_CODE_PREFIX));

      expect(scoped.map((event) => event.eventCode)).toEqual([
        `${TEST_CODE_PREFIX}LIST-1`,
        `${TEST_CODE_PREFIX}LIST-2`,
      ]);
      expect(scoped[0]?.availableSeats).toBe(0);
    });

    it('supports all five search filter categories, combined filters, empty results, and rejects invalid filter ranges', async () => {
      const date10 = futureIso(10);
      const date20 = futureIso(20);

      await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}SEARCH-1`,
          name: 'Technology Architecture Summit',
          venue: 'Mumbai Convention Centre',
          category: 'Conference',
          eventDate: date10,
          price: 499.5,
          totalSeats: 150,
        });

      await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}SEARCH-2`,
          name: 'Indie Acoustic Concert',
          venue: 'Bengaluru Amphitheatre',
          category: 'Concert',
          eventDate: date20,
          price: 1200,
          totalSeats: 200,
        });

      const byName = await request(app)
        .get('/api/events/search?name=architecture')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byName.status).toBe(200);
      expect(
        (byName.body.events as PublicEvent[])
          .filter((event) => event.eventCode.startsWith(TEST_CODE_PREFIX))
          .map((event) => event.eventCode),
      ).toEqual([`${TEST_CODE_PREFIX}SEARCH-1`]);

      const byVenue = await request(app)
        .get('/api/events/search?venue=bengaluru')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byVenue.status).toBe(200);
      expect(
        (byVenue.body.events as PublicEvent[])
          .filter((event) => event.eventCode.startsWith(TEST_CODE_PREFIX))
          .map((event) => event.eventCode),
      ).toEqual([`${TEST_CODE_PREFIX}SEARCH-2`]);

      const byCategory = await request(app)
        .get('/api/events/search?category=conference')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byCategory.status).toBe(200);
      expect(
        (byCategory.body.events as PublicEvent[])
          .filter((event) => event.eventCode.startsWith(TEST_CODE_PREFIX))
          .map((event) => event.eventCode),
      ).toEqual([`${TEST_CODE_PREFIX}SEARCH-1`]);

      const byDateRange = await request(app)
        .get('/api/events/search')
        .query({ startDate: futureIso(5), endDate: futureIso(12) })
        .set('Authorization', `Bearer ${userToken}`);
      expect(byDateRange.status).toBe(200);
      expect(
        (byDateRange.body.events as PublicEvent[])
          .filter((event) => event.eventCode.startsWith(TEST_CODE_PREFIX))
          .map((event) => event.eventCode),
      ).toEqual([`${TEST_CODE_PREFIX}SEARCH-1`]);

      const byPriceAndCombined = await request(app)
        .get('/api/events/search')
        .query({
          category: 'Conference',
          venue: 'mumbai',
          minPrice: '400',
          maxPrice: '600',
        })
        .set('Authorization', `Bearer ${userToken}`);
      expect(byPriceAndCombined.status).toBe(200);
      expect(
        (byPriceAndCombined.body.events as PublicEvent[])
          .filter((event) => event.eventCode.startsWith(TEST_CODE_PREFIX))
          .map((event) => event.eventCode),
      ).toEqual([`${TEST_CODE_PREFIX}SEARCH-1`]);

      const emptySearch = await request(app)
        .get('/api/events/search?category=NoSuchCategoryXYZ')
        .set('Authorization', `Bearer ${userToken}`);
      expect(emptySearch.status).toBe(200);
      expect(emptySearch.body.events).toEqual([]);

      const reversedPrice = await request(app)
        .get('/api/events/search?minPrice=900&maxPrice=100')
        .set('Authorization', `Bearer ${userToken}`);
      expect(reversedPrice.status).toBe(400);

      const reversedDates = await request(app)
        .get('/api/events/search')
        .query({ startDate: futureIso(20), endDate: futureIso(5) })
        .set('Authorization', `Bearer ${userToken}`);
      expect(reversedDates.status).toBe(400);
    });
  });

  describe('PUT /api/events/:id & DELETE /api/events/:id', () => {
    it('allows ADMIN metadata updates while preserving inventory, enforcing authorization, conflicts, and 404s', async () => {
      const firstRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}UPD-1`,
          name: 'Initial Event',
          venue: 'Initial Venue',
          category: 'Workshop',
          eventDate: futureIso(14),
          price: 200,
          totalSeats: 100,
        });
      const firstId = firstRes.body.event.id as string;
      await query('UPDATE events SET available_seats = 35 WHERE id = $1', [firstId]);

      const secondRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}UPD-2`,
          name: 'Second Event',
          venue: 'Second Venue',
          category: 'Workshop',
          eventDate: futureIso(16),
          price: 300,
          totalSeats: 80,
        });
      expect(secondRes.status).toBe(201);

      const forbiddenRes = await request(app)
        .put(`/api/events/${firstId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'User Edit Attempt' });
      expect(forbiddenRes.status).toBe(403);

      const seatTamperRes = await request(app)
        .put(`/api/events/${firstId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ availableSeats: 100 });
      expect(seatTamperRes.status).toBe(400);

      const updateRes = await request(app)
        .put(`/api/events/${firstId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Updated Workshop', price: '275.5' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.event).toMatchObject({
        id: firstId,
        name: 'Updated Workshop',
        price: '275.50',
        totalSeats: 100,
        availableSeats: 35,
      });

      const duplicateRes = await request(app)
        .put(`/api/events/${firstId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: `${TEST_CODE_PREFIX}UPD-2` });
      expect(duplicateRes.status).toBe(409);

      const missingRes = await request(app)
        .put(`/api/events/${MISSING_EVENT_ID}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Nonexistent' });
      expect(missingRes.status).toBe(404);
    });

    it('allows ADMIN deletion with HTTP 204, enforces authorization, 404, and protects booking history with 409', async () => {
      const deletableRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}DEL-1`,
          name: 'Deletable Event',
          venue: 'Arena X',
          category: 'Theatre',
          eventDate: futureIso(18),
          price: 120,
          totalSeats: 60,
        });
      const deletableId = deletableRes.body.event.id as string;

      const forbiddenDelete = await request(app)
        .delete(`/api/events/${deletableId}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(forbiddenDelete.status).toBe(403);

      const deleteOk = await request(app)
        .delete(`/api/events/${deletableId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteOk.status).toBe(204);

      const deleteMissing = await request(app)
        .delete(`/api/events/${deletableId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteMissing.status).toBe(404);

      const bookedRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: `${TEST_CODE_PREFIX}DEL-BOOKED`,
          name: 'Event With Bookings',
          venue: 'Arena Y',
          category: 'Theatre',
          eventDate: futureIso(20),
          price: 150,
          totalSeats: 60,
        });
      const bookedId = bookedRes.body.event.id as string;

      await query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status)
         VALUES ($1, $2, $3, $4, $5, 'CONFIRMED')`,
        [userId, bookedId, 1, '150.00', '150.00'],
      );

      const conflictDelete = await request(app)
        .delete(`/api/events/${bookedId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(conflictDelete.status).toBe(409);

      const stillExists = await query('SELECT id FROM events WHERE id = $1', [bookedId]);
      expect(stillExists.rowCount).toBe(1);
    });
  });
});
