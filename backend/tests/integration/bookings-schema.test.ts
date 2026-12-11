import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEST_EMAIL_DOMAIN = '@bookings-schema.seatflux.test';
const TEST_EVENT_PREFIX = 'EVT-BOOK-SCHEMA-';

interface BookingRow {
  id: string;
  user_id: string;
  event_id: string;
  tickets: number;
  unit_price: string;
  total_price: string;
  status: string;
  booked_at: Date;
  cancelled_at: Date | null;
  updated_at: Date;
}

async function createFixtureUser(suffix: string): Promise<string> {
  const result = await query<{ id: string }>(
    `INSERT INTO users (name, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [`Test User ${suffix}`, `user-${suffix}${TEST_EMAIL_DOMAIN}`, '$2b$10$hashplaceholder'],
  );
  return result.rows[0].id;
}

async function createFixtureEvent(suffix: string, price = '50.00'): Promise<string> {
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const result = await query<{ id: string }>(
    `INSERT INTO events (
       event_code, name, venue, category, event_date, price, total_seats, available_seats
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      `${TEST_EVENT_PREFIX}${suffix}`,
      `Fixture Event ${suffix}`,
      'Main Hall',
      'Concert',
      futureDate,
      price,
      100,
      100,
    ],
  );
  return result.rows[0].id;
}

describe('bookings table schema (seatflux_test)', () => {
  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run schema tests against unexpected database: ${dbCheck.rows[0]?.db}`,
      );
    }

    await runMigrations({
      migrationsDir: path.resolve(__dirname, '../../database/migrations'),
    });
  });

  async function cleanupFixtures(): Promise<void> {
    await query(
      `DELETE FROM bookings
       WHERE user_id IN (SELECT id FROM users WHERE email ILIKE $1)
          OR event_id IN (SELECT id FROM events WHERE event_code LIKE $2)`,
      [`%${TEST_EMAIL_DOMAIN}`, `${TEST_EVENT_PREFIX}%`],
    ).catch((error: unknown) => {
      if (typeof error !== 'object' || error === null || (error as { code?: string }).code !== '42P01') {
        throw error;
      }
    });
    await query('DELETE FROM events WHERE event_code LIKE $1', [`${TEST_EVENT_PREFIX}%`]);
    await query('DELETE FROM users WHERE email ILIKE $1', [`%${TEST_EMAIL_DOMAIN}`]);
  }

  beforeEach(async () => {
    await cleanupFixtures();
  });

  afterEach(async () => {
    await cleanupFixtures();
  });

  afterAll(async () => {
    await closePool();
  });

  it('inserts valid bookings with default CONFIRMED status and allows multiple bookings per user and event', async () => {
    const userId = await createFixtureUser('valid');
    const eventId = await createFixtureEvent('VALID', '45.50');

    const first = await query<BookingRow>(
      `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [userId, eventId, 2, '45.50', '91.00'],
    );

    const second = await query<BookingRow>(
      `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [userId, eventId, 1, '45.50', '45.50'],
    );

    const booking = first.rows[0];
    expect(booking).toBeDefined();
    expect(booking?.id).toMatch(UUID_REGEX);
    expect(booking?.user_id).toBe(userId);
    expect(booking?.event_id).toBe(eventId);
    expect(booking?.tickets).toBe(2);
    expect(booking?.unit_price).toBe('45.50');
    expect(booking?.total_price).toBe('91.00');
    expect(booking?.status).toBe('CONFIRMED');
    expect(booking?.booked_at).toBeInstanceOf(Date);
    expect(booking?.cancelled_at).toBeNull();
    expect(booking?.updated_at).toBeInstanceOf(Date);
    expect(second.rows[0]?.id).toMatch(UUID_REGEX);
  });

  it('rejects invalid user_id and invalid event_id foreign keys', async () => {
    const userId = await createFixtureUser('fk');
    const eventId = await createFixtureEvent('FK');
    const missingUuid = '00000000-0000-4000-8000-000000000000';

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [missingUuid, eventId, 1, '50.00', '50.00'],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, missingUuid, 1, '50.00', '50.00'],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('rejects zero and negative ticket quantities', async () => {
    const userId = await createFixtureUser('tickets');
    const eventId = await createFixtureEvent('TICKETS');

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, eventId, 0, '50.00', '0.00'],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, eventId, -2, '50.00', '50.00'],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects invalid booking status and negative monetary values', async () => {
    const userId = await createFixtureUser('checks');
    const eventId = await createFixtureEvent('CHECKS');

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, eventId, 1, '50.00', '50.00', 'PENDING'],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, eventId, 1, '-1.00', '50.00'],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, eventId, 1, '50.00', '-50.00'],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('enforces cancellation timestamp consistency with booking status', async () => {
    const userId = await createFixtureUser('cancel');
    const eventId = await createFixtureEvent('CANCEL');
    const now = new Date();

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status, cancelled_at)
         VALUES ($1, $2, $3, $4, $5, 'CONFIRMED', $6)`,
        [userId, eventId, 1, '50.00', '50.00', now],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      query(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status, cancelled_at)
         VALUES ($1, $2, $3, $4, $5, 'CANCELLED', NULL)`,
        [userId, eventId, 1, '50.00', '50.00'],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    const created = await query<{ id: string }>(
      `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [userId, eventId, 1, '50.00', '50.00'],
    );

    const cancelled = await query<BookingRow>(
      `UPDATE bookings
       SET status = 'CANCELLED', cancelled_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING status, cancelled_at`,
      [created.rows[0].id],
    );

    expect(cancelled.rows[0]?.status).toBe('CANCELLED');
    expect(cancelled.rows[0]?.cancelled_at).toBeInstanceOf(Date);
  });

  it('preserves historical booking prices independently of later event price changes', async () => {
    const userId = await createFixtureUser('price');
    const eventId = await createFixtureEvent('PRICE', '75.00');

    const created = await query<{ id: string }>(
      `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [userId, eventId, 2, '75.00', '150.00'],
    );

    await query('UPDATE events SET price = $1 WHERE id = $2', ['120.00', eventId]);

    const fetched = await query<{ unit_price: string; total_price: string }>(
      'SELECT unit_price, total_price FROM bookings WHERE id = $1',
      [created.rows[0].id],
    );

    expect(fetched.rows[0]).toEqual({
      unit_price: '75.00',
      total_price: '150.00',
    });
  });

  it('prevents cascading deletion of users or events that have existing bookings', async () => {
    const userId = await createFixtureUser('restrict');
    const eventId = await createFixtureEvent('RESTRICT');

    await query(
      `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, eventId, 1, '50.00', '50.00'],
    );

    await expect(query('DELETE FROM users WHERE id = $1', [userId])).rejects.toMatchObject({
      code: '23503',
    });

    await expect(query('DELETE FROM events WHERE id = $1', [eventId])).rejects.toMatchObject({
      code: '23503',
    });
  });
});
