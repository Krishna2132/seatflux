import { describe, expect, it } from 'vitest';
import { validateLoginInput, validateRegisterInput } from '../../src/validators/auth.validator';

describe('auth request validation', () => {
  describe('validateRegisterInput', () => {
    it('accepts valid registration input and normalizes name and email', () => {
      const result = validateRegisterInput({
        name: '  Krishna Israni  ',
        email: '  Krishna.Israni@Example.COM  ',
        password: 'ValidPassword123',
      });

      expect(result).toEqual({
        name: 'Krishna Israni',
        email: 'krishna.israni@example.com',
        password: 'ValidPassword123',
      });
    });

    it('rejects empty or whitespace-only name and oversized names', () => {
      expect(() =>
        validateRegisterInput({
          name: '   ',
          email: 'user@example.com',
          password: 'ValidPassword123',
        }),
      ).toThrow();

      expect(() =>
        validateRegisterInput({
          name: 'A'.repeat(151),
          email: 'user@example.com',
          password: 'ValidPassword123',
        }),
      ).toThrow();
    });

    it('rejects missing or invalid email formats', () => {
      for (const badEmail of ['', 'not-an-email', 'missing@domain', '@example.com']) {
        expect(() =>
          validateRegisterInput({
            name: 'Sample User',
            email: badEmail,
            password: 'ValidPassword123',
          }),
        ).toThrow();
      }
    });

    it('rejects passwords violating the 8-character or 72-UTF-8-byte policy', () => {
      expect(() =>
        validateRegisterInput({
          name: 'Sample User',
          email: 'user@example.com',
          password: 'Short7!',
        }),
      ).toThrow(/8/);

      expect(() =>
        validateRegisterInput({
          name: 'Sample User',
          email: 'user@example.com',
          password: '🎟️'.repeat(20),
        }),
      ).toThrow(/72/);
    });

    it('rejects unsupported fields such as role or password_hash to block privilege escalation', () => {
      expect(() =>
        validateRegisterInput({
          name: 'Sample User',
          email: 'user@example.com',
          password: 'ValidPassword123',
          role: 'ADMIN',
        }),
      ).toThrow();

      expect(() =>
        validateRegisterInput({
          name: 'Sample User',
          email: 'user@example.com',
          password: 'ValidPassword123',
          password_hash: 'prehashed',
        }),
      ).toThrow();
    });

    it('attaches HTTP statusCode 400 to validation errors', () => {
      let caught: unknown;
      try {
        validateRegisterInput({});
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(Error);
      expect((caught as { statusCode?: number }).statusCode).toBe(400);
    });
  });

  describe('validateLoginInput', () => {
    it('accepts valid login input and normalizes email', () => {
      const result = validateLoginInput({
        email: '  USER@Example.COM ',
        password: 'ValidPassword123',
      });

      expect(result).toEqual({
        email: 'user@example.com',
        password: 'ValidPassword123',
      });
    });

    it('rejects invalid email, empty password, oversized inputs, and extra fields', () => {
      expect(() => validateLoginInput({ email: 'bad', password: 'ValidPassword123' })).toThrow();
      expect(() => validateLoginInput({ email: 'user@example.com', password: '' })).toThrow();
      expect(() =>
        validateLoginInput({
          email: 'user@example.com',
          password: 'a'.repeat(257),
        }),
      ).toThrow();
      expect(() =>
        validateLoginInput({
          email: 'user@example.com',
          password: 'ValidPassword123',
          role: 'ADMIN',
        }),
      ).toThrow();
    });
  });
});
