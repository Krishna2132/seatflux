import { NextFunction, Request, RequestHandler, Response } from 'express';
import { UserRole } from '../types/auth.types';

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(Object.assign(new Error('Authentication required'), { statusCode: 401 }));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(Object.assign(new Error('Insufficient permissions'), { statusCode: 403 }));
      return;
    }

    next();
  };
}
