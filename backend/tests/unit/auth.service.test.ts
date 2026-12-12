import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createUser, findUserByEmail } from '../../src/repositories/user.repository';
import { loginUser, registerUser } from '../../src/services/auth.service';
import { UserRecord } from '../../src/types/auth.types';
import { signAccessToken } from '../../src/utils/jwt';
import { hashPassword, verifyPassword } from '../../src/utils/password';

vi.mock('../../src/repositories/user.repository', () => ({
  createUser: vi.fn(),
  findUserByEmail: vi.fn(),
}));

vi.mock('../../src/utils/password', () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn(),
}));

vi.mock('../../src/utils/jwt', () => ({
  signAccessToken: vi.fn(),
}));

function buildUserRecord(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    name: 'Sample User',
    email: 'user@example.com',
    password_hash: '$2b$04$hashedvalueplaceholder',
    role: 'USER',
    created_at: new Date('2026-12-11T00:00:00Z'),
    updated_at: new Date('2026-12-11T00:00:00Z'),
    ...overrides,
  };
}

describe('auth service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('registerUser', () => {
    it('hashes the password, creates a USER account, and returns a sanitized PublicUser', async () => {
      const created = buildUserRecord();
      vi.mocked(findUserByEmail).mockResolvedValueOnce(null);
      vi.mocked(hashPassword).mockResolvedValueOnce('$2b$04$hashedvalueplaceholder');
      vi.mocked(createUser).mockResolvedValueOnce(created);

      const user = await registerUser({
        name: '  Sample User  ',
        email: '  USER@Example.com ',
        password: 'ExamplePassword123',
      });

      expect(findUserByEmail).toHaveBeenCalledWith('user@example.com');
      expect(hashPassword).toHaveBeenCalledWith('ExamplePassword123');
      expect(createUser).toHaveBeenCalledWith({
        name: 'Sample User',
        email: 'user@example.com',
        passwordHash: '$2b$04$hashedvalueplaceholder',
      });
      expect(user).toEqual({
        id: created.id,
        name: 'Sample User',
        email: 'user@example.com',
        role: 'USER',
      });
      expect(user).not.toHaveProperty('password_hash');
      expect(user).not.toHaveProperty('password');
    });

    it('enforces USER role even if an unexpected role property is injected at runtime', async () => {
      const created = buildUserRecord();
      vi.mocked(findUserByEmail).mockResolvedValueOnce(null);
      vi.mocked(hashPassword).mockResolvedValueOnce('$2b$04$hashedvalueplaceholder');
      vi.mocked(createUser).mockResolvedValueOnce(created);

      const user = await registerUser({
        name: 'Sample User',
        email: 'user@example.com',
        password: 'ExamplePassword123',
        role: 'ADMIN',
      } as unknown as Parameters<typeof registerUser>[0]);

      expect(createUser).toHaveBeenCalledWith({
        name: 'Sample User',
        email: 'user@example.com',
        passwordHash: '$2b$04$hashedvalueplaceholder',
      });
      expect(user.role).toBe('USER');
    });

    it('rejects duplicate registration when preliminary email lookup finds an existing user', async () => {
      vi.mocked(findUserByEmail).mockResolvedValueOnce(buildUserRecord());

      await expect(
        registerUser({
          name: 'Sample User',
          email: 'user@example.com',
          password: 'ExamplePassword123',
        }),
      ).rejects.toMatchObject({ statusCode: 409 });

      expect(hashPassword).not.toHaveBeenCalled();
      expect(createUser).not.toHaveBeenCalled();
    });

    it('handles concurrent duplicate registration race conditions cleanly with 409', async () => {
      vi.mocked(findUserByEmail).mockResolvedValueOnce(null);
      vi.mocked(hashPassword).mockResolvedValueOnce('$2b$04$hashedvalueplaceholder');
      vi.mocked(createUser).mockRejectedValueOnce(
        Object.assign(new Error('An account with this email already exists'), { statusCode: 409 }),
      );

      await expect(
        registerUser({
          name: 'Sample User',
          email: 'user@example.com',
          password: 'ExamplePassword123',
        }),
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    it('propagates unexpected repository errors without exposing raw database URLs', async () => {
      vi.mocked(findUserByEmail).mockRejectedValueOnce(
        new Error('connect failed for postgresql://user:secret@db.internal:5432/seatflux_db'),
      );

      let caught: unknown;
      try {
        await registerUser({
          name: 'Sample User',
          email: 'user@example.com',
          password: 'ExamplePassword123',
        });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(Error);
      expect((caught as Error).message).not.toContain('secret');
      expect((caught as Error).message).not.toContain('postgresql://');
    });
  });

  describe('loginUser', () => {
    it('verifies credentials, signs a JWT, and returns sanitized user info', async () => {
      const record = buildUserRecord({ role: 'ADMIN' });
      vi.mocked(findUserByEmail).mockResolvedValueOnce(record);
      vi.mocked(verifyPassword).mockResolvedValueOnce(true);
      vi.mocked(signAccessToken).mockReturnValueOnce('signed.jwt.token');

      const result = await loginUser({
        email: '  USER@Example.COM ',
        password: 'ExamplePassword123',
      });

      expect(findUserByEmail).toHaveBeenCalledWith('user@example.com');
      expect(verifyPassword).toHaveBeenCalledWith('ExamplePassword123', record.password_hash);
      expect(signAccessToken).toHaveBeenCalledWith({
        id: record.id,
        role: 'ADMIN',
      });
      expect(result).toEqual({
        token: 'signed.jwt.token',
        user: {
          id: record.id,
          name: record.name,
          email: record.email,
          role: 'ADMIN',
        },
      });
      expect(result.user).not.toHaveProperty('password_hash');
    });

    it('returns identical generic 401 invalid-credentials error for unknown email and wrong password', async () => {
      vi.mocked(findUserByEmail).mockResolvedValueOnce(null);

      let unknownEmailErr: unknown;
      try {
        await loginUser({ email: 'unknown@example.com', password: 'ExamplePassword123' });
      } catch (error) {
        unknownEmailErr = error;
      }

      vi.mocked(findUserByEmail).mockResolvedValueOnce(buildUserRecord());
      vi.mocked(verifyPassword).mockResolvedValueOnce(false);

      let wrongPasswordErr: unknown;
      try {
        await loginUser({ email: 'user@example.com', password: 'WrongPassword123' });
      } catch (error) {
        wrongPasswordErr = error;
      }

      expect(unknownEmailErr).toMatchObject({ statusCode: 401 });
      expect(wrongPasswordErr).toMatchObject({ statusCode: 401 });
      expect((unknownEmailErr as Error).message).toBe((wrongPasswordErr as Error).message);
      expect(signAccessToken).not.toHaveBeenCalled();
    });
  });
});
