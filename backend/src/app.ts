import express, { Express } from 'express';
import { env } from './config/env';
import { errorMiddleware } from './middleware/error.middleware';
import { notFoundMiddleware } from './middleware/not-found.middleware';
import authRouter from './routes/auth.routes';
import bookingRouter from './routes/booking.routes';
import eventRouter from './routes/event.routes';
import healthRouter from './routes/health.routes';

const app: Express = express();

app.use('/api', (req, res, next) => {
  res.vary('Origin');
  const origin = req.get('Origin');
  if (origin && env.corsOrigins.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Expose-Headers', 'Retry-After');
    if (req.method === 'OPTIONS' && req.get('Access-Control-Request-Method')) {
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.status(204).end();
      return;
    }
  }
  next();
});
app.use(express.json());
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/events', eventRouter);
app.use('/api/bookings', bookingRouter);

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
