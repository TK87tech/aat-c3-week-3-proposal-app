import { z } from 'zod';

const t = (max: number) => z.string().trim().max(max).default('');
const n = z.preprocess((v) => (v === '' || v === undefined || v === null ? null : Number(String(v).replace(/,/g, ''))), z.number().positive().max(1e10).nullable()).default(null);

export const CURRENCIES = ['USD', 'GBP', 'EUR', 'NGN', 'THB', 'AUD', 'CAD', 'ZAR', 'KES', 'GHS'] as const;

export const IntakeSchema = z.object({
  client_name: t(120),
  client_email: t(200),
  company_name: t(160),
  date_of_call: t(10),
  salesperson_name: t(120),
  client_needs_summary: t(4000),
  project_scope: t(4000),
  goals_and_objectives: t(4000),
  recommended_services: t(4000),
  timeline_status: z.enum(['', 'agreed', 'not_agreed']).default(''),
  timeline_min: n,
  timeline_max: n,
  timeline_unit: z.enum(['days', 'weeks', 'months']).default('weeks'),
  timeline_notes: t(1500),
  pricing_status: z.enum(['', 'agreed', 'not_agreed']).default(''),
  fee_basis: z.enum(['one_time', 'monthly', 'hourly']).default('one_time'),
  fee_min: n,
  fee_max: n,
  currency: z.enum(CURRENCIES).default('USD'),
  pricing_notes: t(1500),
  private_budget: t(200),
  supporting_material: t(30000),
  supporting_name: t(200),
});
export type Intake = z.infer<typeof IntakeSchema>;

export interface Gap { field: string; label: string; question: string; level: 'write' | 'submit' }

const VAGUE = /^(tb[cda]|n\/?a|none|nil|unknown|asap|soon|later|not sure|pending|to be (confirmed|decided|agreed|discussed)|same as (before|usual)|as discussed|[?\-.\s]+|x+|test)[.!?]*$/i;
export const isVague = (s: string) => !s.trim() || VAGUE.test(s.trim());
export const isEmail = (s: string) => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(s);
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

/** What is missing or too vague to use. "write" stops the draft, "submit" stops approval. */
export function findGaps(i: Intake, today = new Date()): Gap[] {
  const gaps: Gap[] = [];
  const add = (field: string, label: string, question: string, level: Gap['level']) => gaps.push({ field, label, question, level });
  if (isVague(i.client_name)) add('client_name', 'Client name', 'Who is the proposal addressed to?', 'write');
  if (isVague(i.company_name)) add('company_name', 'Company name', 'Which company is this for?', 'write');
  const long: [keyof Intake, string, string, Gap['level']][] = [
    ['client_needs_summary', "Client's needs", 'What problem did the client describe on the call?', 'write'],
    ['project_scope', 'Project scope', 'What does the client want built or delivered, and what is left out?', 'write'],
    ['recommended_services', 'Services or deliverables', 'What exactly will the client receive?', 'write'],
    ['goals_and_objectives', 'Goals', 'What result does the client want from this work?', 'submit'],
  ];
  for (const [f, label, question, level] of long) {
    const v = String(i[f] ?? '');
    if (isVague(v)) add(f, label, question, level);
    else if (v.length < 15) add(f, label, `"${v}" is too short to write from. ${question}`, level);
  }
  if (!isEmail(i.client_email)) add('client_email', 'Client email', i.client_email ? `"${i.client_email}" is not a complete email address.` : 'Where should the approved proposal be sent?', 'submit');
  if (!isDate(i.date_of_call)) add('date_of_call', 'Date of call', 'When did the call take place?', 'submit');
  else if (Date.parse(i.date_of_call) > today.getTime() + 864e5) add('date_of_call', 'Date of call', 'The call date is in the future. Is it correct?', 'submit');
  if (isVague(i.salesperson_name)) add('salesperson_name', 'Salesperson', 'Whose name goes on the proposal?', 'submit');
  if (i.timeline_status === '') add('timeline_min', 'Timeline', 'How long will the work take? If it is not agreed, choose "Not agreed yet".', 'submit');
  if (i.timeline_status === 'agreed' && !i.timeline_min) add('timeline_min', 'Timeline', 'The timeline is marked as agreed, but no length is given.', 'submit');
  if (i.timeline_min && i.timeline_max && i.timeline_max < i.timeline_min) add('timeline_max', 'Timeline', 'The longest time is shorter than the shortest time.', 'submit');
  if (i.pricing_status === '') add('fee_min', 'Price', 'What price was discussed? If it is not agreed, choose "Not agreed yet".', 'submit');
  if (i.pricing_status === 'agreed' && !i.fee_min) add('fee_min', 'Price', 'The price is marked as agreed, but no amount is given.', 'submit');
  if (i.fee_min && i.fee_max && i.fee_max < i.fee_min) add('fee_max', 'Price', 'The highest price is lower than the lowest price.', 'submit');
  return gaps;
}
