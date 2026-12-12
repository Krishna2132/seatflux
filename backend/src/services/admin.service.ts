import { createAdminUser, findUserByEmail } from '../repositories/user.repository';
import { PublicUser, RegisterInput } from '../types/auth.types';
import { hashPassword } from '../utils/password';
import { validateRegisterInput } from '../validators/auth.validator';

function hasClientStatusCode(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500;
}

export async function provisionAdmin(input: RegisterInput): Promise<PublicUser> {
  const validated = validateRegisterInput(input);

  try {
    const existing = await findUserByEmail(validated.email);
    if (existing) {
      throw Object.assign(new Error('An account with this email already exists'), {
        statusCode: 409,
      });
    }

    const passwordHash = await hashPassword(validated.password);
    const created = await createAdminUser({
      name: validated.name,
      email: validated.email,
      passwordHash,
    });

    return {
      id: created.id,
      name: created.name,
      email: created.email,
      role: created.role,
    };
  } catch (error) {
    if (hasClientStatusCode(error)) {
      throw error;
    }

    throw new Error('Unable to provision administrator account');
  }
}
