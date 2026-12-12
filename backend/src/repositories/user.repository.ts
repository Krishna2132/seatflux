import { query } from '../config/database';
import { UserRecord, UserRole } from '../types/auth.types';

export interface CreateUserParams {
  name: string;
  email: string;
  passwordHash: string;
}

const USER_COLUMNS = 'id, name, email, password_hash, role, created_at, updated_at';

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isPgUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

async function insertUserWithRole(params: CreateUserParams, role: UserRole): Promise<UserRecord> {
  const normalizedName = params.name.trim();
  const normalizedEmail = normalizeEmail(params.email);

  try {
    const result = await query<UserRecord>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING ${USER_COLUMNS}`,
      [normalizedName, normalizedEmail, params.passwordHash, role],
    );

    return result.rows[0];
  } catch (error) {
    if (isPgUniqueViolation(error)) {
      throw Object.assign(new Error('An account with this email already exists'), {
        statusCode: 409,
      });
    }

    throw new Error('Failed to persist user record');
  }
}

export async function createUser(params: CreateUserParams): Promise<UserRecord> {
  return insertUserWithRole(params, 'USER');
}

export async function createAdminUser(params: CreateUserParams): Promise<UserRecord> {
  return insertUserWithRole(params, 'ADMIN');
}

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  const normalizedEmail = normalizeEmail(email);

  const result = await query<UserRecord>(
    `SELECT ${USER_COLUMNS}
     FROM users
     WHERE LOWER(email) = $1
     LIMIT 1`,
    [normalizedEmail],
  );

  return result.rows[0] ?? null;
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const result = await query<UserRecord>(
    `SELECT ${USER_COLUMNS}
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [id],
  );

  return result.rows[0] ?? null;
}
