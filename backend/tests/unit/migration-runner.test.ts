import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MigrationClient, runMigrations } from '../../src/database/migration-runner';

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function createTempMigrationsDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seatflux-migrations-'));
  for (const [filename, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, filename), content, 'utf8');
  }
  return dir;
}

describe('runMigrations (unit)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  function createMockClient(
    appliedRows: Array<{ filename: string; checksum: string }> = [],
    failOnSqlContaining?: string,
  ): {
    client: MigrationClient;
    queries: Array<{ text: string; params?: unknown[] }>;
    releaseMock: ReturnType<typeof vi.fn>;
  } {
    const queries: Array<{ text: string; params?: unknown[] }> = [];
    const releaseMock = vi.fn();

    const queryMock = vi.fn(async (text: string, params?: unknown[]) => {
      queries.push({ text, params });

      if (failOnSqlContaining && text.includes(failOnSqlContaining)) {
        throw new Error(`Simulated SQL failure on: ${failOnSqlContaining}`);
      }

      if (text.includes('FROM schema_migrations')) {
        return { rows: appliedRows };
      }

      return { rows: [] };
    });

    return {
      client: {
        query: queryMock,
        release: releaseMock,
      },
      queries,
      releaseMock,
    };
  }

  it('sorts migration files deterministically and runs only pending migrations in transactions', async () => {
    const sql1 = 'CREATE TABLE users (id UUID PRIMARY KEY);';
    const sql2 = 'CREATE TABLE events (id UUID PRIMARY KEY);';
    const sql10 = 'CREATE INDEX idx_events ON events (id);';

    const dir = createTempMigrationsDir({
      '010_create_indexes.sql': sql10,
      '002_create_events.sql': sql2,
      '001_create_users.sql': sql1,
    });
    tempDirs.push(dir);

    const { client, queries, releaseMock } = createMockClient([
      { filename: '001_create_users.sql', checksum: sha256(sql1) },
    ]);

    const result = await runMigrations({
      migrationsDir: dir,
      getClient: async () => client,
    });

    expect(result).toEqual({
      applied: ['002_create_events.sql', '010_create_indexes.sql'],
      skipped: ['001_create_users.sql'],
    });

    const sqlTexts = queries.map((q) => q.text.trim());
    expect(sqlTexts[0]).toContain('pg_advisory_lock');
    expect(sqlTexts[1]).toContain('CREATE TABLE IF NOT EXISTS schema_migrations');
    expect(sqlTexts[2]).toContain('FROM schema_migrations');

    const idxSql2 = sqlTexts.indexOf(sql2);
    const idxSql10 = sqlTexts.indexOf(sql10);
    expect(idxSql2).toBeGreaterThan(-1);
    expect(idxSql10).toBeGreaterThan(idxSql2);

    expect(sqlTexts[idxSql2 - 1]).toBe('BEGIN');
    expect(sqlTexts[idxSql2 + 1]).toContain('INSERT INTO schema_migrations');
    expect(queries[idxSql2 + 1]?.params).toEqual(['002_create_events.sql', sha256(sql2)]);
    expect(sqlTexts[idxSql2 + 2]).toBe('COMMIT');

    expect(sqlTexts[sqlTexts.length - 1]).toContain('pg_advisory_unlock');
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it('skips execution cleanly when all migrations are already applied', async () => {
    const sql1 = 'CREATE TABLE users (id UUID PRIMARY KEY);';
    const dir = createTempMigrationsDir({
      '001_create_users.sql': sql1,
    });
    tempDirs.push(dir);

    const { client, queries, releaseMock } = createMockClient([
      { filename: '001_create_users.sql', checksum: sha256(sql1) },
    ]);

    const result = await runMigrations({
      migrationsDir: dir,
      getClient: async () => client,
    });

    expect(result).toEqual({
      applied: [],
      skipped: ['001_create_users.sql'],
    });
    expect(queries.some((q) => q.text === 'BEGIN')).toBe(false);
    expect(queries.some((q) => q.text.includes('pg_advisory_unlock'))).toBe(true);
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid migration filenames before executing SQL', async () => {
    const dir = createTempMigrationsDir({
      'invalid-name.sql': 'SELECT 1;',
    });
    tempDirs.push(dir);

    const { client, queries, releaseMock } = createMockClient();

    await expect(
      runMigrations({
        migrationsDir: dir,
        getClient: async () => client,
      }),
    ).rejects.toThrow(/Invalid migration filename/i);

    expect(queries.some((q) => q.text === 'BEGIN')).toBe(false);
    expect(releaseMock).not.toHaveBeenCalled();
  });

  it('rolls back the failed migration, stops remaining migrations, and releases lock and client', async () => {
    const sql1 = 'CREATE TABLE users (id UUID PRIMARY KEY);';
    const sql2 = 'CREATE TABLE broken_events (BAD SYNTAX);';
    const sql3 = 'CREATE TABLE bookings (id UUID PRIMARY KEY);';

    const dir = createTempMigrationsDir({
      '001_create_users.sql': sql1,
      '002_create_events.sql': sql2,
      '003_create_bookings.sql': sql3,
    });
    tempDirs.push(dir);

    const { client, queries, releaseMock } = createMockClient([], 'BAD SYNTAX');

    await expect(
      runMigrations({
        migrationsDir: dir,
        getClient: async () => client,
      }),
    ).rejects.toThrow(/002_create_events\.sql/);

    const sqlTexts = queries.map((q) => q.text.trim());
    expect(sqlTexts).toContain('ROLLBACK');
    expect(sqlTexts).not.toContain(sql3);

    const insertParams = queries
      .filter((q) => q.text.includes('INSERT INTO schema_migrations'))
      .map((q) => q.params?.[0]);
    expect(insertParams).toEqual(['001_create_users.sql']);

    expect(sqlTexts[sqlTexts.length - 1]).toContain('pg_advisory_unlock');
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it('detects checksum mismatch on previously applied migrations and releases lock and client', async () => {
    const dir = createTempMigrationsDir({
      '001_create_users.sql': 'CREATE TABLE users (id UUID PRIMARY KEY, extra TEXT);',
      '002_create_events.sql': 'CREATE TABLE events (id UUID PRIMARY KEY);',
    });
    tempDirs.push(dir);

    const { client, queries, releaseMock } = createMockClient([
      {
        filename: '001_create_users.sql',
        checksum: sha256('CREATE TABLE users (id UUID PRIMARY KEY);'),
      },
    ]);

    await expect(
      runMigrations({
        migrationsDir: dir,
        getClient: async () => client,
      }),
    ).rejects.toThrow(/checksum mismatch/i);

    const sqlTexts = queries.map((q) => q.text.trim());
    expect(sqlTexts).not.toContain('BEGIN');
    expect(sqlTexts[sqlTexts.length - 1]).toContain('pg_advisory_unlock');
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });
});
