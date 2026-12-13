import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { signAccessToken, verifyAccessToken } from '../../src/utils/jwt';

const TEST_USER_ID = '550e8400-e29b-41d4-a716-446655440000';
const OTHER_SECRET = 'another-isolated-test-secret-key-at-least-32-chars';

describe('JWT utility', () => {
  it('generates a signed HS256 access token with minimal identity claims only', () => {
    const token = signAccessToken({ id: TEST_USER_ID, role: 'USER' });

    expect(token.split('.')).toHaveLength(3);

    const decodedComplete = jwt.decode(token, { complete: true });
    expect(decodedComplete?.header.alg).toBe('HS256');

    const claims = decodedComplete?.payload as Record<string, unknown>;
    expect(claims.sub).toBe(TEST_USER_ID);
    expect(claims.role).toBe('USER');
    expect(typeof claims.iat).toBe('number');
    expect(typeof claims.exp).toBe('number');
    expect(claims).not.toHaveProperty('password');
    expect(claims).not.toHaveProperty('password_hash');
    expect(claims).not.toHaveProperty('email');
  });

  it('verifies a valid token and returns the user identity and role', () => {
    const userToken = signAccessToken({ id: TEST_USER_ID, role: 'USER' });
    const adminToken = signAccessToken({ id: TEST_USER_ID, role: 'ADMIN' });

    const userPayload = verifyAccessToken(userToken);
    const adminPayload = verifyAccessToken(adminToken);

    expect(userPayload.sub).toBe(TEST_USER_ID);
    expect(userPayload.role).toBe('USER');
    expect(adminPayload.sub).toBe(TEST_USER_ID);
    expect(adminPayload.role).toBe('ADMIN');
  });

  it('rejects malformed or empty tokens', () => {
    expect(() => verifyAccessToken('')).toThrow(/Invalid or expired token/i);
    expect(() => verifyAccessToken('not-a-valid-jwt')).toThrow(/Invalid or expired token/i);
    expect(() => verifyAccessToken('header.payload')).toThrow(/Invalid or expired token/i);
  });

  it('rejects expired tokens immediately without sleeping', () => {
    const secret = process.env.JWT_SECRET as string;
    const expiredToken = jwt.sign(
      {
        sub: TEST_USER_ID,
        role: 'USER',
        exp: Math.floor(Date.now() / 1000) - 30,
      },
      secret,
      { algorithm: 'HS256' },
    );

    expect(() => verifyAccessToken(expiredToken)).toThrow(/Invalid or expired token/i);
  });

  it('requires an expiration claim on a signed access token', () => {
    const token = jwt.sign({ sub: TEST_USER_ID, role: 'USER' }, process.env.JWT_SECRET as string, {
      algorithm: 'HS256',
    });
    expect(() => verifyAccessToken(token)).toThrow(/Invalid or expired token/i);
  });

  it('rejects tampered tokens', () => {
    const token = signAccessToken({ id: TEST_USER_ID, role: 'USER' });
    const [header, payload, signature] = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: TEST_USER_ID, role: 'ADMIN' }),
    ).toString('base64url');

    const tamperedToken = `${header}.${tamperedPayload}.${signature}`;
    expect(() => verifyAccessToken(tamperedToken)).toThrow(/Invalid or expired token/i);

    const flippedSig = signature.slice(0, -1) + (signature.endsWith('a') ? 'b' : 'a');
    expect(() => verifyAccessToken(`${header}.${payload}.${flippedSig}`)).toThrow(
      /Invalid or expired token/i,
    );
  });

  it('rejects tokens signed with a different secret without leaking the secret', () => {
    const foreignToken = jwt.sign({ sub: TEST_USER_ID, role: 'USER' }, OTHER_SECRET, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });

    let caught: unknown;
    try {
      verifyAccessToken(foreignToken);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toMatch(/Invalid or expired token/i);
    expect((caught as Error).message).not.toContain(OTHER_SECRET);
    expect((caught as Error).message).not.toContain(process.env.JWT_SECRET as string);
  });

  it('rejects tokens signed with disallowed algorithms or invalid payloads', () => {
    const secret = process.env.JWT_SECRET as string;

    const hs512Token = jwt.sign({ sub: TEST_USER_ID, role: 'USER' }, secret, {
      algorithm: 'HS512',
      expiresIn: '1h',
    });
    expect(() => verifyAccessToken(hs512Token)).toThrow(/Invalid or expired token/i);

    const badRoleToken = jwt.sign({ sub: TEST_USER_ID, role: 'SUPERADMIN' }, secret, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    expect(() => verifyAccessToken(badRoleToken)).toThrow(/Invalid or expired token/i);

    const missingSubToken = jwt.sign({ role: 'USER' }, secret, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    expect(() => verifyAccessToken(missingSubToken)).toThrow(/Invalid or expired token/i);

    const nonUuidSubToken = jwt.sign({ sub: 'not-a-uuid', role: 'USER' }, secret, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    expect(() => verifyAccessToken(nonUuidSubToken)).toThrow(/Invalid or expired token/i);
  });
});
