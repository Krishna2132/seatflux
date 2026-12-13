import { RequestHandler, Router } from 'express';
import { login, register } from '../controllers/auth.controller';

const authRouter: Router = Router();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 20;
const MAX_TRACKED_ADDRESSES = 10_000;
const attemptsByIp = new Map<string, { count: number; expiresAt: number }>();
let nextCleanupAt = 0;

const limitAuthAttempts: RequestHandler = (req, res, next) => {
  const now = Date.now();
  if (now >= nextCleanupAt) {
    for (const [ip, attempt] of attemptsByIp) {
      if (attempt.expiresAt <= now) attemptsByIp.delete(ip);
    }
    nextCleanupAt = now + WINDOW_MS;
  }

  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
  const previous = attemptsByIp.get(ip);
  const attempt = previous && previous.expiresAt > now
    ? previous
    : { count: 0, expiresAt: now + WINDOW_MS };

  if (attempt.count >= MAX_ATTEMPTS || (!previous && attemptsByIp.size >= MAX_TRACKED_ADDRESSES)) {
    const retryAt = attempt.count >= MAX_ATTEMPTS ? attempt.expiresAt : nextCleanupAt;
    res.set('Retry-After', String(Math.ceil((retryAt - now) / 1000)));
    next(Object.assign(new Error('Too many authentication requests'), { statusCode: 429 }));
    return;
  }

  attempt.count += 1;
  attemptsByIp.set(ip, attempt);
  next();
};

authRouter.post('/register', limitAuthAttempts, register);
authRouter.post('/login', limitAuthAttempts, login);

export default authRouter;
