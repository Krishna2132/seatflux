import { Request, Response } from 'express';
import { checkDatabaseConnection } from '../services/database-health.service';

export async function getHealth(_req: Request, res: Response): Promise<void> {
  try {
    const health = await checkDatabaseConnection();

    if (health.connected) {
      res.status(200).json({
        status: 'ok',
        service: 'seatflux-api',
        database: 'connected',
      });
      return;
    }
  } catch {
    // Return a generic 503 payload without exposing internal error details.
  }

  res.status(503).json({
    status: 'error',
    service: 'seatflux-api',
    database: 'unavailable',
  });
}
