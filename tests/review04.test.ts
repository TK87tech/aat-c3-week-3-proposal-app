// Regression tests for Astra Review 04: wording the rules do not know must reach a person.
import { describe, expect, it } from 'vitest';
import { checkProposal } from '../lib/checks';
import { IntakeSchema } from '../lib/intake';
import { STANDARD_NEXT_STEPS } from '../lib/sections';
import { BASE } from './checks.cases';

const flags = (given: Record<string, unknown>) => checkProposal(IntakeSchema.parse({ ...BASE, ...given }), {
  introduction: 'Thank you for speaking with us.', scope: 'We will automate order intake for one shared inbox.', approach: 'We will connect the inbox to the spreadsheet.', deliverables: 'An automation workflow.', next_steps: STANDARD_NEXT_STEPS,
});
const kinds = (given: Record<string, unknown>) => flags(given).map((f) => `${f.section}/${f.kind}/${f.severity}`);
const FEES = ['The fee is USD 6,000 per month.', 'The fee is USD 6,000 per calendar month.', 'The fee is USD 6,000 billed monthly.', 'The fee is 6,000 pounds.', 'The fee is 6,000 British pounds.', 'The fee is USD 9,000.', 'The total is USD 9,000.', 'USD 6,000, renewed each year.', 'Six thousand, invoiced on a monthly cycle.', 'They agreed 9,000 USD.'];

describe('a conflict always reaches a person', () => {
  for (const t of FEES) {
    it(`note: ${t}`, () => expect(flags({ pricing_notes: t }).some((f) => f.section === 'pricing')).toBe(true));
    it(`material: ${t}`, () => expect(kinds({ supporting_material: t })).toContain('pricing/material_price/confirm'));
  }
  for (const t of ['Delivery will take 2 weeks.', 'The project takes two weeks.', 'They expect it in a couple of weeks.', 'Two weeks was mentioned.'])
    it(`material time: ${t}`, () => expect(kinds({ supporting_material: t })).toContain('timeline/material_time/confirm'));
});
describe('no needless questions', () => {
  for (const t of ['The fee is USD 6,000.', 'The work takes four weeks.', 'They have 12 staff and one shared inbox.', 'Copying takes three hours every day.', 'They want a monthly report.', 'Orders arrive from 14 shops.'])
    it(`material is fine: ${t}`, () => expect(kinds({ supporting_material: t })).toEqual([]));
  it('no notes, no question about notes', () => expect(kinds({})).toEqual([]));
});
describe('note review', () => {
  const id = (g: Record<string, unknown>) => flags({ pricing_notes: 'Please pay by bank transfer.', ...g }).find((f) => f.kind === 'note_review')!.id;
  it('shows the note beside the confirmed terms', () => {
    const f = flags({ pricing_notes: 'Please pay by bank transfer.' });
    expect(f).toHaveLength(1); expect(f[0]).toMatchObject({ section: 'pricing', kind: 'note_review', severity: 'confirm', excerpt: 'Please pay by bank transfer.' });
    expect(f[0].message).toContain('One-time project fee: USD 6,000'); expect(f[0].message).toContain('4 weeks');
  });
  it('must be confirmed again when the note, fee, basis or time changes', () => {
    const ids = [id({}), id({ pricing_notes: 'Please pay by card.' }), id({ fee_min: 8000 }), id({ fee_basis: 'monthly' }), id({ timeline_min: 5 })];
    expect(new Set(ids).size).toBe(5); expect(id({})).toBe(ids[0]);
  });
});
