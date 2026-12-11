const VALID_NODE_ENVS = ['development', 'test', 'production'] as const;

export type NodeEnv = (typeof VALID_NODE_ENVS)[number];

export interface EnvConfig {
  nodeEnv: NodeEnv;
  port: number;
  databaseUrl?: string;
  testDatabaseUrl?: string;
  pgSsl: boolean;
}

function parseNodeEnv(rawValue: string | undefined): NodeEnv {
  if (!rawValue || rawValue.trim() === '') {
    return 'development';
  }

  const normalized = rawValue.trim();
  if ((VALID_NODE_ENVS as readonly string[]).includes(normalized)) {
    return normalized as NodeEnv;
  }

  throw new Error(
    `Invalid NODE_ENV "${normalized}". Expected one of: ${VALID_NODE_ENVS.join(', ')}.`,
  );
}

function parsePort(rawValue: string | undefined): number {
  if (!rawValue || rawValue.trim() === '') {
    return 5000;
  }

  const trimmed = rawValue.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error('Invalid PORT configuration. Expected an integer between 1 and 65535.');
  }

  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid PORT configuration. Expected an integer between 1 and 65535.');
  }

  return port;
}

function parseDatabaseUrl(rawValue: string | undefined, varName: string): string | undefined {
  if (!rawValue || rawValue.trim() === '') {
    return undefined;
  }

  const trimmed = rawValue.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      throw new Error('Unsupported protocol');
    }
    if (!parsed.hostname) {
      throw new Error('Missing hostname');
    }
    return trimmed;
  } catch {
    throw new Error(
      `Invalid ${varName} configuration. Expected a valid postgresql:// or postgres:// URL.`,
    );
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): EnvConfig {
  return {
    nodeEnv: parseNodeEnv(source.NODE_ENV),
    port: parsePort(source.PORT),
    databaseUrl: parseDatabaseUrl(source.DATABASE_URL, 'DATABASE_URL'),
    testDatabaseUrl: parseDatabaseUrl(source.TEST_DATABASE_URL, 'TEST_DATABASE_URL'),
    pgSsl: source.PG_SSL?.trim().toLowerCase() === 'true',
  };
}

export function getActiveDatabaseUrl(config: EnvConfig = env): string {
  if (config.nodeEnv === 'test') {
    if (!config.testDatabaseUrl) {
      throw new Error('TEST_DATABASE_URL must be configured when NODE_ENV is "test".');
    }
    return config.testDatabaseUrl;
  }

  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL must be configured before connecting to PostgreSQL.');
  }

  return config.databaseUrl;
}

export const env: EnvConfig = loadEnv();
