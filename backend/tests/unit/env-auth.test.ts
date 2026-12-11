import { describe, expect, it } from 'vitest';
import * as envModule from '../../src/config/env';

const VALID_TEST_SECRET = 'seatflux-unit-test-secret-key-at-least-32-chars';

describe('authentication environment validation', () => {
  it('uses default JWT_EXPIRES_IN (1h) and BCRYPT_SALT_ROUNDS (12) when unset', () => {
    const config = envModule.loadEnv({
      NODE_ENV: 'development',
      JWT_SECRET: VALID_TEST_SECRET,
    }) as envModule.EnvConfig & {
      jwtSecret?: string;
      jwtExpiresIn: string;
      bcryptSaltRounds: number;
    };

    expect(config.jwtSecret).toBe(VALID_TEST_SECRET);
    expect(config.jwtExpiresIn).toBe('1h');
    expect(config.bcryptSaltRounds).toBe(12);
  });

  it('returns validated auth settings from getAuthConfig when JWT_SECRET is present', () => {
    const getAuthConfig = (
      envModule as unknown as {
        getAuthConfig: (cfg: envModule.EnvConfig) => {
          jwtSecret: string;
          jwtExpiresIn: string;
          bcryptSaltRounds: number;
        };
      }
    ).getAuthConfig;

    const config = envModule.loadEnv({
      NODE_ENV: 'test',
      JWT_SECRET: VALID_TEST_SECRET,
      JWT_EXPIRES_IN: '30m',
      BCRYPT_SALT_ROUNDS: '4',
    });

    expect(getAuthConfig(config)).toEqual({
      jwtSecret: VALID_TEST_SECRET,
      jwtExpiresIn: '30m',
      bcryptSaltRounds: 4,
    });
  });

  it('requires JWT_SECRET when getAuthConfig is called without one', () => {
    const getAuthConfig = (
      envModule as unknown as {
        getAuthConfig: (cfg: envModule.EnvConfig) => unknown;
      }
    ).getAuthConfig;

    const config = envModule.loadEnv({ NODE_ENV: 'development' });

    expect(() => getAuthConfig(config)).toThrow(/JWT_SECRET/);
  });

  it('rejects short or placeholder JWT_SECRET values without leaking the secret', () => {
    const shortSecret = 'too-short-secret-value';

    let caughtError: unknown;
    try {
      envModule.loadEnv({ JWT_SECRET: shortSecret });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Error);
    expect((caughtError as Error).message).toMatch(/JWT_SECRET/);
    expect((caughtError as Error).message).not.toContain(shortSecret);

    expect(() =>
      envModule.loadEnv({
        JWT_SECRET: 'replace-with-a-long-random-secret-at-least-32-characters',
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('rejects invalid JWT_EXPIRES_IN values', () => {
    for (const badExpiry of ['invalid', '-5m', '0s', '0', '   ']) {
      expect(() =>
        envModule.loadEnv({
          JWT_SECRET: VALID_TEST_SECRET,
          JWT_EXPIRES_IN: badExpiry,
        }),
      ).toThrow(/JWT_EXPIRES_IN/);
    }
  });

  it('rejects invalid BCRYPT_SALT_ROUNDS values and low rounds in production', () => {
    for (const badRounds of ['abc', '3', '16', '12.5']) {
      expect(() =>
        envModule.loadEnv({
          NODE_ENV: 'development',
          JWT_SECRET: VALID_TEST_SECRET,
          BCRYPT_SALT_ROUNDS: badRounds,
        }),
      ).toThrow(/BCRYPT_SALT_ROUNDS/);
    }

    expect(() =>
      envModule.loadEnv({
        NODE_ENV: 'production',
        JWT_SECRET: VALID_TEST_SECRET,
        BCRYPT_SALT_ROUNDS: '8',
      }),
    ).toThrow(/BCRYPT_SALT_ROUNDS/);
  });
});
