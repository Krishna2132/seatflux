import { describe, expect, it, vi } from 'vitest';
import { query } from '../../src/config/database';
import { checkDatabaseConnection } from '../../src/services/database-health.service';

vi.mock('../../src/config/database', () => ({
  query: vi.fn(),
}));

describe('checkDatabaseConnection', () => {
  it('returns connected: true when SELECT 1 succeeds using the default pool query', async () => {
    const mockedQuery = vi.mocked(query);
    mockedQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] } as never);

    const result = await checkDatabaseConnection();

    expect(mockedQuery).toHaveBeenCalledWith('SELECT 1');
    expect(result).toEqual({ connected: true });
  });

  it('returns connected: true when an injected query function succeeds', async () => {
    const queryFn = vi.fn().mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

    const result = await checkDatabaseConnection(queryFn);

    expect(queryFn).toHaveBeenCalledWith('SELECT 1');
    expect(result).toEqual({ connected: true });
  });

  it('returns connected: false with a safe error when the database query fails', async () => {
    const queryFn = vi.fn().mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:5432'));

    const result = await checkDatabaseConnection(queryFn);

    expect(result).toEqual({
      connected: false,
      error: 'Database connection unavailable',
    });
  });

  it('handles non-Error rejections safely without throwing', async () => {
    const queryFn = vi.fn().mockRejectedValueOnce('socket hang up');

    const result = await checkDatabaseConnection(queryFn);

    expect(result).toEqual({
      connected: false,
      error: 'Database connection unavailable',
    });
  });

  it('does not leak database credentials or connection strings in the returned error', async () => {
    const sensitiveMessage =
      'authentication failed for postgresql://seatflux:secret_password_123@db.internal:5432/seatflux_db';
    const queryFn = vi.fn().mockRejectedValueOnce(new Error(sensitiveMessage));

    const result = await checkDatabaseConnection(queryFn);
    const serialized = JSON.stringify(result);

    expect(result.connected).toBe(false);
    expect(serialized).not.toContain('secret_password_123');
    expect(serialized).not.toContain('postgresql://');
    expect(serialized).not.toContain('db.internal');
  });
});
