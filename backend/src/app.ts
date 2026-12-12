import express, { Express } from 'express';
import { errorMiddleware } from './middleware/error.middleware';
import { notFoundMiddleware } from './middleware/not-found.middleware';
import authRouter from './routes/auth.routes';
import healthRouter from './routes/health.routes';

const app: Express = express();

app.use(express.json());
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
