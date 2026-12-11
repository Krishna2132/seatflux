import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEST_EMAIL_DOMAIN = '@users-schema.seatflux.test';

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: string;
  created_at: Date;
  updated_at: Date;
}

describe('users table schema (seatflux_test)', () => {
  beforeAll(async () => {
    const dbCheck = await query<{ db: string }>('SELECT current_database() AS db');
    if (dbCheck.rows[0]?.db !== 'seatflux_test') {
      throw new Error(`Refusing to run schema tests against unexpected database: ${dbCheck.rows[0]?.db}`);
    }

    await runMigrations({
      migrationsDir: path.resolve(__dirname, '../../database/migrations'),
    });
  });

  afterEach(async () => {
    await query('DELETE FROM users WHERE email ILIKE $1', [`%${TEST_EMAIL_DOMAIN}`]);
  });

  afterAll(async () => {
    await closePool();
  });

  it('inserts a valid user with automatic UUID, timestamps, and default USER role', async () => {
    const result = await query<UserRow>(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, password_hash, role, created_at, updated_at`,
      ['Krishna Israni', `krishna${TEST_EMAIL_DOMAIN}`, '$2b$10$hashedpasswordplaceholder'],
    );

    const user = result.rows[0];
    expect(user).toBeDefined();
    expect(user?.id).toMatch(UUID_REGEX);
    expect(user?.name).toBe('Krishna Israni');
    expect(user?.email).toBe(`krishna${TEST_EMAIL_DOMAIN}`);
    expect(user?.role).toBe('USER');
    expect(user?.created_at).toBeInstanceOf(Date);
    expect(user?.updated_at).toBeInstanceOf(Date);
  });

  it('rejects duplicate email addresses with unique_violation', async () => {
    const email = `duplicate${TEST_EMAIL_DOMAIN}`;
    await query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)`,
      ['User One', email, '$2b$10$hash1'],
    );

    await expect(
      query(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)`,
        ['User Two', email, '$2b$10$hash2'],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('enforces case-insensitive email uniqueness', async () => {
    await query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)`,
      ['Alice', `Alice.Case${TEST_EMAIL_DOMAIN}`, '$2b$10$hash1'],
    );

    await expect(
      query(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)`,
        ['Alice Duplicate', `alice.case${TEST_EMAIL_DOMAIN}`, '$2b$10$hash2'],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('accepts ADMIN role explicitly and rejects invalid roles', async () => {
    const adminResult = await query<UserRow>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING role`,
      ['Admin User', `admin${TEST_EMAIL_DOMAIN}`, '$2b$10$hashadmin', 'ADMIN'],
    );
    expect(adminResult.rows[0]?.role).toBe('ADMIN');

    await expect(
      query(
        `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)`,
        ['Bad Role', `badrole${TEST_EMAIL_DOMAIN}`, '$2b$10$hashbad', 'SUPERADMIN'],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects NULL values for required fields (name, email, password_hash)', async () => {
    await expect(
      query(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)`,
        [null, `noname${TEST_EMAIL_DOMAIN}`, '$2b$10$hash'],
      ),
    ).rejects.toMatchObject({ code: '23502' });

    await expect(
      query(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)`,
        ['No Email', null, '$2b$10$hash'],
      ),
    ).rejects.toMatchObject({ code: '23502' });

    await expect(
      query(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)`,
        ['No Password', `nopass${TEST_EMAIL_DOMAIN}`, null],
      ),
    ).rejects.toMatchObject({ code: '23502' });
  });
});
