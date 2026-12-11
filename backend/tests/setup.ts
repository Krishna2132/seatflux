import path from 'node:path';
import dotenv from 'dotenv';

// Load optional .env.test first, then .env without overriding CI/shell environment variables.
dotenv.config({ path: path.resolve(process.cwd(), '.env.test') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

process.env.NODE_ENV = 'test';

function assertSafeTestDatabaseUrl(rawUrl: string | undefined): void {
  if (!rawUrl || rawUrl.trim() === '') {
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  const databaseName = parsed.pathname.replace(/^\//, '').toLowerCase();
  if (!databaseName.includes('test')) {
    throw new Error(
      'Unsafe TEST_DATABASE_URL: test database name must include "test" (for example, seatflux_test).',
    );
  }

  if (process.env.DATABASE_URL && rawUrl.trim() === process.env.DATABASE_URL.trim()) {
    throw new Error('Unsafe TEST_DATABASE_URL: must not match DATABASE_URL.');
  }
}

assertSafeTestDatabaseUrl(process.env.TEST_DATABASE_URL);
