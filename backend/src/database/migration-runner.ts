import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getClient } from '../config/database';

const MIGRATION_LOCK_KEY = 748291034;
const MIGRATION_FILENAME_PATTERN = /^\d{3}_[a-z0-9_]+\.sql$/;

export interface MigrationClient {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  release: () => void;
}

export interface RunMigrationsOptions {
  migrationsDir: string;
  getClient?: () => Promise<MigrationClient>;
}

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

interface MigrationFile {
  filename: string;
  sql: string;
  checksum: string;
}

function computeChecksum(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function loadMigrationFiles(migrationsDir: string): MigrationFile[] {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory does not exist: ${migrationsDir}`);
  }

  const entries = fs.readdirSync(migrationsDir, { withFileTypes: true });
  const sqlFilenames = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name);

  for (const filename of sqlFilenames) {
    if (!MIGRATION_FILENAME_PATTERN.test(filename)) {
      throw new Error(
        `Invalid migration filename "${filename}". Expected format: NNN_description.sql (e.g. 001_create_users.sql).`,
      );
    }
  }

  sqlFilenames.sort((a, b) => {
    const prefixA = Number(a.slice(0, 3));
    const prefixB = Number(b.slice(0, 3));
    if (prefixA !== prefixB) {
      return prefixA - prefixB;
    }
    return a.localeCompare(b);
  });

  const seenPrefixes = new Set<string>();
  return sqlFilenames.map((filename) => {
    const prefix = filename.slice(0, 3);
    if (seenPrefixes.has(prefix)) {
      throw new Error(`Duplicate migration sequence prefix "${prefix}" found in ${filename}.`);
    }
    seenPrefixes.add(prefix);

    const filePath = path.join(migrationsDir, filename);
    const sql = fs.readFileSync(filePath, 'utf8');
    if (sql.trim().length === 0) {
      throw new Error(`Migration file ${filename} is empty.`);
    }

    return {
      filename,
      sql,
      checksum: computeChecksum(sql),
    };
  });
}

export async function runMigrations(options: RunMigrationsOptions): Promise<MigrationResult> {
  const migrations = loadMigrationFiles(options.migrationsDir);
  const acquireClient = options.getClient ?? getClient;
  const client = await acquireClient();

  let lockAcquired = false;
  const applied: string[] = [];
  const skipped: string[] = [];

  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const existingResult = await client.query(
      'SELECT filename, checksum FROM schema_migrations ORDER BY filename ASC',
    );
    const appliedChecksums = new Map<string, string>();
    for (const row of existingResult.rows) {
      const filename = String(row.filename);
      const checksum = String(row.checksum);
      appliedChecksums.set(filename, checksum);
    }

    for (const migration of migrations) {
      const recordedChecksum = appliedChecksums.get(migration.filename);
      if (recordedChecksum !== undefined) {
        if (recordedChecksum !== migration.checksum) {
          throw new Error(
            `Migration checksum mismatch for ${migration.filename}: file was modified after being applied.`,
          );
        }
        skipped.push(migration.filename);
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)',
          [migration.filename, migration.checksum],
        );
        await client.query('COMMIT');
        applied.push(migration.filename);
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Preserve the original migration failure instead of masking it.
        }

        const reason = error instanceof Error ? error.message : 'Unknown SQL error';
        throw new Error(`Failed to apply migration ${migration.filename}: ${reason}`);
      }
    }

    return { applied, skipped };
  } finally {
    if (lockAcquired) {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
      } catch {
        // Always release the pool client even if unlocking fails.
      }
    }
    client.release();
  }
}
