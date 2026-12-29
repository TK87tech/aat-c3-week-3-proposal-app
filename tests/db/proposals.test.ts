import { describe, expect, it } from 'vitest';
import type { Model } from '../../lib/ai';
import { q } from '../../lib/db';
import * as P from '../../lib/proposals';
import { approved, confirmAll, draft, ids, INTAKE, now, refused, submitted, useDatabase } from './help';

useDatabase('proposals_test');
const NOBODY = '00000000-0000-4000-8000-000000000000';
const slow = (answer: object) => {
  let go = () => {}, begun = () => {};
  const started = new Promise<void>((r) => { begun = r; }), wait = new Promise<void>((r) => { go = r; });
  const model: Model = async () => { begun(); await wait; return JSON.stringify(answer); };
  return { model, started, go: () => go() };
};

describe('who can approve', () => {
  it('a salesperson cannot approve or request changes', async () => {
    const id = await submitted();
    for (const who of [ids.sales, ids.sales2]) { expect(await refused(P.approveProposal(who, id, await now(id)))).toMatchObject({ status: 403, code: 'not_approver' }); expect((await refused(P.requestChanges(who, id, await now(id), 'x'))).status).toBe(403); }
    expect((await P.getProposal(id)).status).toBe('submitted');
  });
  it('an author cannot approve their own proposal, another approver can', async () => {
    const id = await submitted(ids.boss);
    expect(await refused(P.approveProposal(ids.boss, id, await now(id)))).toMatchObject({ status: 403, code: 'own_proposal' });
    await P.approveProposal(ids.boss2, id, await now(id)); expect((await P.getProposal(id)).status).toBe('approved');
  });
  it('the last editor cannot approve', async () => {
    const id = await draft(); const { version } = await P.saveEdit(ids.boss, id, await now(id), { sections: { scope: 'We will automate order intake for one shared inbox.' } });
    await confirmAll(ids.sales, id); await P.submitProposal(ids.sales, id, version);
    expect((await refused(P.approveProposal(ids.boss, id, version))).code).toBe('last_editor'); await P.approveProposal(ids.boss2, id, version);
  });
  it('someone signed out cannot do anything', async () => {
    const id = await submitted(), v = await now(id);
    for (const act of [() => P.approveProposal(NOBODY, id, v), () => P.saveEdit(NOBODY, id, v, {}), () => P.submitProposal(NOBODY, id, v), () => P.createProposal(NOBODY, INTAKE), () => P.sendProposal(NOBODY, id, v, { makePdf: async () => Buffer.from('x') })]) expect((await refused(act())).status).toBe(401);
  });
  it('a person who loses the approver role loses it at once', async () => {
    const id = await submitted(); await q("update users set role = 'salesperson' where id = $1", [ids.boss2]);
    expect((await refused(P.approveProposal(ids.boss2, id, await now(id)))).code).toBe('not_approver'); await q("update users set role = 'approver' where id = $1", [ids.boss2]);
  });
});

describe('two people at once', () => {
  it('a stale edit is refused, the first edit survives, and the difference is shown', async () => {
    const id = await draft(), v = await now(id);
    await P.saveEdit(ids.sales, id, v, { sections: { scope: 'First edit.' } });
    const e = await refused(P.saveEdit(ids.sales2, id, v, { sections: { scope: 'Second edit.' } }));
    expect(e).toMatchObject({ status: 409, code: 'stale', extra: { current_version: v + 1, changed_by: 'sales', changed: ['scope'] } });
    expect((await P.getProposal(id)).current.sections.scope).toBe('First edit.');
  });
  it('ten edits at the same moment: one is saved, nine are refused', async () => {
    const id = await draft(), v = await now(id);
    const r = await Promise.allSettled(Array.from({ length: 10 }, (_, n) => P.saveEdit(ids.sales, id, v, { sections: { scope: `Edit ${n}.` } })));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1); expect(r.filter((x) => x.status === 'rejected' && x.reason.code === 'stale')).toHaveLength(9); expect(await now(id)).toBe(v + 1);
  });
  it('a stale approval is refused', async () => {
    const id = await submitted(), v = await now(id);
    await P.saveEdit(ids.sales, id, v, { sections: { approach: 'We will start with a review.' } });
    expect((await refused(P.approveProposal(ids.boss, id, v))).code).toBe('stale');
    expect((await refused(P.approveProposal(ids.boss, id, v + 1))).code).toBe('wrong_status');
  });
  it('an edit and an approval at the same moment never leave an approved unseen text', async () => {
    for (let n = 0; n < 8; n++) {
      const id = await submitted(), v = await now(id);
      const [a, e] = await Promise.allSettled([P.approveProposal(ids.boss, id, v), P.saveEdit(ids.sales, id, v, { sections: { scope: `Changed ${n}.` } })]);
      expect(e.status).toBe('fulfilled'); if (a.status === 'rejected') expect(a.reason.code).toBe('stale');
      expect(await P.getProposal(id)).toMatchObject({ status: 'draft', current_version: v + 1 });
    }
  });
  it('wrong version numbers are refused', async () => { const id = await draft(); for (const v of [0, -1, 99, 1.5, NaN, '2' as unknown as number]) expect((await refused(P.saveEdit(ids.sales, id, v, {}))).code).toBe('stale'); });
});

describe('approval belongs to one exact version', () => {
  it('changing only the recipient cancels the approval', async () => {
    const id = await approved(), v = await now(id);
    await P.saveEdit(ids.sales, id, v, { intake: { client_email: 'other@example.com' } });
    const p = await P.getProposal(id); expect(p.status).toBe('draft'); expect(p.events.some((e) => e.type === 'approval_cancelled')).toBe(true);
    expect((await refused(P.sendProposal(ids.sales, id, v + 1, { makePdf: async () => Buffer.from('x') }))).code).toBe('not_approved');
    expect((await refused(P.sendProposal(ids.sales, id, v, { makePdf: async () => Buffer.from('x') }))).code).toBe('stale');
    expect(p.deliveries).toEqual([]);
  });
  it('changing only the fee cancels it, saving without a change does not', async () => {
    const id = await approved(), v = await now(id);
    expect(await P.saveEdit(ids.sales, id, v, { intake: { fee_min: '6,000' }, sections: {} })).toEqual({ version: v, changed: false }); expect((await P.getProposal(id)).status).toBe('approved');
    await P.saveEdit(ids.sales, id, v, { intake: { fee_min: '6,500' } }); expect((await P.getProposal(id)).status).toBe('draft');
  });
  it('text changed directly in the database is not sent', async () => {
    const id = await approved(), v = await now(id);
    await q("update versions set sections = jsonb_set(sections, '{scope}', '\"Hacked.\"') where proposal_id = $1 and version = $2", [id, v]);
    expect((await refused(P.sendProposal(ids.sales, id, v, { makePdf: async () => Buffer.from('x') }))).code).toBe('not_approved');
  });
  it('old versions are never changed', async () => {
    const id = await draft(), v = await now(id), before = await q('select * from versions where proposal_id = $1 order by version', [id]);
    await P.saveEdit(ids.sales, id, v, { sections: { scope: 'New.' } });
    expect((await q('select * from versions where proposal_id = $1 order by version', [id])).slice(0, v)).toEqual(before);
  });
});

describe('ready for approval', () => {
  it('missing answers, problems and open warnings stop a submission', async () => {
    const gap = await draft(ids.sales, { client_email: '' }); expect((await refused(P.submitProposal(ids.sales, gap, 2))).message).toMatch(/1 missing answers/);
    const bad = await draft(); await P.saveEdit(ids.sales, bad, 2, { sections: { scope: 'The fee is $10,000.' } });
    expect((await refused(P.submitProposal(ids.sales, bad, 3))).message).toMatch(/problems to correct/);
    const block = (await P.getProposal(bad)).review.flags.find((f) => f.severity === 'block')!;
    expect((await refused(P.confirmFlag(ids.sales, bad, 3, block.id))).code).toBe('must_correct');
    const warn = await draft(ids.sales, { pricing_notes: 'Please pay by bank transfer.' }); expect((await refused(P.submitProposal(ids.sales, warn, 2))).message).toMatch(/1 warnings to confirm/);
    await confirmAll(ids.sales, warn); await P.submitProposal(ids.sales, warn, 2);
  });
  it('a changed fee needs the warning confirmed again', async () => {
    const id = await draft(ids.sales, { pricing_notes: 'Please pay by bank transfer.' }); await confirmAll(ids.sales, id);
    expect((await P.getProposal(id)).review.ready).toBe(true);
    await P.saveEdit(ids.sales, id, 2, { intake: { fee_min: '7,000' } }); expect((await P.getProposal(id)).review.ready).toBe(false);
  });
  it('an unclear number is refused and names the field', async () => expect((await refused(P.createProposal(ids.sales, { ...INTAKE, fee_min: '6000,50' }))).extra.fields).toHaveProperty('fee_min'));
  it('changes requested needs a reason, then the salesperson can submit again', async () => {
    const id = await submitted(); expect((await refused(P.requestChanges(ids.boss, id, 2, ' '))).status).toBe(422);
    await P.requestChanges(ids.boss, id, 2, 'Shorter please'); expect((await P.getProposal(id)).status).toBe('changes_requested'); await P.submitProposal(ids.sales, id, 2);
  });
});

describe('writing', () => {
  it('rewriting one section leaves the others identical', async () => {
    const id = await draft(), a = (await P.getProposal(id)).current.sections; await P.regenerateSection(ids.sales, id, 2, 'scope', 'Shorter');
    const b = (await P.getProposal(id)).current.sections; expect(b.scope).not.toBe(a.scope); expect({ ...b, scope: '' }).toEqual({ ...a, scope: '' });
  });
  it('an edit during a slow rewrite survives, and the new text becomes a suggestion', async () => {
    const id = await draft(), s = slow({ text: 'Text from the AI.', material_used: [{ section: 'scope', quote: 'This is not in the material.' }], questions: [] });
    const w = P.regenerateSection(ids.sales, id, 2, 'scope', '', s.model); await s.started;
    await P.saveEdit(ids.sales2, id, 2, { sections: { scope: 'Edited by a person.' } }); s.go();
    expect((await w).saved).toBe('suggestion');
    let p = await P.getProposal(id); expect(p.current.sections.scope).toBe('Edited by a person.'); expect(p.suggestions).toHaveLength(1);
    const sid = p.suggestions[0].id; await P.decideSuggestion(ids.sales, id, 3, sid, true); p = await P.getProposal(id);
    expect(p.current.sections.scope).toBe('Text from the AI.'); expect(p.review.flags.some((f) => f.kind === 'question' && f.message.includes('This is not in the material.'))).toBe(true);
    expect((await refused(P.decideSuggestion(ids.sales, id, 4, sid, true))).code).toBe('suggestion_closed');
  });
  it('a failed draft changes nothing and is logged', async () => {
    const { id } = await P.createProposal(ids.sales, INTAKE); expect((await refused(P.generateDraft(ids.sales, id, 1, async () => 'not json'))).code).toBe('ai_failed');
    const p = await P.getProposal(id); expect(p.current_version).toBe(1); expect(p.events[0]).toMatchObject({ type: 'ai_failed', ok: false });
  });
  it('the daily limit holds with 6 requests at once', async () => {
    const list = await Promise.all(Array.from({ length: 6 }, () => P.createProposal(ids.sales, INTAKE)));
    const [{ n }] = await q<{ n: number }>("select count(*)::int as n from events where type = 'ai_request'"); process.env.DAILY_GENERATION_LIMIT = String(n + 2);
    const r = await Promise.allSettled(list.map((p) => P.generateDraft(ids.sales, p.id, 1)));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(2); expect(r.filter((x) => x.status === 'rejected' && x.reason.code === 'daily_limit')).toHaveLength(4);
  });
  it('missing information does not use up the limit', async () => {
    const { id } = await P.createProposal(ids.sales, { ...INTAKE, project_scope: 'TBC' }); expect((await refused(P.generateDraft(ids.sales, id, 1))).code).toBe('missing_information');
    expect(await q("select 1 from events where proposal_id = $1 and type = 'ai_request'", [id])).toEqual([]);
  });
  it('unknown proposals give a clear answer', async () => { for (const id of ['x', NOBODY, "' or 1=1"]) { expect((await refused(P.getProposal(id))).status).toBe(404); expect((await refused(P.saveEdit(ids.sales, id, 1, {}))).status).toBe(404); } });
});
