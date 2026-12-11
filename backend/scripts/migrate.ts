import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { closePool } from '../src/config/database';
import { loadEnv } from '../src/config/env';
import { runMigrations } from '../src/database/migration-runner';

function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../database/migrations'),
    path.resolve(__dirname, '../../database/migrations'),
    path.resolve(process.cwd(), 'database/migrations'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}

async function main(): Promise<void> {
  const config = loadEnv();
  const migrationsDir = resolveMigrationsDir();

  console.log(`Running SeatFlux database migrations (${config.nodeEnv})...`);

  const result = await runMigrations({ migrationsDir });

  if (result.applied.length === 0) {
    console.log(
      `Database is up to date. Skipped ${result.skipped.length} already-applied migration(s).`,
    );
    return;
  }

  for (const filename of result.applied) {
    console.log(`Applied migration: ${filename}`);
  }
  console.log(
    `Completed ${result.applied.length} migration(s); skipped ${result.skipped.length}.`,
  );
}

main()
  .catch((error: unknown) => {
    const rawMessage = error instanceof Error ? error.message : 'Unknown migration error';
    const safeMessage = rawMessage.replace(/postgres(ql)?:\/\/[^\s]+/gi, '[REDACTED_DATABASE_URL]');
    console.error(`Migration failed: ${safeMessage}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
