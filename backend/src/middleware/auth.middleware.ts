import { NextFunction, Request, Response } from 'express';
import { findUserById } from '../repositories/user.repository';
import { verifyAccessToken } from '../utils/jwt';

function createUnauthorizedError(message: string): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode: 401 });
}

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (typeof authorizationHeader !== 'string') {
    return null;
  }

  const parts = authorizationHeader.trim().split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer' || parts[1].length === 0) {
    return null;
  }

  return parts[1];
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      next(createUnauthorizedError('Authentication required'));
      return;
    }

    const payload = verifyAccessToken(token);
    const user = await findUserById(payload.sub);
    if (!user) {
      next(createUnauthorizedError('Authentication required'));
      return;
    }

    req.user = {
      id: user.id,
      role: user.role,
    };

    next();
  } catch (error) {
    next(error);
  }
}
