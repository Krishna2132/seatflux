import { z } from 'zod';
import { LoginInput, RegisterInput } from '../types/auth.types';
import { PASSWORD_MAX_UTF8_BYTES, PASSWORD_MIN_LENGTH } from '../utils/password';

const normalizedEmailSchema = z
  .string({ error: ({ input }) => input === undefined ? 'Email is required' : undefined })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(255, 'Email must not exceed 255 characters')
  .email('Invalid email format');

const registerPasswordSchema = z
  .string({ error: ({ input }) => input === undefined ? 'Password is required' : undefined })
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`)
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_UTF8_BYTES,
    `Password must not exceed ${PASSWORD_MAX_UTF8_BYTES} UTF-8 bytes`,
  );

export const registerSchema = z
  .object({
    name: z
      .string({ error: ({ input }) => input === undefined ? 'Name is required' : undefined })
      .trim()
      .min(1, 'Name is required')
      .max(150, 'Name must not exceed 150 characters'),
    email: normalizedEmailSchema,
    password: registerPasswordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z
      .string({ error: ({ input }) => input === undefined ? 'Password is required' : undefined })
      .min(1, 'Password is required')
      .max(256, 'Password exceeds maximum allowed length'),
  })
  .strict();

function parseWithBadRequest<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? 'Invalid request payload';
    throw Object.assign(new Error(message), { statusCode: 400 });
  }

  return result.data;
}

export function validateRegisterInput(payload: unknown): RegisterInput {
  return parseWithBadRequest(registerSchema, payload);
}

export function validateLoginInput(payload: unknown): LoginInput {
  return parseWithBadRequest(loginSchema, payload);
}
