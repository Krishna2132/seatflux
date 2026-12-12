import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/config/database';
import { runMigrations } from '../../src/database/migration-runner';
import {
  createAdminUser,
  createUser,
  findUserByEmail,
  findUserById,
} from '../../src/repositories/user.repository';
import { hashPassword } from '../../src/utils/password';

const TEST_DOMAIN = '@user-repo.seatflux.test';

describe('user repository (seatflux_test)', () => {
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

  async function cleanupTestUsers(): Promise<void> {
    await query('DELETE FROM users WHERE email ILIKE $1', [`%${TEST_DOMAIN}`]);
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

  it('creates a regular user with default USER role and persists the password hash', async () => {
    const passwordHash = await hashPassword('RepositoryPass123');

    const created = await createUser({
      name: '  Repo User  ',
      email: `  Repo.User${TEST_DOMAIN} `,
      passwordHash,
    });

    expect(created.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(created.name).toBe('Repo User');
    expect(created.email).toBe(`repo.user${TEST_DOMAIN}`);
    expect(created.password_hash).toBe(passwordHash);
    expect(created.role).toBe('USER');
    expect(created.created_at).toBeInstanceOf(Date);
    expect(created.updated_at).toBeInstanceOf(Date);
  });

  it('finds an existing user by email case-insensitively and by ID', async () => {
    const passwordHash = await hashPassword('LookupPass123');
    const created = await createUser({
      name: 'Lookup User',
      email: `lookup.user${TEST_DOMAIN}`,
      passwordHash,
    });

    const byEmail = await findUserByEmail(`  LOOKUP.User${TEST_DOMAIN}  `);
    const byId = await findUserById(created.id);

    expect(byEmail?.id).toBe(created.id);
    expect(byEmail?.email).toBe(`lookup.user${TEST_DOMAIN}`);
    expect(byId?.id).toBe(created.id);
    expect(byId?.password_hash).toBe(passwordHash);
  });

  it('returns null when searching for nonexistent emails or IDs', async () => {
    const byEmail = await findUserByEmail(`missing${TEST_DOMAIN}`);
    const byId = await findUserById('00000000-0000-4000-8000-000000000000');

    expect(byEmail).toBeNull();
    expect(byId).toBeNull();
  });

  it('rejects duplicate email creation with a safe conflict error', async () => {
    const passwordHash = await hashPassword('DuplicatePass123');
    await createUser({
      name: 'First User',
      email: `Duplicate${TEST_DOMAIN}`,
      passwordHash,
    });

    let caught: unknown;
    try {
      await createUser({
        name: 'Second User',
        email: `duplicate${TEST_DOMAIN}`,
        passwordHash,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as { statusCode?: number }).statusCode).toBe(409);
    expect((caught as Error).message).toMatch(/already exists/i);
    expect((caught as Error).message).not.toContain('users_email_lower_unique');
  });

  it('supports controlled ADMIN account creation via createAdminUser', async () => {
    const passwordHash = await hashPassword('AdminRepoPass123');

    const admin = await createAdminUser({
      name: 'Admin Provisioned',
      email: `admin${TEST_DOMAIN}`,
      passwordHash,
    });

    expect(admin.role).toBe('ADMIN');
    expect(admin.email).toBe(`admin${TEST_DOMAIN}`);
  });
});
