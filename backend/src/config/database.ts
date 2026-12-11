import { Pool, PoolClient, PoolConfig, QueryResult, QueryResultRow } from 'pg';
import { EnvConfig, getActiveDatabaseUrl, loadEnv } from './env';

let pool: Pool | null = null;

function assertSafeDatabaseSelection(config: EnvConfig, connectionString: string): void {
  if (config.nodeEnv !== 'test') {
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error('Invalid TEST_DATABASE_URL configuration.');
  }

  const databaseName = parsed.pathname.replace(/^\//, '').toLowerCase();
  if (!databaseName.includes('test')) {
    throw new Error(
      'Refusing to connect in test mode: target database name must include "test".',
    );
  }

  if (config.databaseUrl && connectionString === config.databaseUrl) {
    throw new Error('Refusing to connect in test mode: TEST_DATABASE_URL matches DATABASE_URL.');
  }
}

export function createPoolConfig(config: EnvConfig = loadEnv()): PoolConfig {
  const connectionString = getActiveDatabaseUrl(config);
  assertSafeDatabaseSelection(config, connectionString);

  return {
    connectionString,
    max: config.nodeEnv === 'test' ? 5 : 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ssl: config.pgSsl ? { rejectUnauthorized: true } : undefined,
  };
}

export function getPool(): Pool {
  if (!pool) {
    const poolConfig = createPoolConfig();
    const createdPool = new Pool(poolConfig);

    createdPool.on('error', (error: Error) => {
      console.error('Unexpected PostgreSQL idle client error:', error.message);
    });

    pool = createdPool;
  }

  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function getClient(): Promise<PoolClient> {
  return getPool().connect();
}

export async function closePool(): Promise<void> {
  if (!pool) {
    return;
  }

  const activePool = pool;
  pool = null;
  await activePool.end();
}
