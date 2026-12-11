import { afterAll, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/config/database';
import { checkDatabaseConnection } from '../../src/services/database-health.service';

describe('PostgreSQL integration (seatflux_test)', () => {
  afterAll(async () => {
    await closePool();
  });

  it('connects to PostgreSQL and executes SELECT 1', async () => {
    const response = await query<{ result: number }>('SELECT 1 AS result');

    expect(response.rows[0]?.result).toBe(1);
  });

  it('connects strictly to the seatflux_test database', async () => {
    const response = await query<{ database_name: string }>(
      'SELECT current_database() AS database_name',
    );

    expect(response.rows[0]?.database_name).toBe('seatflux_test');
  });

  it('verifies checkDatabaseConnection returns connected: true against PostgreSQL', async () => {
    const health = await checkDatabaseConnection();

    expect(health).toEqual({ connected: true });
  });
});
