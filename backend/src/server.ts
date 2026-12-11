import 'dotenv/config';
import app from './app';
import { closePool } from './config/database';
import { env } from './config/env';

const server = app.listen(env.port, () => {
  console.log(`SeatFlux API listening on port ${env.port} (${env.nodeEnv})`);
});

let isShuttingDown = false;

function shutdown(signal: string): void {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`Received ${signal}. Shutting down SeatFlux API...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  server.close(async (serverError) => {
    try {
      if (serverError) {
        console.error('Error closing HTTP server:', serverError.message);
        process.exitCode = 1;
      }

      await closePool();
      clearTimeout(forceExitTimer);
      console.log('SeatFlux API shut down cleanly.');
    } catch (poolError) {
      clearTimeout(forceExitTimer);
      const message =
        poolError instanceof Error ? poolError.message : 'Unknown pool shutdown error';
      console.error('Error closing PostgreSQL pool:', message);
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
