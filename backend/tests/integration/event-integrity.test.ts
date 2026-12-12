import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { closePool, getClient, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';
import { createAdminUser, createUser } from '../../src/repositories/user.repository';
import { signAccessToken } from '../../src/utils/jwt';
import { hashPassword } from '../../src/utils/password';

const TEST_EMAIL_DOMAIN = '@event-integrity.seatflux.test';
const TEST_CODE_PREFIX = 'EVT-INT-';

function futureIso(daysAhead: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysAhead);
  date.setUTCHours(15, 0, 0, 0);
  return date.toISOString();
}

describe('Event uniqueness, concurrency, and inventory integrity (seatflux_test)', () => {
  let adminToken: string;
  let userId: string;

  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run integrity tests against unexpected database: ${dbCheck.rows[0]?.db}`,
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

    const passwordHash = await hashPassword('EventIntegrityPass123');
    const admin = await createAdminUser({
      name: 'Integrity Admin',
      email: `admin${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });
    const user = await createUser({
      name: 'Integrity User',
      email: `user${TEST_EMAIL_DOMAIN}`,
      passwordHash,
    });

    userId = user.id;
    adminToken = signAccessToken({ id: admin.id, role: 'ADMIN' });
  });

  afterEach(async () => {
    await cleanupTestFixtures();
  });

  afterAll(async () => {
    await closePool();
  });

  it('allows only one concurrent POST /api/events for case-equivalent event codes and rejects others with 409', async () => {
    const codeVariants = [
      `${TEST_CODE_PREFIX.toLowerCase()}conc-01`,
      `  ${TEST_CODE_PREFIX}CONC-01  `,
      `Evt-Int-Conc-01`,
    ];

    const responses = await Promise.all(
      codeVariants.map((eventCode, index) =>
        request(app)
          .post('/api/events')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            eventCode,
            name: `Concurrent Event ${index + 1}`,
            venue: 'Integrity Arena',
            category: 'Conference',
            eventDate: futureIso(12),
            price: 350,
            totalSeats: 100,
          }),
      ),
    );

    const statuses = responses.map((res) => res.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409]);

    const stored = await query<{ id: string }>(
      'SELECT id FROM events WHERE event_code = $1',
      [`${TEST_CODE_PREFIX}CONC-01`],
    );
    expect(stored.rowCount).toBe(1);
  });

  it('enforces event code uniqueness cleanly across concurrent PUT /api/events/:id updates', async () => {
    const eventARes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: `${TEST_CODE_PREFIX}UPD-A`,
        name: 'Event A',
        venue: 'Hall A',
        category: 'Concert',
        eventDate: futureIso(15),
        price: 200,
        totalSeats: 80,
      });
    const eventBRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: `${TEST_CODE_PREFIX}UPD-B`,
        name: 'Event B',
        venue: 'Hall B',
        category: 'Concert',
        eventDate: futureIso(16),
        price: 220,
        totalSeats: 80,
      });

    const eventAId = eventARes.body.event.id as string;
    const eventBId = eventBRes.body.event.id as string;
    const targetSharedCode = `${TEST_CODE_PREFIX}SHARED`;

    const updates = await Promise.all([
      request(app)
        .put(`/api/events/${eventAId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: targetSharedCode }),
      request(app)
        .put(`/api/events/${eventBId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: targetSharedCode.toLowerCase() }),
    ]);

    const statuses = updates.map((res) => res.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const sharedRows = await query<{ id: string }>(
      'SELECT id FROM events WHERE event_code = $1',
      [targetSharedCode],
    );
    expect(sharedRows.rowCount).toBe(1);
  });

  it('preserves seat inventory and historical booking prices across metadata updates and blocks inventory tampering', async () => {
    const createRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: `${TEST_CODE_PREFIX}PRICE-01`,
        name: 'Snapshot Preservation Event',
        venue: 'Main Auditorium',
        category: 'Theatre',
        eventDate: futureIso(20),
        price: '500.00',
        totalSeats: 100,
      });
    const eventId = createRes.body.event.id as string;

    await query('UPDATE events SET available_seats = 37 WHERE id = $1', [eventId]);

    const bookingInsert = await query<{ id: string }>(
      `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status)
       VALUES ($1, $2, $3, $4, $5, 'CONFIRMED')
       RETURNING id`,
      [userId, eventId, 3, '500.00', '1500.00'],
    );
    const bookingId = bookingInsert.rows[0].id;

    const tamperRes = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ totalSeats: 500, availableSeats: 500 });
    expect(tamperRes.status).toBe(400);

    const updateRes = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Updated Snapshot Event',
        price: '899.99',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.event).toMatchObject({
      name: 'Updated Snapshot Event',
      price: '899.99',
      totalSeats: 100,
      availableSeats: 37,
    });

    const bookingRow = await query<{ unit_price: string; total_price: string }>(
      'SELECT unit_price, total_price FROM bookings WHERE id = $1',
      [bookingId],
    );
    expect(bookingRow.rows[0]).toEqual({
      unit_price: '500.00',
      total_price: '1500.00',
    });
  });

  it('prevents deleting events referenced by historical cancelled bookings and resolves concurrent booking/deletion races with 409', async () => {
    const cancelledHistoryRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: `${TEST_CODE_PREFIX}CANCELLED-HIST`,
        name: 'Event With Cancelled Booking',
        venue: 'Hall C',
        category: 'Workshop',
        eventDate: futureIso(18),
        price: 150,
        totalSeats: 40,
      });
    const cancelledEventId = cancelledHistoryRes.body.event.id as string;

    await query(
      `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status, cancelled_at)
       VALUES ($1, $2, $3, $4, $5, 'CANCELLED', NOW())`,
      [userId, cancelledEventId, 2, '150.00', '300.00'],
    );

    const deleteCancelledHistoryRes = await request(app)
      .delete(`/api/events/${cancelledEventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleteCancelledHistoryRes.status).toBe(409);

    const raceEventRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: `${TEST_CODE_PREFIX}DEL-RACE`,
        name: 'Concurrent Delete Race Event',
        venue: 'Hall D',
        category: 'Concert',
        eventDate: futureIso(22),
        price: 250,
        totalSeats: 60,
      });
    const raceEventId = raceEventRes.body.event.id as string;

    const bookingClient = await getClient();
    try {
      await bookingClient.query('BEGIN');
      await bookingClient.query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status)
         VALUES ($1, $2, $3, $4, $5, 'CONFIRMED')`,
        [userId, raceEventId, 1, '250.00', '250.00'],
      );

      const pendingDelete = request(app)
        .delete(`/api/events/${raceEventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .then((res) => res);

      await new Promise((resolve) => setTimeout(resolve, 150));
      await bookingClient.query('COMMIT');

      const deleteResult = await pendingDelete;
      expect(deleteResult.status).toBe(409);
    } finally {
      await bookingClient.query('ROLLBACK').catch(() => undefined);
      bookingClient.release();
    }

    const eventCheck = await query('SELECT id FROM events WHERE id = $1', [raceEventId]);
    expect(eventCheck.rowCount).toBe(1);
  });
});
