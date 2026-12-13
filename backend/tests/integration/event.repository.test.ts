import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  findEventById,
  listUpcomingEvents,
  searchUpcomingEvents,
  updateEvent,
} from '../../src/repositories/event.repository';

const TEST_CODE_PREFIX = 'EVT-REPO-';
const TEST_USER_EMAIL = 'booking-guard@event-repo.seatflux.test';

function futureIsoDate(daysAhead: number, hourUtc = 12): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysAhead);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date;
}

describe('event repository (seatflux_test)', () => {
  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run repository tests against unexpected database: ${dbCheck.rows[0]?.db}`,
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
          OR user_id IN (SELECT id FROM users WHERE email = $2)`,
      [`${TEST_CODE_PREFIX}%`, TEST_USER_EMAIL],
    );
    await query('DELETE FROM events WHERE event_code LIKE $1', [`${TEST_CODE_PREFIX}%`]);
    await query('DELETE FROM users WHERE email = $1', [TEST_USER_EMAIL]);
  }

  beforeEach(async () => {
    await cleanupTestFixtures();
  });

  afterEach(async () => {
    await cleanupTestFixtures();
  });

  afterAll(async () => {
    await closePool();
  });

  it('creates an event with initial seat inventory equal to total_seats and finds it by ID', async () => {
    const eventDate = futureIsoDate(10);

    const created = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}001`,
      name: 'Technology Summit',
      description: 'Annual architecture and backend summit',
      venue: 'Mumbai Convention Centre',
      category: 'Conference',
      eventDate,
      price: '499.00',
      totalSeats: 120,
    });

    expect(created.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(created.event_code).toBe(`${TEST_CODE_PREFIX}001`);
    expect(created.total_seats).toBe(120);
    expect(created.available_seats).toBe(120);
    expect(created.price).toBe('499.00');
    expect(created.created_at).toBeInstanceOf(Date);
    expect(created.updated_at).toBeInstanceOf(Date);

    const found = await findEventById(created.id);
    expect(found).toEqual(created);

    const missing = await findEventById('00000000-0000-4000-8000-000000000000');
    expect(missing).toBeNull();
  });

  it('rejects duplicate event codes with HTTP 409 conflict status', async () => {
    await createEvent({
      eventCode: `${TEST_CODE_PREFIX}DUP`,
      name: 'First Event',
      description: null,
      venue: 'Main Arena',
      category: 'Concert',
      eventDate: futureIsoDate(12),
      price: '100.00',
      totalSeats: 50,
    });

    let caught: unknown;
    try {
      await createEvent({
        eventCode: `${TEST_CODE_PREFIX}DUP`,
        name: 'Duplicate Event',
        description: null,
        venue: 'Second Arena',
        category: 'Concert',
        eventDate: futureIsoDate(15),
        price: '150.00',
        totalSeats: 80,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as { statusCode?: number }).statusCode).toBe(409);
  });

  it('lists upcoming events sorted chronologically including sold-out events while excluding past events', async () => {
    const later = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}LATER`,
      name: 'Later Concert',
      description: null,
      venue: 'Arena B',
      category: 'Concert',
      eventDate: futureIsoDate(20, 18),
      price: '199.00',
      totalSeats: 100,
    });

    const soldOutSoon = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SOLDOUT`,
      name: 'Sold Out Tie Date A',
      description: null,
      venue: 'Arena A',
      category: 'Sports',
      eventDate: futureIsoDate(5, 14),
      price: '250.00',
      totalSeats: 50,
    });
    await query('UPDATE events SET available_seats = 0 WHERE id = $1', [soldOutSoon.id]);

    const tieDateB = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}TIE`,
      name: 'Tie Date B',
      description: null,
      venue: 'Arena C',
      category: 'Sports',
      eventDate: futureIsoDate(5, 14),
      price: '260.00',
      totalSeats: 60,
    });

    const pastDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await query(
      `INSERT INTO events (
         event_code, name, description, venue, category, event_date, price, total_seats, available_seats
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        `${TEST_CODE_PREFIX}PAST`,
        'Archived Past Event',
        null,
        'Old Venue',
        'Workshop',
        pastDate,
        '50.00',
        30,
        10,
      ],
    );

    const upcoming = await listUpcomingEvents();
    const scoped = upcoming.filter((event) => event.event_code.startsWith(TEST_CODE_PREFIX));

    expect(scoped.map((event) => event.event_code)).not.toContain(`${TEST_CODE_PREFIX}PAST`);
    expect(scoped).toHaveLength(3);

    const expectedFirstTwoIds = [soldOutSoon.id, tieDateB.id].sort((a, b) => a.localeCompare(b));
    expect(scoped.slice(0, 2).map((event) => event.id)).toEqual(expectedFirstTwoIds);
    expect(scoped[2]?.id).toBe(later.id);
    expect(scoped.some((event) => event.available_seats === 0)).toBe(true);
  });

  it('searches upcoming events using individual, combined, case-insensitive, and literal wildcard filters', async () => {
    const day10 = futureIsoDate(10, 15);
    const day20 = futureIsoDate(20, 15);
    const day30 = futureIsoDate(30, 15);

    await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SRCH-1`,
      name: '100% Acoustic Technology Night',
      description: 'Live tech talk and music',
      venue: 'Mumbai Convention Centre',
      category: 'Conference',
      eventDate: day10,
      price: '500.00',
      totalSeats: 200,
    });

    await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SRCH-2`,
      name: '100 Days A_B Jazz Festival',
      description: 'Jazz and food festival',
      venue: 'Bengaluru Amphitheatre',
      category: 'Festival',
      eventDate: day20,
      price: '900.00',
      totalSeats: 150,
    });

    await createEvent({
      eventCode: `${TEST_CODE_PREFIX}SRCH-3`,
      name: 'Systems Engineering Forum',
      description: null,
      venue: 'Mumbai Tech Park',
      category: 'Conference',
      eventDate: day30,
      price: '1500.00',
      totalSeats: 100,
    });

    const byNameCaseInsensitive = await searchUpcomingEvents({ name: 'acoustic technology' });
    expect(
      byNameCaseInsensitive
        .filter((event) => event.event_code.startsWith(TEST_CODE_PREFIX))
        .map((event) => event.event_code),
    ).toEqual([`${TEST_CODE_PREFIX}SRCH-1`]);

    const byVenueCaseInsensitive = await searchUpcomingEvents({ venue: 'bengaluru' });
    expect(
      byVenueCaseInsensitive
        .filter((event) => event.event_code.startsWith(TEST_CODE_PREFIX))
        .map((event) => event.event_code),
    ).toEqual([`${TEST_CODE_PREFIX}SRCH-2`]);

    const byCategoryCaseInsensitive = await searchUpcomingEvents({ category: 'conference' });
    expect(
      byCategoryCaseInsensitive
        .filter((event) => event.event_code.startsWith(TEST_CODE_PREFIX))
        .map((event) => event.event_code),
    ).toEqual([`${TEST_CODE_PREFIX}SRCH-1`, `${TEST_CODE_PREFIX}SRCH-3`]);

    const byCombinedFilters = await searchUpcomingEvents({
      venue: 'mumbai',
      category: 'CONFERENCE',
      startDate: futureIsoDate(5),
      endDate: day20,
      minPrice: '400.00',
      maxPrice: '600.00',
    });
    expect(
      byCombinedFilters
        .filter((event) => event.event_code.startsWith(TEST_CODE_PREFIX))
        .map((event) => event.event_code),
    ).toEqual([`${TEST_CODE_PREFIX}SRCH-1`]);

    const literalPercent = await searchUpcomingEvents({ name: '100%' });
    expect(
      literalPercent
        .filter((event) => event.event_code.startsWith(TEST_CODE_PREFIX))
        .map((event) => event.event_code),
    ).toEqual([`${TEST_CODE_PREFIX}SRCH-1`]);

    const literalUnderscore = await searchUpcomingEvents({ name: 'A_B' });
    expect(
      literalUnderscore
        .filter((event) => event.event_code.startsWith(TEST_CODE_PREFIX))
        .map((event) => event.event_code),
    ).toEqual([`${TEST_CODE_PREFIX}SRCH-2`]);

    const sqlInjectionAttempt = await searchUpcomingEvents({
      name: "'; DROP TABLE events; --",
    });
    expect(sqlInjectionAttempt).toEqual([]);

    const noMatches = await searchUpcomingEvents({ category: 'NonExistentCategoryXYZ' });
    expect(noMatches).toEqual([]);
  });

  it('updates event metadata while preserving seat inventory, created_at, and event code uniqueness', async () => {
    const first = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}UPD-1`,
      name: 'Original Title',
      description: 'Original Description',
      venue: 'Original Venue',
      category: 'Workshop',
      eventDate: futureIsoDate(15),
      price: '200.00',
      totalSeats: 100,
    });
    await query('UPDATE events SET available_seats = 42 WHERE id = $1', [first.id]);

    const second = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}UPD-2`,
      name: 'Other Event',
      description: null,
      venue: 'Other Venue',
      category: 'Workshop',
      eventDate: futureIsoDate(18),
      price: '120.00',
      totalSeats: 50,
    });

    const updated = await updateEvent(first.id, {
      name: 'Updated Title',
      description: null,
      price: '249.50',
    });

    expect(updated).not.toBeNull();
    expect(updated?.name).toBe('Updated Title');
    expect(updated?.description).toBeNull();
    expect(updated?.price).toBe('249.50');
    expect(updated?.total_seats).toBe(100);
    expect(updated?.available_seats).toBe(42);
    expect(updated?.created_at.getTime()).toBe(first.created_at.getTime());
    expect(updated?.updated_at.getTime()).toBeGreaterThanOrEqual(first.updated_at.getTime());

    let duplicateUpdateError: unknown;
    try {
      await updateEvent(first.id, { eventCode: second.event_code });
    } catch (error) {
      duplicateUpdateError = error;
    }
    expect(duplicateUpdateError).toBeInstanceOf(Error);
    expect((duplicateUpdateError as { statusCode?: number }).statusCode).toBe(409);

    const missingUpdate = await updateEvent('00000000-0000-4000-8000-000000000000', {
      name: 'Ghost',
    });
    expect(missingUpdate).toBeNull();
  });

  it('deletes unused events and blocks deleting events that have booking history with HTTP 409', async () => {
    const deletable = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}DEL-1`,
      name: 'Deletable Event',
      description: null,
      venue: 'Hall A',
      category: 'Concert',
      eventDate: futureIsoDate(22),
      price: '80.00',
      totalSeats: 40,
    });

    expect(await deleteEvent(deletable.id)).toBe(true);
    expect(await findEventById(deletable.id)).toBeNull();
    expect(await deleteEvent('00000000-0000-4000-8000-000000000000')).toBe(false);

    const protectedEvent = await createEvent({
      eventCode: `${TEST_CODE_PREFIX}DEL-GUARD`,
      name: 'Booked Event',
      description: null,
      venue: 'Hall B',
      category: 'Concert',
      eventDate: futureIsoDate(25),
      price: '300.00',
      totalSeats: 80,
    });

    const userResult = await query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'USER')
       RETURNING id`,
      ['Booking Guard User', TEST_USER_EMAIL, '$2b$04$examplehashvalueforintegrationtest'],
    );
    const userId = userResult.rows[0].id;

    await query(
      `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status)
       VALUES ($1, $2, $3, $4, $5, 'CONFIRMED')`,
      [userId, protectedEvent.id, 2, '300.00', '600.00'],
    );

    let deleteConflictError: unknown;
    try {
      await deleteEvent(protectedEvent.id);
    } catch (error) {
      deleteConflictError = error;
    }

    expect(deleteConflictError).toBeInstanceOf(Error);
    expect((deleteConflictError as { statusCode?: number }).statusCode).toBe(409);
    expect(await findEventById(protectedEvent.id)).not.toBeNull();
  });

  describe('addEventSeats (seatflux_test)', () => {
    it('atomically increments total_seats and available_seats, restores sold-out events, and preserves bookings and price', async () => {
      const event = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}SEATS-OK`,
        name: 'Expandable Conference',
        description: null,
        venue: 'Main Hall',
        category: 'Conference',
        eventDate: futureIsoDate(20),
        price: '199.99',
        totalSeats: 100,
      });
      await query('UPDATE events SET available_seats = 0 WHERE id = $1', [event.id]);

      const userResult = await query<{ id: string }>(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'USER')
         RETURNING id`,
        ['Seat Guard User', TEST_USER_EMAIL, '$2b$04$examplehashvalueforintegrationtest'],
      );
      const userId = userResult.rows[0].id;

      const bookingResult = await query<{ id: string }>(
        `INSERT INTO bookings (user_id, event_id, tickets, unit_price, total_price, status)
         VALUES ($1, $2, $3, $4, $5, 'CONFIRMED')
         RETURNING id`,
        [userId, event.id, 100, '199.99', '19999.00'],
      );

      const updated = await addEventSeats(event.id, 50);

      expect(updated).not.toBeNull();
      expect(updated?.total_seats).toBe(150);
      expect(updated?.available_seats).toBe(50);
      expect((updated?.total_seats ?? 0) - (updated?.available_seats ?? 0)).toBe(100);
      expect(updated?.price).toBe('199.99');

      const bookingCheck = await query<{ tickets: number; total_price: string }>(
        'SELECT tickets, total_price FROM bookings WHERE id = $1',
        [bookingResult.rows[0].id],
      );
      expect(bookingCheck.rows[0]).toEqual({ tickets: 100, total_price: '19999.00' });
    });

    it('returns null for nonexistent event and rejects integer overflow (409) and started events (409) without partial changes', async () => {
      const missing = await addEventSeats('00000000-0000-4000-8000-000000000000', 25);
      expect(missing).toBeNull();

      const nearMax = await createEvent({
        eventCode: `${TEST_CODE_PREFIX}SEATS-MAX`,
        name: 'Near Capacity Limit',
        description: null,
        venue: 'Mega Arena',
        category: 'Concert',
        eventDate: futureIsoDate(22),
        price: '100.00',
        totalSeats: 2147483640,
      });

      let overflowError: unknown;
      try {
        await addEventSeats(nearMax.id, 10);
      } catch (error) {
        overflowError = error;
      }
      expect(overflowError).toBeInstanceOf(Error);
      expect((overflowError as { statusCode?: number }).statusCode).toBe(409);

      const nearMaxAfter = await findEventById(nearMax.id);
      expect(nearMaxAfter?.total_seats).toBe(2147483640);
      expect(nearMaxAfter?.available_seats).toBe(2147483640);

      const pastInsert = await query<{ id: string }>(
        `INSERT INTO events (
           event_code, name, description, venue, category, event_date, price, total_seats, available_seats
         ) VALUES ($1, $2, $3, $4, $5, NOW() - INTERVAL '1 hour', $6, $7, $8)
         RETURNING id`,
        [`${TEST_CODE_PREFIX}SEATS-PAST`, 'Past Event', null, 'Hall P', 'Workshop', '50.00', 30, 10],
      );

      let pastError: unknown;
      try {
        await addEventSeats(pastInsert.rows[0].id, 15);
      } catch (error) {
        pastError = error;
      }
      expect(pastError).toBeInstanceOf(Error);
      expect((pastError as { statusCode?: number }).statusCode).toBe(409);

      const pastAfter = await findEventById(pastInsert.rows[0].id);
      expect(pastAfter?.total_seats).toBe(30);
      expect(pastAfter?.available_seats).toBe(10);
    });
  });
});
