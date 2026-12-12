import express, { Express } from 'express';
import { errorMiddleware } from './middleware/error.middleware';
import { notFoundMiddleware } from './middleware/not-found.middleware';
import authRouter from './routes/auth.routes';
import bookingRouter from './routes/booking.routes';
import eventRouter from './routes/event.routes';
import healthRouter from './routes/health.routes';

const app: Express = express();

app.use(express.json());
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/events', eventRouter);
app.use('/api/bookings', bookingRouter);

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
