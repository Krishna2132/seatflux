import path from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app';
import { closePool, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';
import { verifyAccessToken } from '../../src/utils/jwt';

const TEST_EMAIL_DOMAIN = '@auth-api.seatflux.test';

describe('Authentication API (POST /api/auth/register & /api/auth/login)', () => {
  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(
        `Refusing to run auth integration tests against unexpected database: ${dbCheck.rows[0]?.db}`,
      );
    }

    await runMigrations({
      migrationsDir: path.resolve(__dirname, '../../database/migrations'),
    });
  });

  async function cleanupTestUsers(): Promise<void> {
    await query('DELETE FROM users WHERE email ILIKE $1', [`%${TEST_EMAIL_DOMAIN}`]);
  }

  beforeEach(async () => {
    await cleanupTestUsers();
  });

  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await closePool();
  });

  describe('POST /api/auth/register', () => {
    it('registers a valid user with HTTP 201 and does not expose password_hash', async () => {
      const email = `register${TEST_EMAIL_DOMAIN}`;
      const response = await request(app).post('/api/auth/register').send({
        name: 'Sample User',
        email,
        password: 'ExamplePassword123',
      });

      expect(response.status).toBe(201);
      expect(response.body.user).toEqual({
        id: expect.any(String),
        name: 'Sample User',
        email,
        role: 'USER',
      });
      expect(response.body.user).not.toHaveProperty('password_hash');
      expect(response.body.user).not.toHaveProperty('password');

      const stored = await query<{ password_hash: string; role: string }>(
        'SELECT password_hash, role FROM users WHERE email = $1',
        [email],
      );
      expect(stored.rows[0]?.role).toBe('USER');
      expect(stored.rows[0]?.password_hash).not.toBe('ExamplePassword123');
      expect(stored.rows[0]?.password_hash).toMatch(/^\$2[aby]\$/);
    });

    it('rejects duplicate email registration with HTTP 409 case-insensitively', async () => {
      const email = `duplicate${TEST_EMAIL_DOMAIN}`;
      await request(app).post('/api/auth/register').send({
        name: 'First User',
        email,
        password: 'ExamplePassword123',
      });

      const duplicate = await request(app).post('/api/auth/register').send({
        name: 'Second User',
        email: `DUPLICATE${TEST_EMAIL_DOMAIN}`,
        password: 'ExamplePassword123',
      });

      expect(duplicate.status).toBe(409);
      expect(duplicate.body.status).toBe('error');
    });

    it('rejects invalid email, missing fields, and invalid passwords with HTTP 400', async () => {
      const badEmail = await request(app).post('/api/auth/register').send({
        name: 'Bad Email',
        email: 'not-an-email',
        password: 'ExamplePassword123',
      });
      expect(badEmail.status).toBe(400);

      const missingField = await request(app).post('/api/auth/register').send({
        email: `missing${TEST_EMAIL_DOMAIN}`,
        password: 'ExamplePassword123',
      });
      expect(missingField.status).toBe(400);

      const shortPassword = await request(app).post('/api/auth/register').send({
        name: 'Short Pass',
        email: `short${TEST_EMAIL_DOMAIN}`,
        password: 'short',
      });
      expect(shortPassword.status).toBe(400);
    });

    it('rejects public ADMIN registration attempts with HTTP 400', async () => {
      const email = `escalation${TEST_EMAIL_DOMAIN}`;
      const response = await request(app).post('/api/auth/register').send({
        name: 'Escalation Attempt',
        email,
        password: 'ExamplePassword123',
        role: 'ADMIN',
      });

      expect(response.status).toBe(400);

      const stored = await query('SELECT id FROM users WHERE email = $1', [email]);
      expect(stored.rowCount).toBe(0);
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in a registered user with HTTP 200, a valid JWT, and sanitized user data', async () => {
      const email = `login${TEST_EMAIL_DOMAIN}`;
      const registerRes = await request(app).post('/api/auth/register').send({
        name: 'Login User',
        email,
        password: 'ExamplePassword123',
      });
      expect(registerRes.status).toBe(201);

      const loginRes = await request(app).post('/api/auth/login').send({
        email: `LOGIN${TEST_EMAIL_DOMAIN}`,
        password: 'ExamplePassword123',
      });

      expect(loginRes.status).toBe(200);
      expect(typeof loginRes.body.token).toBe('string');
      expect(loginRes.body.user).toEqual({
        id: registerRes.body.user.id,
        name: 'Login User',
        email,
        role: 'USER',
      });
      expect(loginRes.body.user).not.toHaveProperty('password_hash');

      const claims = verifyAccessToken(loginRes.body.token);
      expect(claims.sub).toBe(registerRes.body.user.id);
      expect(claims.role).toBe('USER');
    });

    it('returns identical HTTP 401 errors for wrong password and unknown email', async () => {
      const email = `wrongpass${TEST_EMAIL_DOMAIN}`;
      await request(app).post('/api/auth/register').send({
        name: 'Valid User',
        email,
        password: 'ExamplePassword123',
      });

      const wrongPass = await request(app).post('/api/auth/login').send({
        email,
        password: 'IncorrectPassword123',
      });

      const unknownEmail = await request(app).post('/api/auth/login').send({
        email: `unknown${TEST_EMAIL_DOMAIN}`,
        password: 'ExamplePassword123',
      });

      expect(wrongPass.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPass.body.message).toBe(unknownEmail.body.message);
      expect(wrongPass.body).not.toHaveProperty('token');
      expect(unknownEmail.body).not.toHaveProperty('token');
    });

    it('rejects invalid login payloads with HTTP 400', async () => {
      const invalidEmail = await request(app).post('/api/auth/login').send({
        email: 'bad-email',
        password: 'ExamplePassword123',
      });
      expect(invalidEmail.status).toBe(400);

      const emptyPassword = await request(app).post('/api/auth/login').send({
        email: `someone${TEST_EMAIL_DOMAIN}`,
        password: '',
      });
      expect(emptyPassword.status).toBe(400);
    });
  });

  it('preserves existing health and unmatched 404 endpoints', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({
      status: 'ok',
      service: 'seatflux-api',
      database: 'connected',
    });

    const missing = await request(app).get('/api/unknown-auth-path');
    expect(missing.status).toBe(404);
  });
});
