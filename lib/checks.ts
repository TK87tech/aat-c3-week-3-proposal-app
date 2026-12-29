import { createHash } from 'crypto';
import type { Intake } from './intake';
import { SECTION_TITLES, SECTIONS, type Sections } from './sections';
import { feeTerm, timelineTerm } from './terms';

/**
 * Checks the proposal text against what the salesperson typed.
 * "block"   = must be corrected before approval.
 * "confirm" = a person must confirm this exact sentence.
 * These rules catch numbers, terms and known risky wording. They cannot judge meaning:
 * an invented statement without a number still needs a human reader.
 */
export interface Flag { id: string; section: string; kind: string; severity: 'block' | 'confirm'; message: string; excerpt: string }

const CUR = 'USD|GBP|EUR|NGN|THB|AUD|CAD|ZAR|KES|GHS|INR|JPY|SGD|AED';
const SYM = '(?:US|AU?|CA?|S|HK)?\\$|£|€|₦|¥|฿|₹|₵';
const NAMES = 'dollars?|pounds?|euros?|naira|baht|rand|shillings?|cedis?|bucks';
const WORD = 'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million';
const WORDS = `(?:${WORD})(?:[\\s-]+(?:and[\\s-]+)?(?:${WORD}))*`;
const NUM = '\\d+(?:[,.\\s]\\d{3})*(?:\\.\\d+)?';
const MULT = '(?:\\s?(?:k|m|thousand|million)\\b)?';

const VAL: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
function wordsToNumber(s: string): number {
  let total = 0, cur = 0;
  for (const w of s.toLowerCase().split(/[\s-]+/)) {
    if (w in VAL) cur += VAL[w];
    else if (w === 'hundred') cur = (cur || 1) * 100;
    else if (w === 'thousand') { total += (cur || 1) * 1000; cur = 0; }
    else if (w === 'million') { total += (cur || 1) * 1e6; cur = 0; }
  }
  return total + cur;
}
function toNumber(raw: string): number {
  const s = raw.toLowerCase();
  const d = s.match(/\d[\d,.\s]*/);
  if (!d) { const w = s.match(new RegExp(WORDS, 'i')); return w ? wordsToNumber(w[0]) : NaN; }
  let v = Number(d[0].trim().replace(/[,\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(/\.$/, ''));
  if (/\d\s?(k|thousand)\b/.test(s)) v *= 1e3;
  if (/\d\s?(m|million)\b/.test(s)) v *= 1e6;
  return v;
}

const MONEY = new RegExp(
  `(?:(?:${SYM})\\s?|\\b(?:${CUR})\\s?)${NUM}${MULT}|\\b${NUM}${MULT}\\s?(?:(?:${CUR})\\b|(?:${NAMES})\\b|[£€₦฿₹₵$])|\\b${WORDS}\\s(?:(?:US|Australian|Canadian)\\s)?(?:${NAMES}|${CUR})\\b|\\b\\d+(?:\\.\\d+)?k\\b`, 'gi');
const BIG = /\b\d{1,3}(?:,\d{3})+\b|\b\d{4,}\b/g;
const PRICE_WORD = /\b(fee|fees|price[ds]?|pricing|cost|costs|charge[ds]?|quote[ds]?|quotation|budget|invest(?:ment)?|pay(?:ment|able)?|invoice total|subscription|retainer|rate)\b/i;
const OUR_PRICE = /\b(our|the|this|total|one-time|project|fixed|monthly|annual|final|agreed|your)\s+(?:\w+\s+){0,2}(fee|price|cost|quote|quotation|charge|investment|subscription|retainer|rate|payment)\b|\bwe(?:'ll| will| would)?\s+charge\b|\bpriced at\b|\byou(?:'ll| will| would)?\s+pay\b/i;
const DURATION = new RegExp(`\\b(\\d+(?:\\.\\d+)?|${WORDS})(?:\\s?(?:-|–|to|or)\\s?(\\d+|${WORDS}))?[\\s-]+(?:business\\s|working\\s|calendar\\s|full\\s)?(minute|hour|day|week|month|quarter|year)s?\\b`, 'gi');
const FREQ = /\b(?:(?:each|every|per|a)\s+(?:single\s+)?(day|week|month|quarter|year)|(daily|weekly|monthly|quarterly|yearly|annually))\b/gi;
const PCT = new RegExp(`\\b(${NUM}|${WORDS})\\s?(?:%|percent\\b|per cent\\b)`, 'gi');
const DATE = /\b(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:january|february|march|april|may|june|july|august|september|october|november|december)|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?)(?:,?\s+\d{4})?\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/gi;
const RECURRING = /\b(?:monthly|weekly|annual|yearly|quarterly|recurring|ongoing)\s+(?:\w+\s+)?(?:subscription|fee|payment|charge|retainer|billing|price|cost|rate|instal?ments?)\b|\b(?:per|a|each|every)\s+month\b(?=[^.]*\b(?:fee|price|pay|charge|subscription)\b)|\bsubscription (?:fee|price|plan)\b/i;
const HOURLY = /\b(?:hourly|daily|day)\s+(?:rate|fee|charge)\b|\bper hour\b/i;
const ONETIME = /\b(?:one-time|one-off|single|fixed)\s+(?:\w+\s+)?(?:fee|payment|charge|price|cost)\b/i;
const RISKY: [RegExp, string][] = [
  [/\bguarantee[ds]?\b|\b100% (?:accurate|secure|uptime)\b/i, 'This promises a guaranteed result. Was that agreed?'],
  [/\b(?:free of charge|at no (?:extra |additional )?cost|for free|complimentary)\b/i, 'This offers something for free. Was that agreed?'],
  [/\b(?:discount|refund|money-back|waive[ds]?)\b/i, 'This mentions a discount or refund. Was that agreed?'],
  [/\b(?:subscription|retainer|instal?ments?|deposit|upfront)\b/i, 'This mentions a payment arrangement. Does it match the confirmed price terms?'],
  [/\bbudget\b/i, "This mentions a budget. The client's budget is usually private."],
  [/\b(?:unlimited|lifetime|24\/7|round-the-clock)\b/i, 'This is an open-ended promise. Was it agreed?'],
];

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const sentences = (text: string) => text.split(/\n+/).flatMap((l) => l.split(/(?<=[.!?])\s+(?=[A-Z"“])/)).map(norm).filter(Boolean);
const uniq = <T,>(a: T[]) => [...new Set(a)];
const moneyIn = (s: string) => uniq((s.match(MONEY) ?? []).map(norm));
const perWord = (w: string) => ({ daily: 'day', weekly: 'week', monthly: 'month', quarterly: 'quarter', yearly: 'year', annually: 'year' }[w] ?? w);

interface Dur { text: string; min: number; max: number; unit: string }
function durations(s: string): Dur[] {
  return [...s.matchAll(DURATION)].map((m) => {
    const min = toNumber(m[1]);
    return { text: norm(m[0]), min, max: m[2] ? toNumber(m[2]) : min, unit: m[3].toLowerCase() };
  });
}
const same = (a: Dur, b: Dur) => a.unit === b.unit && a.min === b.min && a.max === b.max;

function flag(section: string, kind: string, severity: Flag['severity'], message: string, excerpt: string, key = ''): Flag {
  const id = createHash('sha256').update([section, kind, key, excerpt].join('|')).digest('hex').slice(0, 16);
  return { id, section, kind, severity, message, excerpt };
}

export function checkProposal(i: Intake, s: Sections, questions: string[] = []): Flag[] {
  const out: Flag[] = [];
  const typed = [i.client_needs_summary, i.project_scope, i.goals_and_objectives, i.recommended_services, i.timeline_notes, i.pricing_notes, i.supporting_material].join('\n');
  const typedMoney = moneyIn(typed).map(toNumber);
  const typedDur = durations(typed);
  const typedFreq = [...typed.matchAll(FREQ)].map((m) => perWord((m[1] ?? m[2]).toLowerCase()));
  const typedPct = [...typed.matchAll(PCT)].map((m) => toNumber(m[1]));
  const typedDates = (typed.match(DATE) ?? []).map((d) => norm(d).toLowerCase());
  const budget = i.private_budget ? [...moneyIn(i.private_budget), ...(i.private_budget.match(BIG) ?? [])].map(toNumber) : [];
  const fees = [i.fee_min, i.fee_max].filter((v): v is number => !!v);
  const agreed: Dur | null = i.timeline_status === 'agreed' && i.timeline_min
    ? { text: '', min: i.timeline_min, max: i.timeline_max && i.timeline_max > i.timeline_min ? i.timeline_max : i.timeline_min, unit: i.timeline_unit.replace(/s$/, '') } : null;

  const areas: { key: string; title: string; text: string; note: boolean }[] = [
    ...SECTIONS.map((k) => ({ key: k as string, title: SECTION_TITLES[k], text: s[k] ?? '', note: false })),
    { key: 'timeline', title: 'Timeline note', text: i.timeline_notes, note: true },
    { key: 'pricing', title: 'Pricing note', text: i.pricing_notes, note: true },
  ];

  for (const a of areas) {
    if (!a.note && !a.text.trim()) { out.push(flag(a.key, 'empty', 'block', `${a.title} is empty.`, '')); continue; }
    for (const line of sentences(a.text)) {
      if (/\{\{.*?\}\}|\[[A-Z_ ]{3,}\]|\b(?:TBC|TBD|TBA|lorem ipsum)\b/.test(line)) out.push(flag(a.key, 'placeholder', 'block', 'A placeholder was left in the text.', line));

      const amounts = moneyIn(line);
      if (PRICE_WORD.test(line)) for (const b of line.match(BIG) ?? []) if (!/^(19|20)\d\d$/.test(b) && !amounts.some((x) => x.includes(b))) amounts.push(b);
      for (const m of amounts) {
        const v = toNumber(m);
        if (budget.includes(v) && !fees.includes(v)) out.push(flag(a.key, 'private_budget', 'block', `${m} is the client's private budget. It must not appear in the proposal.`, line, m));
        else if (a.note && a.key === 'pricing') { if (!i.fee_min && OUR_PRICE.test(line)) out.push(flag(a.key, 'price_conflict', 'block', `The note gives a price (${m}), but no price is confirmed.`, line, m)); }
        else if (OUR_PRICE.test(line)) out.push(flag(a.key, 'price_in_text', 'block', `${m} is written as a price here. The price may only appear in the Pricing section, from the confirmed terms (${feeTerm(i).value}).`, line, m));
        else if (!typedMoney.includes(v)) out.push(flag(a.key, 'invented_amount', 'block', `${m} does not appear in anything the salesperson entered.`, line, m));
        else out.push(flag(a.key, 'amount', 'confirm', `${m} appears here. Is it used correctly, and may the client see it?`, line, m));
      }

      const priced = i.pricing_status === 'agreed';
      if (RECURRING.test(line) && !(priced && i.fee_basis === 'monthly')) out.push(flag(a.key, 'fee_basis', 'block', `This describes a repeating payment. The confirmed terms say: ${feeTerm(i).label}, ${feeTerm(i).value}.`, line));
      else if (HOURLY.test(line) && !(priced && i.fee_basis === 'hourly')) out.push(flag(a.key, 'fee_basis', 'block', `This describes an hourly or daily rate. The confirmed terms say: ${feeTerm(i).label}, ${feeTerm(i).value}.`, line));
      else if (ONETIME.test(line) && !(priced && i.fee_basis === 'one_time')) out.push(flag(a.key, 'fee_basis', 'block', `This describes a one-time payment. The confirmed terms say: ${feeTerm(i).label}, ${feeTerm(i).value}.`, line));

      for (const d of durations(line)) {
        if (agreed && same(d, agreed)) continue;
        if (a.note) { if (agreed && d.unit !== agreed.unit || (agreed && d.max > agreed.max)) out.push(flag(a.key, 'duration', 'confirm', `The note says "${d.text}". The agreed delivery period is ${timelineTerm(i).value}. Do they fit together?`, line, d.text)); continue; }
        if (typedDur.some((x) => same(x, d))) out.push(flag(a.key, 'duration', 'confirm', `"${d.text}" comes from the inputs, but it is not the agreed delivery period (${timelineTerm(i).value}). Is it used correctly?`, line, d.text));
        else out.push(flag(a.key, 'duration', 'block', `"${d.text}" does not match the confirmed delivery period (${timelineTerm(i).value}) or anything the salesperson entered.`, line, d.text));
      }
      if (!a.note) for (const m of line.matchAll(FREQ)) {
        const u = perWord((m[1] ?? m[2]).toLowerCase());
        if (!typedFreq.includes(u)) out.push(flag(a.key, 'frequency', 'confirm', `"${m[0]}" was not in the inputs. Is it true?`, line, m[0].toLowerCase()));
      }
      if (!a.note) for (const m of line.matchAll(PCT)) if (!typedPct.includes(toNumber(m[1]))) out.push(flag(a.key, 'percentage', 'block', `"${m[0]}" does not appear in anything the salesperson entered.`, line, m[0]));
      if (!a.note) for (const d of line.match(DATE) ?? []) if (!typedDates.includes(norm(d).toLowerCase())) out.push(flag(a.key, 'date', 'block', `The date "${norm(d)}" does not appear in the notes the salesperson entered.`, line, norm(d)));
      for (const link of line.match(/https?:\/\/\S+|www\.\S+|[^\s@]+@[^\s@]+\.\w+/gi) ?? []) out.push(flag(a.key, 'link', 'confirm', `The text contains "${link}". Should the client see it?`, line, link));
      const already = out.some((f) => f.section === a.key && f.excerpt === line && f.severity === 'block');
      if (!already) for (const [re, msg] of RISKY) if (re.test(line)) { out.push(flag(a.key, 'wording', 'confirm', msg, line, msg)); break; }
    }
  }

  // The supporting material disagrees with the confirmed terms.
  if (i.supporting_material) {
    const other = uniq(sentences(i.supporting_material).filter((l) => PRICE_WORD.test(l)).flatMap(moneyIn).filter((m) => !fees.includes(toNumber(m))));
    if (other.length) out.push(flag('pricing', 'material_price', 'confirm', `The supporting material mentions ${other.slice(0, 4).join(', ')}. The proposal will say ${feeTerm(i).value}. Is that right?`, '', other.join()));
    const dl = uniq(sentences(i.supporting_material).filter((l) => /\b(deliver|launch|go live|complete|timeline|deadline|finish|ready)/i.test(l)).flatMap(durations).filter((d) => !agreed || !same(d, agreed)).map((d) => d.text));
    if (dl.length) out.push(flag('timeline', 'material_time', 'confirm', `The supporting material mentions ${dl.slice(0, 4).join(', ')}. The proposal will say ${timelineTerm(i).value}. Is that right?`, '', dl.join()));
  }
  for (const qn of questions) out.push(flag('general', 'question', 'confirm', `Claude asks: ${qn}`, '', qn));
  const seen = new Set<string>();
  return out.filter((f) => !seen.has(f.id) && seen.add(f.id));
}
