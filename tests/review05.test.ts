import { describe, expect, it } from 'vitest';
import { IntakeSchema } from '../lib/intake';
import { BASE } from './checks.cases';

const fieldsRefused = (given: Record<string, unknown>) => { const r = IntakeSchema.safeParse({ ...BASE, ...given }); return r.success ? [] : r.error.issues.map((x) => x.path.join('.')); };
const ONE_LINE = ['client_name', 'company_name', 'salesperson_name', 'client_email', 'supporting_name'];
const BAD: [string, string][] = [
  ['line break', '\n'], ['carriage return', '\r'], ['Windows line break', '\r\n'], ['tab', '\t'], ['null', '\0'], ['escape', '\x1b'], ['delete', '\x7f'],
  ['next line', '\u0085'], ['line separator', '\u2028'], ['paragraph separator', '\u2029'], ['text direction override', '\u202e'],
];

describe('one-line fields refuse line breaks and control characters', () => {
  for (const field of ONE_LINE) for (const [name, ch] of BAD)
    it(`${field}: ${name}`, () => expect(fieldsRefused({ [field]: `a@b.co${ch}Bcc: x@example.com` })).toEqual([field]));
  it('real names, addresses and file names still pass', () => {
    expect(fieldsRefused({ client_name: "Anyanwụ O'Neil-Çelik", company_name: 'Müller & Söhne (Pty) Ltd.', salesperson_name: '李 小龙', client_email: 'ada+test@example.com', supporting_name: 'call notes v2 (final).pdf' })).toEqual([]);
  });
  it('spaces and line breaks around a pasted value are removed, not refused', () => {
    expect(IntakeSchema.parse({ ...BASE, client_name: '  Ada Obi\n' }).client_name).toBe('Ada Obi');
  });
  it('long answers may still have several lines', () => expect(fieldsRefused({ project_scope: 'One.\nTwo.\n\n- Three', supporting_material: 'a\tb\nc' })).toEqual([]));
  it('a long answer with a null character is refused clearly, because the database cannot store it', () => expect(fieldsRefused({ project_scope: 'One\0Two' })).toEqual(['project_scope']));
});
