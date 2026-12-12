import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAdminUser, findUserByEmail } from '../../src/repositories/user.repository';
import { provisionAdmin } from '../../src/services/admin.service';
import { UserRecord } from '../../src/types/auth.types';
import { hashPassword } from '../../src/utils/password';

vi.mock('../../src/repositories/user.repository', () => ({
  createAdminUser: vi.fn(),
  findUserByEmail: vi.fn(),
}));

vi.mock('../../src/utils/password', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/utils/password')>();
  return {
    ...actual,
    hashPassword: vi.fn(),
  };
});

function buildUserRecord(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: '550e8400-e29b-41d4-a716-446655440001',
    name: 'Platform Admin',
    email: 'admin@seatflux.local',
    password_hash: '$2b$04$adminhashedvalue',
    role: 'ADMIN',
    created_at: new Date('2026-12-11T00:00:00Z'),
    updated_at: new Date('2026-12-11T00:00:00Z'),
    ...overrides,
  };
}

describe('admin provisioning service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates input, hashes password, creates an ADMIN account, and omits password_hash', async () => {
    const adminRecord = buildUserRecord();
    vi.mocked(findUserByEmail).mockResolvedValueOnce(null);
    vi.mocked(hashPassword).mockResolvedValueOnce('$2b$04$adminhashedvalue');
    vi.mocked(createAdminUser).mockResolvedValueOnce(adminRecord);

    const result = await provisionAdmin({
      name: '  Platform Admin  ',
      email: '  ADMIN@SeatFlux.Local ',
      password: 'StrongAdminPassword123',
    });

    expect(findUserByEmail).toHaveBeenCalledWith('admin@seatflux.local');
    expect(hashPassword).toHaveBeenCalledWith('StrongAdminPassword123');
    expect(createAdminUser).toHaveBeenCalledWith({
      name: 'Platform Admin',
      email: 'admin@seatflux.local',
      passwordHash: '$2b$04$adminhashedvalue',
    });
    expect(result).toEqual({
      id: adminRecord.id,
      name: 'Platform Admin',
      email: 'admin@seatflux.local',
      role: 'ADMIN',
    });
    expect(result).not.toHaveProperty('password_hash');
    expect(result).not.toHaveProperty('password');
  });

  it('rejects invalid email or weak password before touching the repository', async () => {
    await expect(
      provisionAdmin({
        name: 'Admin',
        email: 'not-an-email',
        password: 'StrongAdminPassword123',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      provisionAdmin({
        name: 'Admin',
        email: 'admin@seatflux.local',
        password: 'short',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(findUserByEmail).not.toHaveBeenCalled();
    expect(createAdminUser).not.toHaveBeenCalled();
  });

  it('does not promote an existing USER account and rejects duplicate emails', async () => {
    vi.mocked(findUserByEmail).mockResolvedValueOnce(
      buildUserRecord({ role: 'USER', email: 'existing@seatflux.local' }),
    );

    await expect(
      provisionAdmin({
        name: 'Existing User',
        email: 'existing@seatflux.local',
        password: 'StrongAdminPassword123',
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(createAdminUser).not.toHaveBeenCalled();
  });

  it('handles duplicate email race conditions from createAdminUser cleanly', async () => {
    vi.mocked(findUserByEmail).mockResolvedValueOnce(null);
    vi.mocked(hashPassword).mockResolvedValueOnce('$2b$04$adminhashedvalue');
    vi.mocked(createAdminUser).mockRejectedValueOnce(
      Object.assign(new Error('An account with this email already exists'), { statusCode: 409 }),
    );

    await expect(
      provisionAdmin({
        name: 'Race Admin',
        email: 'race@seatflux.local',
        password: 'StrongAdminPassword123',
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('masks unexpected database errors without exposing credentials', async () => {
    vi.mocked(findUserByEmail).mockRejectedValueOnce(
      new Error('connect failed postgresql://admin:secret@db:5432/seatflux_db'),
    );

    let caught: unknown;
    try {
      await provisionAdmin({
        name: 'Admin',
        email: 'admin@seatflux.local',
        password: 'StrongAdminPassword123',
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).not.toContain('secret');
    expect((caught as Error).message).not.toContain('postgresql://');
  });
});
