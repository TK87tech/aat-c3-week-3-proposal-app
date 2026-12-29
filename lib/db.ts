import { Pool, type PoolClient, type PoolConfig } from 'pg';

/**
 * Remote databases must prove who they are: the certificate is always verified.
 * Settings inside the address (sslmode, host and so on) would override ours, so they are dropped.
 * Supabase signs with its own authority. Its certificate goes in DATABASE_CA_CERT.
 */
export function dbConfig(address: string): PoolConfig {
  let u: URL;
  try { u = new URL(address); } catch { throw new Error('DATABASE_URL is not a valid address'); }
  if (!/^postgres(ql)?:$/.test(u.protocol) || !u.hostname) throw new Error('DATABASE_URL is not a valid Postgres address');
  u.search = ''; u.hash = '';
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const local = ['localhost', '127.0.0.1', '::1'].includes(host);
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, '\n').trim();
  return { connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: true, servername: host, ...(ca ? { ca } : {}) } };
}

const g = globalThis as unknown as { __pool?: Pool };

export function pool(): Pool {
  if (!g.__pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    g.__pool = new Pool({
      ...dbConfig(url),
      max: 5,
      connectionTimeoutMillis: 6000,
      idleTimeoutMillis: 10000,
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
  // While we hold the connection the pool does not listen to it. Without a listener, a lost connection would stop the whole app.
  let dead: Error | undefined;
  const onError = (e: Error) => { dead ??= e; console.error(JSON.stringify({ at: 'db_transaction', message: e.message })); };
  c.on('error', onError);
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch((x: Error) => { dead ??= x; });
    throw e;
  } finally {
    // A dead connection is thrown away, never given to the next person. Its listener stays, in case it reports again.
    if (dead) c.release(dead);
    else { c.release(); c.off('error', onError); }
  }
}
