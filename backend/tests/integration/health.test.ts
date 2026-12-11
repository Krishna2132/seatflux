import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import app from '../../src/app';
import { checkDatabaseConnection } from '../../src/services/database-health.service';

vi.mock('../../src/services/database-health.service', () => ({
  checkDatabaseConnection: vi.fn(),
}));

describe('GET /api/health', () => {
  it('returns HTTP 200 and connected status when the database is healthy', async () => {
    vi.mocked(checkDatabaseConnection).mockResolvedValueOnce({ connected: true });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      status: 'ok',
      service: 'seatflux-api',
      database: 'connected',
    });
  });

  it('returns HTTP 503 and unavailable status when the database is unavailable', async () => {
    vi.mocked(checkDatabaseConnection).mockResolvedValueOnce({
      connected: false,
      error: 'Database connection unavailable',
    });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(503);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      status: 'error',
      service: 'seatflux-api',
      database: 'unavailable',
    });
  });

  it('is publicly accessible without an Authorization header', async () => {
    vi.mocked(checkDatabaseConnection).mockResolvedValueOnce({ connected: true });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
  });

  it('does not leak internal errors or credentials in unhealthy responses', async () => {
    vi.mocked(checkDatabaseConnection).mockResolvedValueOnce({
      connected: false,
      error: 'postgresql://seatflux:top_secret_pw@db.internal:5432/seatflux_db',
    });

    const response = await request(app).get('/api/health');
    const serialized = JSON.stringify(response.body);

    expect(response.status).toBe(503);
    expect(serialized).not.toContain('top_secret_pw');
    expect(serialized).not.toContain('postgresql://');
    expect(serialized).not.toContain('db.internal');
    expect(response.body).toEqual({
      status: 'error',
      service: 'seatflux-api',
      database: 'unavailable',
    });
  });
});
