-- Koya Talent proposal app. Run once in the Supabase SQL editor.
-- Row level security is on with no policies, so the public Supabase keys can read nothing.
-- Only the app server connects, with the database connection string.

create sequence if not exists proposal_ref_seq;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  role text not null check (role in ('salesperson','approver')),
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists login_failures (
  key text not null,
  at timestamptz not null default now()
);

create table if not exists proposals (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default ('KT-' || to_char(nextval('proposal_ref_seq'), 'FM999999990000')),
  created_by uuid not null references users(id),
  status text not null default 'draft' check (status in ('draft','submitted','changes_requested','approved')),
  current_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Versions are only ever added, never changed. Intake (recipient, fee, timeline) is part of the version.
create table if not exists versions (
  proposal_id uuid not null references proposals(id) on delete cascade,
  version int not null,
  intake jsonb not null,
  sections jsonb not null,
  ai jsonb not null default '{}',
  content_hash text not null,
  change text not null,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now(),
  primary key (proposal_id, version)
);

-- A person confirmed one specific warning, for one specific sentence.
create table if not exists confirmations (
  proposal_id uuid not null references proposals(id) on delete cascade,
  flag_id text not null,
  confirmed_by uuid not null references users(id),
  confirmed_at timestamptz not null default now(),
  primary key (proposal_id, flag_id)
);

create table if not exists approvals (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references proposals(id) on delete cascade,
  version int not null,
  content_hash text not null,
  approver_id uuid not null references users(id),
  decision text not null check (decision in ('approved','changes_requested')),
  note text not null default '',
  created_at timestamptz not null default now()
);

-- One durable delivery for each approved version. Never deleted, never duplicated.
create table if not exists deliveries (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references proposals(id) on delete cascade,
  version int not null,
  approval_id uuid not null references approvals(id),
  recipient text not null,
  reference text not null unique,
  public_token text not null unique,
  link_active boolean not null default false,
  status text not null check (status in ('sending','sent','failed','uncertain')),
  detail text not null default '',
  provider_id text,
  pdf bytea,
  pdf_sha256 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (proposal_id, version)
);

create table if not exists delivery_attempts (
  id bigint generated always as identity primary key,
  delivery_id uuid not null references deliveries(id) on delete cascade,
  attempt int not null,
  outcome text not null default 'started',
  detail text not null default '',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (delivery_id, attempt)
);

-- New text that arrived after someone else had already edited the proposal.
create table if not exists suggestions (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references proposals(id) on delete cascade,
  base_version int not null,
  section text not null,
  body text not null,
  ai jsonb not null default '{}',
  status text not null default 'open' check (status in ('open','used','dismissed')),
  created_by uuid not null references users(id),
  created_at timestamptz not null default now()
);

create table if not exists events (
  id bigint generated always as identity primary key,
  proposal_id uuid references proposals(id) on delete cascade,
  version int,
  actor text not null default 'system',
  type text not null,
  ok boolean not null default true,
  message text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists events_proposal on events (proposal_id, id desc);
create index if not exists events_type_day on events (type, created_at);

-- Emails "sent" while the app runs in simulated email mode. Always empty in real use.
create table if not exists simulated_outbox (
  id bigint generated always as identity primary key,
  reference text not null,
  recipient text not null,
  subject text not null,
  body text not null,
  pdf_sha256 text not null,
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['users','sessions','login_failures','proposals','versions','confirmations','approvals','deliveries','delivery_attempts','suggestions','events','simulated_outbox'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
