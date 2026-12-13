const VALID_NODE_ENVS = ['development', 'test', 'production'] as const;
const PLACEHOLDER_JWT_SECRET = 'replace-with-a-long-random-secret-at-least-32-characters';
const MIN_JWT_SECRET_LENGTH = 32;
const JWT_EXPIRES_IN_PATTERN = /^[1-9]\d*(ms|s|m|h|d|w|y)?$/i;

export type NodeEnv = (typeof VALID_NODE_ENVS)[number];

export interface EnvConfig {
  nodeEnv: NodeEnv;
  port: number;
  databaseUrl?: string;
  testDatabaseUrl?: string;
  pgSsl: boolean;
  jwtSecret?: string;
  jwtExpiresIn: string;
  bcryptSaltRounds: number;
  corsOrigins: string[];
}

export interface AuthConfig {
  jwtSecret: string;
  jwtExpiresIn: string;
  bcryptSaltRounds: number;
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

function parseJwtSecret(rawValue: string | undefined): string | undefined {
  if (rawValue === undefined) {
    return undefined;
  }

  const trimmed = rawValue.trim();
  if (trimmed.length < MIN_JWT_SECRET_LENGTH || trimmed === PLACEHOLDER_JWT_SECRET) {
    throw new Error(
      `Invalid JWT_SECRET configuration. Expected a non-placeholder secret of at least ${MIN_JWT_SECRET_LENGTH} characters.`,
    );
  }

  return trimmed;
}

function parseJwtExpiresIn(rawValue: string | undefined): string {
  if (rawValue === undefined) {
    return '1h';
  }

  const trimmed = rawValue.trim();
  if (!JWT_EXPIRES_IN_PATTERN.test(trimmed)) {
    throw new Error(
      'Invalid JWT_EXPIRES_IN configuration. Expected a positive duration such as 15m, 1h, or 7d.',
    );
  }

  return trimmed;
}

function parseBcryptSaltRounds(rawValue: string | undefined, nodeEnv: NodeEnv): number {
  if (rawValue === undefined) {
    return 12;
  }

  const trimmed = rawValue.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error('Invalid BCRYPT_SALT_ROUNDS configuration. Expected an integer.');
  }

  const rounds = Number(trimmed);
  const minRounds = nodeEnv === 'production' ? 10 : 4;
  const maxRounds = 15;

  if (!Number.isInteger(rounds) || rounds < minRounds || rounds > maxRounds) {
    throw new Error(
      `Invalid BCRYPT_SALT_ROUNDS configuration. Expected an integer between ${minRounds} and ${maxRounds}.`,
    );
  }

  return rounds;
}

function parseCorsOrigins(value: string | undefined): string[] {
  if (!value?.trim()) return [];

  return value.split(',').map((entry) => {
    const origin = entry.trim();
    try {
      const url = new URL(origin);
      if ((url.protocol === 'https:' || url.protocol === 'http:') && url.origin === origin) {
        return origin;
      }
    } catch {
      // Report a configuration error without exposing the supplied value.
    }
    throw new Error('Invalid CORS_ORIGIN configuration. Expected comma-separated HTTP(S) origins.');
  });
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): EnvConfig {
  const nodeEnv = parseNodeEnv(source.NODE_ENV);

  return {
    nodeEnv,
    port: parsePort(source.PORT),
    databaseUrl: parseDatabaseUrl(source.DATABASE_URL, 'DATABASE_URL'),
    testDatabaseUrl: parseDatabaseUrl(source.TEST_DATABASE_URL, 'TEST_DATABASE_URL'),
    pgSsl: source.PG_SSL?.trim().toLowerCase() === 'true',
    jwtSecret: parseJwtSecret(source.JWT_SECRET),
    jwtExpiresIn: parseJwtExpiresIn(source.JWT_EXPIRES_IN),
    bcryptSaltRounds: parseBcryptSaltRounds(source.BCRYPT_SALT_ROUNDS, nodeEnv),
    corsOrigins: parseCorsOrigins(source.CORS_ORIGIN),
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

export function getAuthConfig(config: EnvConfig = env): AuthConfig {
  if (!config.jwtSecret) {
    throw new Error('JWT_SECRET must be configured before using authentication.');
  }

  return {
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
    bcryptSaltRounds: config.bcryptSaltRounds,
  };
}

export const env: EnvConfig = loadEnv();
