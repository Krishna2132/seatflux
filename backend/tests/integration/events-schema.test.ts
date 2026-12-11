import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEST_CODE_PREFIX = 'EVT-SCHEMA-';

interface EventRow {
  id: string;
  event_code: string;
  name: string;
  description: string | null;
  venue: string;
  category: string;
  event_date: Date;
  price: string;
  total_seats: number;
  available_seats: number;
  created_at: Date;
  updated_at: Date;
}

describe('events table schema (seatflux_test)', () => {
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

  afterEach(async () => {
    await query('DELETE FROM events WHERE event_code LIKE $1', [`${TEST_CODE_PREFIX}%`]);
  });

  afterAll(async () => {
    await closePool();
  });

  it('inserts a valid event with automatic UUID, timestamps, and optional description', async () => {
    const eventDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const result = await query<EventRow>(
      `INSERT INTO events (
         event_code, name, description, venue, category, event_date, price, total_seats, available_seats
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        `${TEST_CODE_PREFIX}001`,
        'SeatFlux Launch Concert',
        null,
        'Mumbai Arena',
        'Concert',
        eventDate,
        '49.99',
        200,
        200,
      ],
    );

    const event = result.rows[0];
    expect(event).toBeDefined();
    expect(event?.id).toMatch(UUID_REGEX);
    expect(event?.event_code).toBe(`${TEST_CODE_PREFIX}001`);
    expect(event?.description).toBeNull();
    expect(event?.price).toBe('49.99');
    expect(event?.total_seats).toBe(200);
    expect(event?.available_seats).toBe(200);
    expect(event?.created_at).toBeInstanceOf(Date);
    expect(event?.updated_at).toBeInstanceOf(Date);
  });

  it('rejects duplicate event_code values with unique_violation', async () => {
    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    await query(
      `INSERT INTO events (
         event_code, name, venue, category, event_date, price, total_seats, available_seats
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [`${TEST_CODE_PREFIX}DUP`, 'Event One', 'Hall A', 'Conference', futureDate, '25.00', 50, 50],
    );

    await expect(
      query(
        `INSERT INTO events (
           event_code, name, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [`${TEST_CODE_PREFIX}DUP`, 'Event Two', 'Hall B', 'Conference', futureDate, '30.00', 60, 60],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('rejects negative ticket prices with check_violation', async () => {
    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);

    await expect(
      query(
        `INSERT INTO events (
           event_code, name, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [`${TEST_CODE_PREFIX}NEGPRICE`, 'Bad Price', 'Venue', 'Workshop', futureDate, '-0.01', 10, 10],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects negative total_seats and negative available_seats', async () => {
    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);

    await expect(
      query(
        `INSERT INTO events (
           event_code, name, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [`${TEST_CODE_PREFIX}NEGTOT`, 'Bad Total', 'Venue', 'Sports', futureDate, '10.00', -1, 0],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      query(
        `INSERT INTO events (
           event_code, name, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [`${TEST_CODE_PREFIX}NEGAVAIL`, 'Bad Avail', 'Venue', 'Sports', futureDate, '10.00', 10, -1],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects available_seats exceeding total_seats', async () => {
    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);

    await expect(
      query(
        `INSERT INTO events (
           event_code, name, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [`${TEST_CODE_PREFIX}OVER`, 'Over Capacity', 'Venue', 'Theatre', futureDate, '15.00', 50, 51],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects NULL values for required event fields', async () => {
    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);

    await expect(
      query(
        `INSERT INTO events (
           event_code, name, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [`${TEST_CODE_PREFIX}NULLNAME`, null, 'Venue', 'Concert', futureDate, '10.00', 10, 10],
      ),
    ).rejects.toMatchObject({ code: '23502' });

    await expect(
      query(
        `INSERT INTO events (
           event_code, name, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [`${TEST_CODE_PREFIX}NULLVENUE`, 'Name', null, 'Concert', futureDate, '10.00', 10, 10],
      ),
    ).rejects.toMatchObject({ code: '23502' });

    await expect(
      query(
        `INSERT INTO events (
           event_code, name, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [`${TEST_CODE_PREFIX}NULLDATE`, 'Name', 'Venue', 'Concert', null, '10.00', 10, 10],
      ),
    ).rejects.toMatchObject({ code: '23502' });
  });

  it('allows zero-availability sold-out events, free events, and past event dates', async () => {
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const result = await query<EventRow>(
      `INSERT INTO events (
         event_code, name, venue, category, event_date, price, total_seats, available_seats
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING price, total_seats, available_seats, event_date`,
      [`${TEST_CODE_PREFIX}SOLDOUT`, 'Sold Out Free Meetup', 'Auditorium', 'Workshop', pastDate, '0.00', 100, 0],
    );

    expect(result.rows[0]?.price).toBe('0.00');
    expect(result.rows[0]?.total_seats).toBe(100);
    expect(result.rows[0]?.available_seats).toBe(0);
    expect(result.rows[0]?.event_date).toBeInstanceOf(Date);
  });

  it('preserves exact decimal monetary precision without floating-point drift', async () => {
    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);

    const result = await query<{ unit: string; multiplied: string }>(
      `INSERT INTO events (
         event_code, name, venue, category, event_date, price, total_seats, available_seats
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING price AS unit, (price * 3)::NUMERIC(10, 2) AS multiplied`,
      [`${TEST_CODE_PREFIX}PREC`, 'Precision Concert', 'Main Stage', 'Concert', futureDate, '19.99', 50, 50],
    );

    expect(result.rows[0]?.unit).toBe('19.99');
    expect(result.rows[0]?.multiplied).toBe('59.97');
  });
});
