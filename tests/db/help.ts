import { readFileSync } from 'fs';
import { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import { pool, q } from '../../lib/db';
import type { ClientProposal } from '../../lib/proposals';
import * as P from '../../lib/proposals';
import { BASE } from '../checks.cases';

export const INTAKE = { ...BASE, project_scope: 'Order intake automation for one shared inbox. A monthly report of orders. Other inboxes are not included.' };
export const ids = { sales: '', sales2: '', boss: '', boss2: '' };

const address = (db: string) => `postgres://postgres:local-test-only@127.0.0.1:${inject('pgPort')}/${db}`;
export async function admin(sql: string) {
  const c = new Client({ connectionString: address('postgres') });
  await c.connect();
  try { return (await c.query(sql)).rows; } finally { await c.end(); }
}

/** Each test file gets its own database, made from the real schema.sql. */
export function useDatabase(name: string) {
  beforeAll(async () => {
    await admin(`create database ${name}`);
    process.env.DATABASE_URL = address(name);
    process.env.EMAIL_MODE = 'simulated'; process.env.AI_MODE = 'fake';
    process.env.DAILY_EMAIL_LIMIT = '1000'; process.env.DAILY_GENERATION_LIMIT = '1000';
    await pool().query(readFileSync('schema.sql', 'utf8'));
    for (const [k, role] of [['sales', 'salesperson'], ['sales2', 'salesperson'], ['boss', 'approver'], ['boss2', 'approver']] as const)
      ids[k] = (await q<{ id: string }>('insert into users (email, name, role) values ($1, $2, $3) returning id', [`${k}@example.com`, k, role]))[0].id;
  });
  beforeEach(() => { process.env.DAILY_EMAIL_LIMIT = '1000'; process.env.DAILY_GENERATION_LIMIT = '1000'; });
  afterAll(async () => { await pool().end(); });
  return {
    /** Really cuts every connection and refuses new ones. */
    down: async () => { await admin(`alter database ${name} allow_connections false`); await admin(`select pg_terminate_backend(pid) from pg_stat_activity where datname = '${name}'`); },
    up: () => admin(`alter database ${name} allow_connections true`),
  };
}

export interface Err { status: number; code: string; message: string; extra: Record<string, unknown> }
export async function refused(p: Promise<unknown>): Promise<Err> {
  try { await p; } catch (e) { return e as Err; }
  throw new Error('expected this to be refused, but it was allowed');
}

export const pdf = async (p: ClientProposal) => Buffer.from(`STAND-IN PDF ${p.ref} ${p.company_name} ${p.fee.value}`);
export const now = async (id: string) => (await P.getProposal(id)).current_version;
export async function draft(by = ids.sales, given: Record<string, unknown> = {}) {
  const { id } = await P.createProposal(by, { ...INTAKE, ...given });
  await P.generateDraft(by, id, 1);
  return id;
}
export async function confirmAll(by: string, id: string) {
  const p = await P.getProposal(id);
  for (const f of p.review.flags) if (f.severity === 'confirm' && !f.confirmed_by) await P.confirmFlag(by, id, p.current_version, f.id);
}
export async function submitted(by = ids.sales, given: Record<string, unknown> = {}) {
  const id = await draft(by, given);
  await confirmAll(by, id); await P.submitProposal(by, id, await now(id));
  return id;
}
export async function approved(given: Record<string, unknown> = {}) {
  const id = await submitted(ids.sales, given);
  await P.approveProposal(ids.boss, id, await now(id));
  return id;
}
