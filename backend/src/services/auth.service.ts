import { createUser, findUserByEmail } from '../repositories/user.repository';
import {
  AuthLoginResult,
  LoginInput,
  PublicUser,
  RegisterInput,
  UserRecord,
} from '../types/auth.types';
import { signAccessToken } from '../utils/jwt';
import { hashPassword, verifyPassword } from '../utils/password';

function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function createConflictError(): Error & { statusCode: number } {
  return Object.assign(new Error('An account with this email already exists'), { statusCode: 409 });
}

function createInvalidCredentialsError(): Error & { statusCode: number } {
  return Object.assign(new Error('Invalid email or password'), { statusCode: 401 });
}

function hasClientStatusCode(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500;
}

function rethrowSafeError(error: unknown, fallbackMessage: string): never {
  if (hasClientStatusCode(error)) {
    throw error;
  }

  throw new Error(fallbackMessage);
}

export async function registerUser(input: RegisterInput): Promise<PublicUser> {
  const normalizedName = input.name.trim();
  const normalizedEmail = input.email.trim().toLowerCase();

  try {
    const existing = await findUserByEmail(normalizedEmail);
    if (existing) {
      throw createConflictError();
    }

    const passwordHash = await hashPassword(input.password);
    const created = await createUser({
      name: normalizedName,
      email: normalizedEmail,
      passwordHash,
    });

    return toPublicUser(created);
  } catch (error) {
    rethrowSafeError(error, 'Unable to complete registration');
  }
}

export async function loginUser(input: LoginInput): Promise<AuthLoginResult> {
  const normalizedEmail = input.email.trim().toLowerCase();

  try {
    const user = await findUserByEmail(normalizedEmail);
    if (!user) {
      throw createInvalidCredentialsError();
    }

    const passwordMatches = await verifyPassword(input.password, user.password_hash);
    if (!passwordMatches) {
      throw createInvalidCredentialsError();
    }

    const token = signAccessToken({
      id: user.id,
      role: user.role,
    });

    return {
      token,
      user: toPublicUser(user),
    };
  } catch (error) {
    rethrowSafeError(error, 'Unable to complete login');
  }
}
