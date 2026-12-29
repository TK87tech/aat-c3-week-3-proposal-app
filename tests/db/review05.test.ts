import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pool, q, tx } from '../../lib/db';
import type { Model } from '../../lib/ai';
import * as P from '../../lib/proposals';
import { admin, ids, INTAKE, now, refused, useDatabase } from './help';

useDatabase('review05_test');

describe('the connection dies while a transaction holds it', () => {
  const crashes: Error[] = [];
  const note = (e: Error) => { crashes.push(e); };
  beforeEach(() => { crashes.length = 0; process.on('uncaughtException', note); });
  afterEach(() => { process.off('uncaughtException', note); });
  const cut = async (pid: number) => { await admin(`select pg_terminate_backend(${pid})`); await new Promise((r) => setTimeout(r, 200)); };
  const pidOf = async (c: Parameters<typeof q>[2]) => (await q<{ pid: number }>('select pg_backend_pid() as pid', [], c))[0].pid;

  it('between two queries: the caller gets an error, Node does not crash, the dead connection is thrown away', async () => {
    let dead = 0;
    await refused(tx(async (c) => { dead = await pidOf(c); await cut(dead); await q('select 1', [], c); }));
    expect(crashes.map((e) => e.message)).toEqual([]);
    const seen = await Promise.all(Array.from({ length: 5 }, () => tx(pidOf)));
    expect(seen).not.toContain(dead);
  });
  it('after the last query: the work is not reported as saved', async () => {
    await refused(tx(async (c) => { await q("insert into events (type, message) values ('lost', 'x')", [], c); await cut(await pidOf(c)); }));
    expect(crashes.map((e) => e.message)).toEqual([]); expect(await q("select 1 from events where type = 'lost'")).toEqual([]);
  });
  it('a normal refusal keeps the healthy connection and leaves no listener behind', async () => {
    const counts: number[] = [];
    for (let n = 0; n < 15; n++) await refused(tx(async (c) => { counts.push(c.listenerCount('error')); throw new Error('no'); }));
    expect(new Set(counts).size).toBe(1); expect(pool().totalCount).toBeGreaterThan(0);
  });
});

describe('questions from the writer', () => {
  const says = (question: string): Model => async (r) => JSON.stringify(r.section
    ? { text: 'New text for one section.', material_used: [], questions: [question] }
    : { introduction: 'Hello.', scope: 'One inbox.', approach: 'Step by step.', deliverables: '- A workflow.', material_used: [], questions: [question] });
  const questions = async (id: string) => (await P.getProposal(id)).current.ai.questions;

  it('a new full draft replaces them, a section rewrite adds to them', async () => {
    const { id } = await P.createProposal(ids.sales, INTAKE);
    await P.generateDraft(ids.sales, id, 1, says('First question?')); expect(await questions(id)).toEqual(['First question?']);
    await P.regenerateSection(ids.sales, id, await now(id), 'scope', '', says('Section question?')); expect(await questions(id)).toEqual(['First question?', 'Section question?']);
    await P.generateDraft(ids.sales, id, await now(id), says('Second question?')); expect(await questions(id)).toEqual(['Second question?']);
  });
});
