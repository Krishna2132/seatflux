import jwt, { SignOptions } from 'jsonwebtoken';
import { getAuthConfig, loadEnv } from '../config/env';
import { AuthenticatedUser, JwtAccessPayload, UserRole } from '../types/auth.types';

const ALLOWED_JWT_ALGORITHM = 'HS256' as const;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createInvalidTokenError(): Error & { statusCode: number } {
  return Object.assign(new Error('Invalid or expired token'), { statusCode: 401 });
}

function isUserRole(value: unknown): value is UserRole {
  return value === 'USER' || value === 'ADMIN';
}

function parseVerifiedPayload(decoded: unknown): JwtAccessPayload {
  if (typeof decoded !== 'object' || decoded === null) {
    throw createInvalidTokenError();
  }

  const record = decoded as Record<string, unknown>;
  if (typeof record.sub !== 'string' || !UUID_REGEX.test(record.sub)) {
    throw createInvalidTokenError();
  }

  if (!isUserRole(record.role) || typeof record.exp !== 'number' || !Number.isFinite(record.exp)) {
    throw createInvalidTokenError();
  }

  return {
    sub: record.sub,
    role: record.role,
    iat: typeof record.iat === 'number' ? record.iat : undefined,
    exp: record.exp,
  };
}

export function signAccessToken(user: AuthenticatedUser): string {
  const { jwtSecret, jwtExpiresIn } = getAuthConfig(loadEnv());

  const payload = {
    sub: user.id,
    role: user.role,
  };

  const options: SignOptions = {
    algorithm: ALLOWED_JWT_ALGORITHM,
    expiresIn: jwtExpiresIn as SignOptions['expiresIn'],
  };

  return jwt.sign(payload, jwtSecret, options);
}

export function verifyAccessToken(token: string): JwtAccessPayload {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw createInvalidTokenError();
  }

  const { jwtSecret } = getAuthConfig(loadEnv());

  let decoded: unknown;
  try {
    decoded = jwt.verify(token, jwtSecret, {
      algorithms: [ALLOWED_JWT_ALGORITHM],
    });
  } catch {
    throw createInvalidTokenError();
  }

  return parseVerifiedPayload(decoded);
}
