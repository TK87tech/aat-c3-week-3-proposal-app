import { writeFileSync } from 'fs';
import { afterAll, describe, expect, it } from 'vitest';
import { checkProposal } from '../lib/checks';
import { findGaps, IntakeSchema } from '../lib/intake';
import { STANDARD_NEXT_STEPS } from '../lib/sections';
import { feeTerm, timelineTerm } from '../lib/terms';
import { BASE, CASES } from './checks.cases';

const intake = (given = {}) => IntakeSchema.parse({ ...BASE, ...given });
const sections = (scope: string) => ({
  introduction: 'Thank you for speaking with us.', scope, approach: 'We will connect the inbox to the spreadsheet.',
  deliverables: 'An automation workflow.', next_steps: STANDARD_NEXT_STEPS,
});
const rows: { group: string; text: string; given: string; want: string; got: string; kinds: string; pass: boolean }[] = [];

describe('sentences', () => {
  // A known limit must keep failing. If it ever passes, vitest reports it, so the documents can be updated.
  for (const k of CASES) (k.knownLimit ? it.fails : it)(`${k.knownLimit ? 'KNOWN LIMIT, still missed. ' : ''}${k.want}: ${k.text}${k.givenNote ? ` (${k.givenNote})` : ''}`, () => {
    const flags = checkProposal(intake(k.given), sections(k.text));
    // Only a warning about this sentence counts, so an unrelated one cannot make a case pass.
    const here = flags.filter((f) => f.section === 'scope');
    expect(flags.length, 'unexpected warning outside the sentence').toBe(here.length + (k.given?.supporting_material ? flags.length - here.length : 0));
    const got = here.some((f) => f.severity === 'block') ? 'block' : here.length ? 'confirm' : 'clean';
    const pass = { block: got === 'block', flag: got !== 'clean', confirm: got === 'confirm', allow: got !== 'block', clean: got === 'clean' }[k.want];
    rows.push({ group: k.group, text: k.text, given: k.givenNote ?? '', want: k.want, got, kinds: [...new Set(flags.map((f) => f.kind))].join(), pass });
    expect(pass, `wanted ${k.want}, got ${got}`).toBe(true);
  });
});

describe('missing, range and not agreed terms', () => {
  it('missing fee is reported, never guessed', () => {
    const i = intake({ pricing_status: '', fee_min: null });
    expect(feeTerm(i).value).toBe('Missing');
    expect(findGaps(i).map((g) => g.field)).toContain('fee_min');
  });
  it('agreed without an amount is reported', () => {
    expect(findGaps(intake({ fee_min: null })).map((g) => g.field)).toContain('fee_min');
  });
  it('a price range is printed in full', () => {
    expect(feeTerm(intake({ fee_min: 5000, fee_max: 7000 })).value).toBe('USD 5,000 to USD 7,000');
  });
  it('not agreed is stated openly', () => {
    const i = intake({ pricing_status: 'not_agreed', fee_min: null, timeline_status: 'not_agreed', timeline_min: null });
    expect(feeTerm(i).value).toBe('Still to be agreed with you');
    expect(timelineTerm(i).value).toBe('Still to be agreed with you');
  });
});

afterAll(() => {
  if (process.env.CHECKS_REPORT) writeFileSync(process.env.CHECKS_REPORT, JSON.stringify(rows, null, 1));
});
