import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';

interface PgIndexRow {
  tablename: string;
  indexname: string;
  indexdef: string;
}

describe('database indexes (seatflux_test)', () => {
  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run index tests against unexpected database: ${dbCheck.rows[0]?.db}`,
      );
    }

    await runMigrations({
      migrationsDir: path.resolve(__dirname, '../../database/migrations'),
    });
  });

  afterAll(async () => {
    await closePool();
  });

  async function getTableIndexes(tableName: string): Promise<Map<string, string>> {
    const result = await query<PgIndexRow>(
      `SELECT tablename, indexname, indexdef
       FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = $1`,
      [tableName],
    );

    const map = new Map<string, string>();
    for (const row of result.rows) {
      map.set(row.indexname, row.indexdef);
    }
    return map;
  }

  it('defines query indexes on events for date, category, venue, and price filtering', async () => {
    const eventIndexes = await getTableIndexes('events');

    expect(eventIndexes.get('idx_events_event_date')).toContain('(event_date)');
    expect(eventIndexes.get('idx_events_category_event_date')).toContain('lower(');
    expect(eventIndexes.get('idx_events_category_event_date')).toContain('event_date');
    expect(eventIndexes.get('idx_events_venue_lower')).toContain('lower(');
    expect(eventIndexes.get('idx_events_price')).toContain('(price)');
  });

  it('defines query indexes on bookings for user history and event/status lookups', async () => {
    const bookingIndexes = await getTableIndexes('bookings');

    expect(bookingIndexes.get('idx_bookings_user_id_booked_at')).toContain('user_id');
    expect(bookingIndexes.get('idx_bookings_user_id_booked_at')).toContain('booked_at DESC');
    expect(bookingIndexes.get('idx_bookings_event_id_status')).toContain('event_id, status');
  });

  it('avoids duplicate indexes on unique email and event_code columns', async () => {
    const userIndexes = await getTableIndexes('users');
    const eventIndexes = await getTableIndexes('events');

    const userEmailIndexes = Array.from(userIndexes.values()).filter((def) =>
      def.toLowerCase().includes('email'),
    );
    const eventCodeIndexes = Array.from(eventIndexes.values()).filter((def) =>
      def.toLowerCase().includes('event_code'),
    );

    expect(userEmailIndexes).toHaveLength(1);
    expect(eventCodeIndexes).toHaveLength(1);
  });
});
