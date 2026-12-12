import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticate } from '../../src/middleware/auth.middleware';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { findUserById } from '../../src/repositories/user.repository';
import { UserRecord } from '../../src/types/auth.types';
import { verifyAccessToken } from '../../src/utils/jwt';

vi.mock('../../src/utils/jwt', () => ({
  verifyAccessToken: vi.fn(),
}));

vi.mock('../../src/repositories/user.repository', () => ({
  findUserById: vi.fn(),
}));

const USER_ID = '550e8400-e29b-41d4-a716-446655440000';

function buildUserRecord(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: USER_ID,
    name: 'Sample User',
    email: 'user@example.com',
    password_hash: '$2b$04$hashed',
    role: 'USER',
    created_at: new Date('2026-12-11T00:00:00Z'),
    updated_at: new Date('2026-12-11T00:00:00Z'),
    ...overrides,
  };
}

function createProtectedTestApp() {
  const testApp = express();
  testApp.get('/protected', authenticate, (req, res) => {
    res.status(200).json({ user: req.user });
  });
  testApp.use(errorMiddleware);
  return testApp;
}

describe('authenticate middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects requests without an Authorization header with HTTP 401', async () => {
    const app = createProtectedTestApp();

    const response = await request(app).get('/protected');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Authentication required',
    });
    expect(verifyAccessToken).not.toHaveBeenCalled();
  });

  it('rejects malformed Authorization headers with HTTP 401', async () => {
    const app = createProtectedTestApp();

    for (const header of ['Basic dXNlcjpwYXNz', 'Bearer', 'Bearer   ', 'Token abc.def.ghi']) {
      const response = await request(app).get('/protected').set('Authorization', header);

      expect(response.status).toBe(401);
      expect(verifyAccessToken).not.toHaveBeenCalled();
    }
  });

  it('rejects invalid or expired JWTs with HTTP 401 and skips database lookup', async () => {
    const app = createProtectedTestApp();
    vi.mocked(verifyAccessToken).mockImplementationOnce(() => {
      throw Object.assign(new Error('Invalid or expired token'), { statusCode: 401 });
    });

    const response = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer expired.or.invalid');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Invalid or expired token',
    });
    expect(findUserById).not.toHaveBeenCalled();
  });

  it('rejects valid tokens whose user no longer exists in the database', async () => {
    const app = createProtectedTestApp();
    vi.mocked(verifyAccessToken).mockReturnValueOnce({
      sub: USER_ID,
      role: 'USER',
    });
    vi.mocked(findUserById).mockResolvedValueOnce(null);

    const response = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer valid.jwt.token');

    expect(findUserById).toHaveBeenCalledWith(USER_ID);
    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Authentication required',
    });
  });

  it('attaches authenticated identity using the current database role rather than stale token role', async () => {
    const app = createProtectedTestApp();
    vi.mocked(verifyAccessToken).mockReturnValueOnce({
      sub: USER_ID,
      role: 'ADMIN',
    });
    vi.mocked(findUserById).mockResolvedValueOnce(buildUserRecord({ role: 'USER' }));

    const response = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer valid.jwt.token');

    expect(verifyAccessToken).toHaveBeenCalledWith('valid.jwt.token');
    expect(findUserById).toHaveBeenCalledWith(USER_ID);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: USER_ID,
        role: 'USER',
      },
    });
  });

  it('handles unexpected repository lookup errors safely as HTTP 500', async () => {
    const app = createProtectedTestApp();
    vi.mocked(verifyAccessToken).mockReturnValueOnce({
      sub: USER_ID,
      role: 'USER',
    });
    vi.mocked(findUserById).mockRejectedValueOnce(new Error('DB connection lost'));

    const response = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer valid.jwt.token');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Internal server error',
    });
  });
});
