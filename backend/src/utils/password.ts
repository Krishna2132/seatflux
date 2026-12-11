import bcrypt from 'bcrypt';
import { loadEnv } from '../config/env';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_UTF8_BYTES = 72;

export function validatePasswordPolicy(password: string): void {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
    throw new Error(`Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`);
  }

  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_UTF8_BYTES) {
    throw new Error(`Password must not exceed ${PASSWORD_MAX_UTF8_BYTES} UTF-8 bytes.`);
  }
}

export async function hashPassword(plaintext: string): Promise<string> {
  validatePasswordPolicy(plaintext);
  const { bcryptSaltRounds } = loadEnv();
  return bcrypt.hash(plaintext, bcryptSaltRounds);
}

export async function verifyPassword(plaintext: string, passwordHash: string): Promise<boolean> {
  if (
    typeof plaintext !== 'string' ||
    typeof passwordHash !== 'string' ||
    plaintext.length === 0 ||
    passwordHash.length === 0 ||
    Buffer.byteLength(plaintext, 'utf8') > PASSWORD_MAX_UTF8_BYTES
  ) {
    return false;
  }

  return bcrypt.compare(plaintext, passwordHash);
}
