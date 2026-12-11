import { query } from '../config/database';

export type QueryExecutor = (sql: string) => Promise<unknown>;

export type DatabaseHealthResult =
  | { connected: true }
  | { connected: false; error: string };

export async function checkDatabaseConnection(
  queryFn: QueryExecutor = query,
): Promise<DatabaseHealthResult> {
  try {
    await queryFn('SELECT 1');
    return { connected: true };
  } catch {
    return {
      connected: false,
      error: 'Database connection unavailable',
    };
  }
}
