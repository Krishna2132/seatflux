import express, { RequestHandler } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticate } from '../../src/middleware/auth.middleware';
import { requireRole } from '../../src/middleware/authorization.middleware';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { findUserById } from '../../src/repositories/user.repository';
import { UserRecord, UserRole } from '../../src/types/auth.types';
import { verifyAccessToken } from '../../src/utils/jwt';

vi.mock('../../src/utils/jwt', () => ({
  verifyAccessToken: vi.fn(),
}));

vi.mock('../../src/repositories/user.repository', () => ({
  findUserById: vi.fn(),
}));

const USER_ID = '550e8400-e29b-41d4-a716-446655440000';

function buildUserRecord(role: UserRole): UserRecord {
  return {
    id: USER_ID,
    name: 'Sample User',
    email: 'user@example.com',
    password_hash: '$2b$04$hashed',
    role,
    created_at: new Date('2026-12-11T00:00:00Z'),
    updated_at: new Date('2026-12-11T00:00:00Z'),
  };
}

function attachFakeUser(role: UserRole | undefined): RequestHandler {
  return (req, _res, next) => {
    if (role) {
      req.user = { id: USER_ID, role };
    }
    next();
  };
}

function createRoleTestApp(simulatedRole: UserRole | undefined, allowedRoles: UserRole[]) {
  const testApp = express();
  testApp.use(express.json());
  testApp.post('/resource', attachFakeUser(simulatedRole), requireRole(...allowedRoles), (req, res) => {
    res.status(200).json({ ok: true, role: req.user?.role });
  });
  testApp.use(errorMiddleware);
  return testApp;
}

describe('requireRole authorization middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns HTTP 401 when authenticated user identity is missing from req.user', async () => {
    const app = createRoleTestApp(undefined, ['ADMIN']);

    const response = await request(app).post('/resource').send({});

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Authentication required',
    });
  });

  it('returns HTTP 403 when a USER accesses an ADMIN-only route', async () => {
    const app = createRoleTestApp('USER', ['ADMIN']);

    const response = await request(app).post('/resource').send({});

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Insufficient permissions',
    });
  });

  it('allows ADMIN access to ADMIN-only routes and USER access to USER-authorized routes', async () => {
    const adminApp = createRoleTestApp('ADMIN', ['ADMIN']);
    const adminResponse = await request(adminApp).post('/resource').send({});
    expect(adminResponse.status).toBe(200);
    expect(adminResponse.body).toEqual({ ok: true, role: 'ADMIN' });

    const userApp = createRoleTestApp('USER', ['USER', 'ADMIN']);
    const userResponse = await request(userApp).post('/resource').send({});
    expect(userResponse.status).toBe(200);
    expect(userResponse.body).toEqual({ ok: true, role: 'USER' });
  });

  it('ignores role values supplied in request body or query parameters', async () => {
    const app = createRoleTestApp('USER', ['ADMIN']);

    const response = await request(app)
      .post('/resource?role=ADMIN')
      .send({ role: 'ADMIN' });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Insufficient permissions',
    });
  });

  it('enforces current database role when user role changed after token issuance', async () => {
    const testApp = express();
    testApp.get('/admin-check', authenticate, requireRole('ADMIN'), (_req, res) => {
      res.status(200).json({ ok: true });
    });
    testApp.use(errorMiddleware);

    // Demoted from ADMIN in token to USER in DB -> 403
    vi.mocked(verifyAccessToken).mockReturnValueOnce({ sub: USER_ID, role: 'ADMIN' });
    vi.mocked(findUserById).mockResolvedValueOnce(buildUserRecord('USER'));
    const demoted = await request(testApp)
      .get('/admin-check')
      .set('Authorization', 'Bearer token-1');
    expect(demoted.status).toBe(403);

    // Promoted from USER in token to ADMIN in DB -> 200
    vi.mocked(verifyAccessToken).mockReturnValueOnce({ sub: USER_ID, role: 'USER' });
    vi.mocked(findUserById).mockResolvedValueOnce(buildUserRecord('ADMIN'));
    const promoted = await request(testApp)
      .get('/admin-check')
      .set('Authorization', 'Bearer token-2');
    expect(promoted.status).toBe(200);
  });
});
