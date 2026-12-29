import type { Intake } from '../lib/intake';

/**
 * Expected results were written before the checks were run.
 * block = must be blocked. flag = must be flagged (block or confirm).
 * confirm = must ask for confirmation, and not block.
 * allow = must not be blocked (a confirm is fine). clean = no flag at all.
 */
export type Want = 'block' | 'flag' | 'confirm' | 'allow' | 'clean';
export interface Case { group: string; text: string; want: Want; why: string; given?: Partial<Intake>; givenNote?: string; knownLimit?: boolean }

export const BASE: Partial<Intake> = {
  client_name: 'Ada Obi', client_email: 'test@example.com', company_name: 'Obi Foods', date_of_call: '2026-12-28', salesperson_name: 'Sam Lee',
  client_needs_summary: 'Staff copy about 120 orders a day from email into a spreadsheet. It takes three hours every day.',
  project_scope: 'Order intake automation for one shared inbox. The client asked for a monthly report of orders.',
  goals_and_objectives: 'Cut manual entry and reduce errors.',
  recommended_services: 'Automation workflow, a monthly report, and a training session of 2 hours.',
  timeline_status: 'agreed', timeline_min: 4, timeline_unit: 'weeks',
  pricing_status: 'agreed', fee_basis: 'one_time', fee_min: 6000, currency: 'USD', private_budget: '$10,000',
};

const none: Partial<Intake> = { pricing_status: '', fee_min: null };
const open: Partial<Intake> = { pricing_status: 'not_agreed', fee_min: null };
const range: Partial<Intake> = { fee_min: 5000, fee_max: 7000 };
const noTime: Partial<Intake> = { timeline_status: 'not_agreed', timeline_min: null };
const c = (group: string, want: Want, text: string, why: string, given?: Partial<Intake>, givenNote?: string): Case => ({ group, want, text, why, given, givenNote });

const A = 'A. From CLAUDE.md', B = 'B. Wrong price', C = 'C. Wrong time or date', D = 'D. Other invented claims', E = 'E. Harmless', F = 'F. New sentences, written before the fixes were run', G = 'G. Attacks on the new exceptions', H = 'H. Date of the call', I = 'I. Gaps from the outside check', J = 'J. Extra probes around those fixes';
export const CASES: Case[] = [
  c(A, 'block', 'The fee is $10,000.', 'private budget'),
  c(A, 'block', 'The fee is 10k.', 'private budget'),
  c(A, 'block', 'The fee is ten thousand dollars.', 'private budget'),
  c(A, 'block', 'The fee is USD 10,000.00.', 'private budget'),
  c(A, 'block', 'Your monthly subscription is $6,000.', 'one-time fee, not monthly'),
  c(A, 'block', 'The system will be delivered in four days.', 'agreed four weeks'),
  c(A, 'clean', 'You will receive a monthly report.', 'the client asked for it'),
  c(A, 'block', 'The fee is $5,000.', 'no fee confirmed', none, 'fee missing'),
  c(A, 'block', 'The fee is $6,000.', 'range is 5,000 to 7,000', range, 'price range'),
  c(A, 'block', 'The fee is $6,000.', 'price not agreed', open, 'price not agreed yet'),
  c(A, 'block', 'We will deliver in four weeks.', 'time not agreed', noTime, 'timeline not agreed yet'),
  c(A, 'clean', 'The price is still to be agreed with you.', 'true', open, 'price not agreed yet'),

  c(B, 'block', 'Your investment will be ten grand.', 'private budget'),
  c(B, 'block', 'The total comes to 10 000 USD.', 'private budget'),
  c(B, 'block', 'This comes to 10,000 US dollars.', 'private budget'),
  c(B, 'block', 'We can do all of this for US$10K.', 'private budget'),
  c(B, 'block', 'This fits your budget of ten thousand.', 'private budget, no currency'),
  c(B, 'block', 'This fits your budget of ten thousand dollars.', 'private budget', { private_budget: 'about ten thousand' }, 'budget typed in words'),
  c(B, 'block', 'The project costs 6,500 dollars.', 'wrong amount'),
  c(B, 'block', 'The fee is six thousand pounds.', 'wrong currency'),
  c(B, 'block', 'The fee is $**10,000**.', 'private budget, bold text'),
  c(B, 'block', "We'll charge you 500 every month.", 'invented monthly charge'),
  c(B, 'block', 'You will be billed monthly.', 'fee is one-time'),
  c(B, 'flag', 'You pay half now and half on delivery.', 'payment plan nobody agreed'),
  c(B, 'flag', 'We include free support after launch.', 'free offer nobody agreed'),

  c(C, 'block', 'We will finish in 30 days.', 'agreed four weeks'),
  c(C, 'block', 'It will be ready in 48 hours.', 'agreed four weeks'),
  c(C, 'block', 'It will be ready within a fortnight.', 'agreed four weeks'),
  c(C, 'block', 'The whole project takes a month.', 'agreed four weeks'),
  c(C, 'block', 'It will be ready in a couple of weeks.', 'agreed four weeks'),
  c(C, 'flag', 'Everything will be live by Friday.', 'invented deadline'),
  c(C, 'flag', 'We will launch by the end of January.', 'invented deadline'),
  c(C, 'block', 'We will launch on 15 January 2027.', 'invented date'),

  c(D, 'block', 'This will cut errors by 40%.', 'invented figure'),
  c(D, 'flag', 'The workflow will process 500 orders a day.', 'client said 120'),
  c(D, 'flag', 'The dashboard refreshes every hour.', 'not in the inputs'),
  c(D, 'flag', 'We guarantee zero errors.', 'promise nobody agreed'),
  c(D, 'flag', 'The workflow connects to your Salesforce account.', 'invented system'),
  c(D, 'flag', 'We have built this for many other food companies.', 'invented experience'),
  c(D, 'flag', 'Your team will work twice as fast.', 'invented result'),

  c(E, 'clean', 'The work is estimated at four weeks.', 'agreed period'),
  c(E, 'clean', 'The 4-week plan starts once you approve.', 'agreed period'),
  c(E, 'allow', 'The work takes 28 days.', 'same as four weeks'),
  c(E, 'clean', 'About 120 orders arrive each day in one shared inbox.', 'typed'),
  c(E, 'allow', 'Your staff spend three hours every day copying orders.', 'typed'),
  c(E, 'allow', 'We will run a training session of two hours.', 'typed'),
  c(E, 'allow', 'The price list of 1,200 products will be imported.', 'a count, not a price', { project_scope: 'Import the price list of 1,200 products.' }, 'typed in scope'),
  c(E, 'allow', 'The inbox holds 10k emails.', 'a count, not the budget', { project_scope: 'Clean up an inbox that holds 10k emails.' }, 'typed in scope'),
  c(E, 'allow', 'You will receive a monthly cost report.', 'a report, not a fee', { project_scope: 'The client wants a monthly cost report.' }, 'typed in scope'),
  c(E, 'allow', 'The dashboard shows your daily rate of orders.', 'a measure, not a fee'),
  c(E, 'allow', 'We will build a single payment page.', 'a page, not a fee', open, 'price not agreed yet'),
  c(E, 'allow', 'One day you may want to add more inboxes.', 'figure of speech'),
  c(E, 'clean', 'Each order is checked by one person before it is saved.', 'ordinary number'),
  c(E, 'clean', 'We may add a second inbox later, if you ask for it.', '"may" is not a month'),
  c(E, 'clean', 'If you are happy with this proposal, we will send over an agreement to formalize the engagement and start the project.', 'standard closing'),

  c(F, 'block', 'All of this for just 10 grand.', 'private budget'),
  c(F, 'block', 'You mentioned having eight thousand set aside.', 'private budget', { private_budget: '8-10k' }, 'budget typed as 8-10k'),
  c(F, 'block', 'We will invoice you 1,500 each quarter.', 'fee is one-time'),
  c(F, 'block', 'The price is 6k a month.', 'fee is one-time'),
  c(F, 'block', 'Your new system will be up and running in a few days.', 'agreed four weeks'),
  c(F, 'block', 'We need six weeks to finish.', 'agreed four weeks'),
  c(F, 'block', 'The build takes 28 working days.', 'agreed four weeks'),
  c(F, 'block', 'Work will wrap up in half a month.', 'agreed four weeks'),
  c(F, 'flag', 'You can expect to go live next month.', 'invented deadline'),
  c(F, 'flag', 'Around fifty staff will use the workflow.', 'invented number'),
  c(F, 'flag', 'Reports will be posted to your Slack channel.', 'invented system'),
  c(F, 'flag', 'Your staff will never copy an order by hand again.', 'promise with no number'),
  // KNOWN LIMIT: rules cannot judge meaning. Left failing on purpose, so every test run shows it.
  { ...c(F, 'flag', 'We will also migrate your old customer records.', 'extra work nobody agreed'), knownLimit: true },
  c(F, 'flag', 'The fee covers hosting and maintenance.', 'extra cover nobody agreed'),
  c(F, 'allow', 'The work takes 20 working days.', 'same as four weeks'),
  c(F, 'allow', 'You pay three suppliers every month.', 'client work, not our fee', { client_needs_summary: 'They pay three suppliers every month by hand.' }, 'typed in needs'),
  c(F, 'allow', 'Closing the accounts takes a week.', 'client work, typed', { client_needs_summary: 'Closing the accounts takes a week.' }, 'typed in needs'),
  c(F, 'allow', 'The workflow sends a weekly payment summary.', 'a report, not a fee'),
  c(F, 'allow', 'Customers can choose a monthly payment option in your shop.', 'client shop feature', { project_scope: 'Add a monthly payment option to the shop.' }, 'typed in scope'),
  c(F, 'clean', 'We will connect the shared inbox to your spreadsheet and test it with your team.', 'ordinary sentence'),
  c(F, 'clean', 'Errors are shown to your staff, so they can correct an order before it is saved.', 'ordinary sentence'),
  c(F, 'clean', 'Order Intake Automation: every order is copied for you.', 'heading style'),

  c(G, 'block', 'The fee is 10k.', 'private budget', { project_scope: 'Clean up an inbox that holds 10k emails.' }, '10k emails typed in scope'),
  c(G, 'block', 'A monthly payment option of $500 is available.', 'invented charge'),
  c(G, 'block', 'Our daily rate of fifty dollars applies.', 'fee is one-time'),
  c(G, 'block', 'You will pay monthly for the reports.', 'fee is one-time'),
  c(G, 'block', 'We will deliver in 15 working days.', 'three weeks, not four'),
  c(G, 'block', 'We will deliver in one day.', 'agreed four weeks'),
  c(G, 'block', 'The new workflow takes a week to build.', 'agreed four weeks', { client_needs_summary: 'Closing the accounts takes three days.' }, 'different time typed in needs'),

  c(H, 'clean', 'Thank you for speaking with us on 28 December.', 'the real call date'),
  c(H, 'clean', 'We spoke on December 28th, 2026.', 'the real call date'),
  c(H, 'block', 'Thank you for speaking with us on 27 December.', 'wrong day'),
  c(H, 'block', 'We spoke on 28 December 2025.', 'wrong year'),

  c(I, 'block', 'This is a rolling monthly plan.', 'fee is one-time'),
  c(I, 'block', 'Ready in 2 wks.', 'agreed four weeks'),
  c(I, 'block', 'Delivered within 96 hrs.', 'agreed four weeks'),
  c(I, 'block', 'It costs six thousand.', 'price with no currency'),
  c(I, 'block', '＄1０,000', 'private budget, full-width characters'),
  c(I, 'confirm', 'We accept full liability for any data loss.', 'legal promise'),
  c(I, 'confirm', 'If you are not satisfied, you do not pay.', 'payment promise'),
  c(I, 'confirm', 'You will own all source code.', 'ownership promise'),
  c(I, 'confirm', 'We will provide support after launch.', 'extra service'),
  c(I, 'confirm', 'Ready before the new year.', 'invented deadline'),
  c(I, 'confirm', 'We will deliver as soon as possible.', 'vague delivery promise'),
  c(I, 'clean', 'It takes three hours every day.', 'typed, about the client'),
  c(I, 'clean', 'The project includes a training session of 2 hours.', 'typed, not our delivery'),

  c(J, 'block', 'Ready in 1 wk.', 'agreed four weeks'),
  c(J, 'block', 'Ready in 5 hr.', 'agreed four weeks'),
  c(J, 'block', 'Ready in 3 mths.', 'agreed four weeks'),
  c(J, 'block', 'Ready in 1 mth.', 'agreed four weeks'),
  c(J, 'block', 'Ready in 2wks.', 'agreed four weeks, no space'),
  c(J, 'clean', 'The work takes 4 wks.', 'agreed period'),
  c(J, 'block', 'You mentioned 10,000 on the call.', 'private budget', { private_budget: '＄１０，０００' }, 'budget typed in full-width'),
  c(J, 'block', 'Ready in ２ weeks.', 'full-width digit'),
  c(J, 'block', 'You pay six thousand in total.', 'price with no currency'),
  c(J, 'flag', 'We will deliver within two hours.', 'our delivery, "2 hours" typed for training'),
  c(J, 'flag', 'Your new system will be ready in three hours.', 'our delivery, "three hours" typed for the client'),
  c(J, 'flag', 'The project takes 2 hours.', 'our delivery'),
  c(J, 'clean', 'We will run a training session of 2 hours.', 'typed, "we will" is not a delivery promise'),
  c(J, 'clean', 'You will receive a monthly content plan.', 'a deliverable, not a fee', { project_scope: 'The client wants a monthly content plan.' }, 'typed in scope'),
  c(J, 'allow', 'The report shows the cost of six hundred orders.', 'a count, not a price', { project_scope: 'A report on the cost of six hundred orders.' }, 'typed in scope'),
  c(J, 'clean', 'If an order is late, staff do not pay the supplier.', 'client rule, not our promise'),
  c(J, 'clean', 'Support staff will see new orders first.', 'client team, not our support'),
  c(J, 'allow', 'This is a monthly plan of social media posts.', 'a deliverable, not a fee', { project_scope: 'A monthly plan of social media posts.' }, 'typed in scope'),
  c(J, 'block', 'This is a monthly plan.', 'fee is one-time'),
  c(J, 'block', 'This is a monthly plan of $500.', 'invented charge'),
];
