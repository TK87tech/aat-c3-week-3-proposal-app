// Regression tests for Astra Review 03. Written and seen failing before the code was changed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkProposal, type Flag } from '../lib/checks';
import { findGaps, IntakeSchema, type Intake } from '../lib/intake';
import { STANDARD_NEXT_STEPS } from '../lib/sections';
import { feeTerm, timelineTerm } from '../lib/terms';
import { BASE } from './checks.cases';

const raw = (given: Record<string, unknown> = {}) => ({ ...BASE, ...given });
const intake = (given: Record<string, unknown> = {}): Intake => IntakeSchema.parse(raw(given));
const CONTROL = 'We will automate order intake for one shared inbox.';
const flags = (given: Record<string, unknown> = {}, scope = CONTROL): Flag[] => checkProposal(intake(given), {
  introduction: 'Thank you for speaking with us.', scope, approach: 'We will connect the inbox to the spreadsheet.', deliverables: 'An automation workflow.', next_steps: STANDARD_NEXT_STEPS,
});
/** The exact warning must come from the right place, so an unrelated warning cannot make a test pass. */
const has = (f: Flag[], section: string, kind: string, severity: Flag['severity']) =>
  expect(f.map((x) => `${x.section}/${x.kind}/${x.severity}`)).toContain(`${section}/${kind}/${severity}`);
/** No warning, apart from the standing request to read a note that the client will see. */
const none = (f: Flag[]) => expect(f.filter((x) => x.kind !== 'note_review').map((x) => `${x.section}/${x.kind}: ${x.excerpt || x.message}`)).toEqual([]);

it('control is clean', () => none(flags()));

describe('H1 numbers are read exactly or refused', () => {
  const FIELDS = ['fee_min', 'fee_max'] as const;
  for (const field of FIELDS) {
    for (const v of ['6000,50', '6.000,50', '6,,000', '0.001', '6.000', '60,00', '1,5', '6,0000', ',500', '6 000', '$6000', '6k', '1e5', '-6000', '0', '6000.', '6,000.555', 'six thousand', '６０００', '0,500', '06000'])
      it(`${field} refuses ${JSON.stringify(v)}`, () => expect(IntakeSchema.safeParse(raw({ [field]: v })).success).toBe(false));
    for (const [v, n] of [['6000', 6000], ['6,000', 6000], ['6,000.50', 6000.5], ['6000.5', 6000.5], ['1,250,000', 1250000], [' 6000 ', 6000], [6000, 6000], [6000.5, 6000.5], ['0.50', 0.5]] as const)
      it(`${field} reads ${JSON.stringify(v)}`, () => expect(IntakeSchema.parse(raw({ [field]: v }))[field]).toBe(n));
  }
  for (const field of ['timeline_min', 'timeline_max']) {
    for (const v of ['1,5', '1.5', '4,000', '0', '-4', '4 weeks', 4.5]) it(`${field} refuses ${JSON.stringify(v)}`, () => expect(IntakeSchema.safeParse(raw({ [field]: v })).success).toBe(false));
    it(`${field} reads 4`, () => expect(IntakeSchema.parse(raw({ [field]: '4' }))[field as 'timeline_min']).toBe(4));
  }
  it('says what is wrong and how to type it', () => {
    const r = IntakeSchema.safeParse(raw({ fee_min: '6000,50' }));
    expect(r.success ? '' : r.error.issues[0].message).toMatch(/6,000\.50/);
    expect(r.success ? '' : r.error.issues[0].path.join()).toBe('fee_min');
  });
  it('blank stays blank', () => { for (const v of ['', null, undefined]) expect(IntakeSchema.parse(raw({ fee_min: v })).fee_min).toBeNull(); });
  it('prints cents in full', () => expect(feeTerm(intake({ fee_min: '6,000.50' })).value).toBe('USD 6,000.50'));
  it('prints both ends of a range', () => expect(feeTerm(intake({ fee_min: '5,000.25', fee_max: '7000' })).value).toBe('USD 5,000.25 to USD 7,000'));
});

describe('H2 notes cannot contradict the confirmed terms', () => {
  const nine = { pricing_notes: 'The project fee is $9,000.' }, two = { timeline_notes: 'Delivery will take two weeks.' };
  it('price note alone', () => has(flags(nine), 'pricing', 'price_conflict', 'block'));
  it('timeline note alone', () => has(flags(two), 'timeline', 'duration', 'block'));
  it('both together', () => { const f = flags({ ...nine, ...two }); has(f, 'pricing', 'price_conflict', 'block'); has(f, 'timeline', 'duration', 'block'); });
  it('range 5,000 to 7,000 with a 9,000 note', () => has(flags({ fee_min: 5000, fee_max: 7000, ...nine }), 'pricing', 'price_conflict', 'block'));
  it('range with only one end as the price', () => has(flags({ fee_min: 5000, fee_max: 7000, pricing_notes: 'The fee is $5,000.' }), 'pricing', 'price_conflict', 'block'));
  it('four days promised, no timeline agreed', () => has(flags({ timeline_status: 'not_agreed', timeline_min: null, timeline_notes: 'We will deliver in four days.' }), 'timeline', 'duration', 'block'));
  it('price in a note, no price agreed', () => has(flags({ pricing_status: 'not_agreed', fee_min: null, pricing_notes: 'It costs $9,000.' }), 'pricing', 'price_conflict', 'block'));
  for (const t of ['$9,000', 'All-in: $9,000', 'USD 6,000 p.a.', 'The fee is $6,000 and hosting costs $900 per year.', 'The total is 9,000.', 'It costs nine thousand.', 'The fee is GBP 6,000.', 'We charge $6,500 for this.', 'The total price is 9,000 altogether.', 'The fee is $6,000 per month.', 'A deposit of $9,000 is due first.'])
    it(`price note blocked: ${t}`, () => expect(flags({ pricing_notes: t }).some((x) => x.section === 'pricing' && x.severity === 'block')).toBe(true));
  for (const t of ['2 weeks', 'Go-live after 6 weeks.', 'The project takes a fortnight.', 'We will finish in a couple of weeks.', 'Delivery will take one week.', 'Everything will be ready in 10 days.', 'The work takes 3 months.', 'Phase 1 takes six weeks.'])
    it(`timeline note blocked: ${t}`, () => has(flags({ timeline_notes: t }), 'timeline', 'duration', 'block'));
  it('a promise in the wrong note is still caught', () => {
    has(flags({ pricing_notes: 'Delivery will take two weeks.' }), 'pricing', 'duration', 'block');
    expect(flags({ timeline_notes: 'The project fee is $9,000.' }).some((x) => x.section === 'timeline' && x.severity === 'block')).toBe(true);
  });
  it('deadline and date in a note need a person', () => {
    has(flags({ timeline_notes: 'We will launch by Friday.' }), 'timeline', 'deadline', 'confirm');
    has(flags({ timeline_notes: 'We will launch on 15 January 2027.' }), 'timeline', 'date', 'confirm');
  });
  it('a real two-week milestone is a question, not a block', () => {
    const f = flags({ timeline_notes: 'Phase 1, the design, takes two weeks.' });
    has(f, 'timeline', 'duration', 'confirm'); expect(f.some((x) => x.severity === 'block')).toBe(false);
  });
  it('a deposit is a question, not a block', () => {
    const f = flags({ pricing_notes: 'A deposit of $3,000 is due before we start.' });
    has(f, 'pricing', 'payment_note', 'confirm'); expect(f.some((x) => x.severity === 'block')).toBe(false);
  });
  for (const t of ['50% now, 50% at the end.', 'The price excludes VAT.']) it(`a condition on the price needs a person: ${t}`, () => has(flags({ pricing_notes: t }), 'pricing', 'payment_note', 'confirm'));
  it('payment days are not a delivery promise', () => expect(flags({ pricing_notes: 'Payment is due within 14 days of the invoice.' }).some((x) => x.severity === 'block')).toBe(false));
  for (const g of [{ pricing_notes: 'Please pay by bank transfer.' }, { pricing_notes: 'The fee is $6,000.' }, { pricing_notes: 'The fee is USD 6,000, paid once.' }, { fee_min: 5000, fee_max: 7000, pricing_notes: 'The price is between $5,000 and $7,000.' }, { timeline_notes: 'Delivery will take four weeks.' }, { timeline_notes: 'The work takes 28 days.' }, { timeline_notes: 'The start date depends on your approval.' }, { pricing_notes: 'All prices are in US dollars.' }, { timeline_notes: 'The four weeks start when you approve.' }])
    it(`harmless: ${JSON.stringify(g)}`, () => none(flags(g)));
});

describe('H3 amount, currency and billing interval are compared together', () => {
  const m = (supporting_material: string, more = {}) => flags({ supporting_material, ...more });
  for (const t of ['The fee is GBP 6,000.', 'The project fee is $6,000 per month.', 'The project fee is USD 9,000.', 'The fee is €6,000.', 'We quoted an hourly rate.', 'The fee is A$6,000.'])
    it(`material: ${t}`, () => has(m(t), 'pricing', 'material_price', 'confirm'));
  for (const t of ['The fee is USD 6,000.', 'The project fee is $6,000.', 'They want a monthly report of orders.', 'The one-time fee is $6,000.', 'They get a monthly cost report.'])
    it(`material is fine: ${t}`, () => none(m(t)));
  it('dollars are ambiguous, so $ matches CAD terms but USD does not', () => { none(m('The fee is $6,000.', { currency: 'CAD' })); has(m('The fee is USD 6,000.', { currency: 'CAD' }), 'pricing', 'material_price', 'confirm'); });
  const basis: [string, string, boolean][] = [
    ['hourly', 'Our daily rate applies.', true], ['hourly', 'Our hourly rate applies.', false], ['hourly', 'This is a monthly subscription fee.', true],
    ['monthly', 'You will be billed annually.', true], ['monthly', 'You will be billed monthly.', false], ['monthly', 'You pay an annual fee.', true], ['monthly', 'You pay a weekly fee.', true], ['monthly', 'Our hourly rate applies.', true], ['monthly', 'This is a one-time fee.', true],
    ['one_time', 'You will be billed annually.', true], ['one_time', 'This is a one-time fee.', false], ['one_time', 'Our daily rate applies.', true],
  ];
  for (const [fee_basis, text, bad] of basis) {
    it(`${fee_basis}, scope: ${text}`, () => { const f = flags({ fee_basis }, text); if (bad) has(f, 'scope', 'fee_basis', 'block'); else expect(f.some((x) => x.severity === 'block')).toBe(false); });
    it(`${fee_basis}, pricing note: ${text}`, () => { const f = flags({ fee_basis, pricing_notes: text }); if (bad) has(f, 'pricing', 'fee_basis', 'block'); else expect(f.some((x) => x.severity === 'block')).toBe(false); });
  }
  it('an hourly rate invoiced monthly is a question', () => { const f = flags({ fee_basis: 'hourly', pricing_notes: 'You will be billed monthly.' }); has(f, 'pricing', 'fee_basis', 'confirm'); });
  it('same number, other currency, is not "typed"', () => has(flags({ client_needs_summary: 'They lose $500 on late orders.' }, 'Late orders lose £500.'), 'scope', 'invented_amount', 'block'));
  it('monthly report stays clean', () => none(flags({}, 'You will receive a monthly report.')));
});

describe('H4 remote database needs a verified certificate', () => {
  afterEach(() => vi.unstubAllEnvs());
  const load = async () => (await import('../lib/db')).dbConfig;
  it('remote host is verified', async () => { const c = (await load())('postgres://u:p@db.example.com:5432/x'); expect(c.ssl).toMatchObject({ rejectUnauthorized: true, servername: 'db.example.com' }); });
  it('the address cannot switch verification off', async () => {
    for (const s of ['sslmode=disable', 'sslmode=no-verify', 'ssl=false', 'sslmode=require&uselibpqcompat=true', 'sslrootcert=/x']) {
      const c = (await load())(`postgres://u:p@db.example.com/x?${s}`);
      expect(c.ssl).toMatchObject({ rejectUnauthorized: true }); expect(c.connectionString).not.toMatch(/ssl/i);
    }
  });
  it('the word localhost elsewhere does not count as local', async () => { for (const u of ['postgres://localhost:p@db.example.com/x', 'postgres://u:p@db.example.com/localhost', 'postgres://u:p@localhost.example.com/x', 'postgres://u:p@db.example.com/x?application_name=127.0.0.1']) expect((await load())(u).ssl).toMatchObject({ rejectUnauthorized: true }); });
  it('a parameter cannot redirect the host', async () => expect((await load())('postgres://u:p@localhost/x?host=db.example.com').connectionString).not.toMatch(/example/));
  it('real local hosts need no certificate', async () => { for (const h of ['localhost', '127.0.0.1', '[::1]']) expect((await load())(`postgres://u:p@${h}:5432/x`).ssl).toBe(false); });
  it('uses the certificate authority it is given, also with \\n written out', async () => { vi.stubEnv('DATABASE_CA_CERT', '-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----'); expect((await load())('postgres://u:p@db.example.com/x').ssl).toMatchObject({ ca: '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----' }); });
  it('a bad address never appears in the error', async () => { const f = await load(); try { f('postgres://u:hunter2@@:bad'); expect.unreachable(); } catch (e) { expect(String(e)).not.toMatch(/hunter2/); } });
});

describe('M1 a correct period is never blocked', () => {
  for (const [unit, max] of [['days', 90], ['weeks', 12], ['months', 12]] as const) it(`1 to ${max} ${unit}`, () => {
    const bad: string[] = [];
    for (let v = 1; v <= max; v++) { const t = `We will deliver in ${v} ${v === 1 ? unit.slice(0, -1) : unit}.`; if (flags({ timeline_min: v, timeline_unit: unit }, t).length) bad.push(t); }
    expect(bad).toEqual([]);
  });
  it('ranges', () => { for (const [a, b] of [[7, 14], [7, 15], [14, 28], [3, 5]]) none(flags({ timeline_min: a, timeline_max: b, timeline_unit: 'days' }, `We will deliver in ${a} to ${b} days.`)); });
  it('28 days and 4 weeks are the same', () => none(flags({ timeline_min: 28, timeline_unit: 'days' }, 'We will deliver in four weeks.')));
  it('four days is not four weeks', () => has(flags({}, 'We will deliver in four days.'), 'scope', 'duration', 'block'));
  it('20 working days against 4 weeks is a question', () => has(flags({}, 'We will deliver in 20 working days.'), 'scope', 'duration', 'confirm'));
});

describe('M2 to M4 and the call date', () => {
  it('missing units are gaps, not silent defaults', () => {
    const { currency: _c, fee_basis: _f, timeline_unit: _t, ...rest } = BASE; void _c; void _f; void _t;
    const i = IntakeSchema.parse(rest);
    expect(findGaps(i).map((g) => g.field)).toEqual(expect.arrayContaining(['currency', 'fee_basis', 'timeline_unit']));
    expect(feeTerm(i).known).toBe(false); expect(timelineTerm(i).known).toBe(false);
  });
  it('units are not asked for when nothing is agreed', () => expect(findGaps(intake({ currency: '', fee_basis: '', timeline_unit: '', pricing_status: 'not_agreed', fee_min: null, timeline_status: 'not_agreed', timeline_min: null }))).toEqual([]));
  it('the call date cannot become a delivery date', () => { none(flags({}, 'Thank you for speaking with us on 28 December 2026.')); has(flags({}, 'The system will be ready on 28 December 2026.'), 'scope', 'date', 'block'); });
  it('changing the fee needs a new confirmation', () => {
    const id = (fee_min: number) => flags({ fee_min, supporting_material: 'The project fee is USD 9,000.' }).find((f) => f.kind === 'material_price')!.id;
    expect(id(6000)).not.toBe(id(8000)); expect(id(6000)).toBe(id(6000));
  });
  it('the call can be yesterday or today, not tomorrow, in the office time zone', () => {
    const late = new Date('2026-12-29T23:30:00Z'); // already 30 December in Lagos
    const gap = (d: string, now = late) => findGaps(intake({ date_of_call: d }), now).some((g) => g.field === 'date_of_call');
    expect([gap('2026-12-29'), gap('2026-12-30'), gap('2026-12-31')]).toEqual([false, false, true]);
    expect(gap('2026-12-30', new Date('2026-12-29T10:00:00Z'))).toBe(true);
  });
});
