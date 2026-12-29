import { Pool, type PoolClient } from 'pg';

const g = globalThis as unknown as { __pool?: Pool };

export function pool(): Pool {
  if (!g.__pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    const local = /localhost|127\.0\.0\.1/.test(url);
    g.__pool = new Pool({
      connectionString: url,
      max: 5,
      connectionTimeoutMillis: 6000,
      idleTimeoutMillis: 10000,
      ssl: local ? undefined : { rejectUnauthorized: false },
    });
    g.__pool.on('error', (e) => console.error(JSON.stringify({ at: 'db_pool', message: e.message })));
  }
  return g.__pool;
}

export type Q = Pick<PoolClient, 'query'>;

export async function q<T = Record<string, unknown>>(sql: string, args: unknown[] = [], c: Q = pool()): Promise<T[]> {
  return (await c.query(sql, args)).rows as T[];
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
