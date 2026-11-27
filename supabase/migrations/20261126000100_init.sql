-- ============================================================
-- LINE Family Finance — 0001 schema
-- Source of truth: Postgres (Supabase)
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- families
-- ------------------------------------------------------------
create table if not exists public.families (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  invite_code  text not null unique,
  created_at   timestamptz not null default now()
);

-- ------------------------------------------------------------
-- members (1 LINE user = 1 member)
-- ------------------------------------------------------------
create table if not exists public.members (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families(id) on delete cascade,
  line_user_id  text not null unique,
  display_name  text not null,
  picture_url   text,
  role          text not null default 'member' check (role in ('admin','member')),
  status        text not null default 'active' check (status in ('active','suspended')),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz,
  constraint members_name_unique unique (family_id, display_name)
);

create index if not exists members_family_idx on public.members(family_id);

-- ------------------------------------------------------------
-- categories (shared inside a family)
-- ------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  name        text not null,
  type        text not null check (type in ('income','expense','both')),
  icon        text,
  sort_order  int not null default 0,
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  constraint categories_name_unique unique (family_id, name)
);

create index if not exists categories_family_idx on public.categories(family_id, type, sort_order);

-- ------------------------------------------------------------
-- debts  (1 row = 1 debt, seen from 2 sides)
-- creditor = the person who should receive money
-- debtor   = the person who owes money
-- ------------------------------------------------------------
create table if not exists public.debts (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  creditor_id  uuid not null references public.members(id),
  debtor_id    uuid not null references public.members(id),
  title        text,
  note         text,
  due_date     date,
  status       text not null default 'active'
               check (status in ('active','disputed','pending_delete','settled','cancelled')),
  created_by   uuid not null references public.members(id),
  last_reminded_on date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint debts_distinct_parties check (creditor_id <> debtor_id)
);

create index if not exists debts_family_status_idx on public.debts(family_id, status);
create index if not exists debts_creditor_idx on public.debts(creditor_id, status);
create index if not exists debts_debtor_idx on public.debts(debtor_id, status);
create index if not exists debts_due_idx on public.debts(due_date) where status = 'active';

-- ------------------------------------------------------------
-- debt_entries (immutable ledger of charges / settlements)
-- ------------------------------------------------------------
create table if not exists public.debt_entries (
  id                uuid primary key default gen_random_uuid(),
  debt_id           uuid not null references public.debts(id) on delete cascade,
  kind              text not null check (kind in ('charge','settlement')),
  amount            numeric(12,2) not null check (amount > 0),
  status            text not null default 'confirmed'
                    check (status in ('pending','confirmed','rejected','cancelled','expired')),
  requested_by      uuid not null references public.members(id),
  responded_by      uuid references public.members(id),
  responded_at      timestamptz,
  reject_reason     text,
  slip_path         text,
  note              text,
  client_request_id text,
  created_at        timestamptz not null default now()
);

create index if not exists debt_entries_debt_idx on public.debt_entries(debt_id, created_at desc);
create unique index if not exists one_pending_settlement
  on public.debt_entries(debt_id)
  where kind = 'settlement' and status = 'pending';
create unique index if not exists debt_entries_client_req
  on public.debt_entries(debt_id, requested_by, client_request_id)
  where client_request_id is not null;

-- ------------------------------------------------------------
-- debt_requests (dispute / delete requests)
-- ------------------------------------------------------------
create table if not exists public.debt_requests (
  id            uuid primary key default gen_random_uuid(),
  debt_id       uuid not null references public.debts(id) on delete cascade,
  kind          text not null check (kind in ('dispute','delete')),
  requested_by  uuid not null references public.members(id),
  reason        text,
  status        text not null default 'pending'
                check (status in ('pending','approved','rejected','expired')),
  prev_status   text,
  responded_by  uuid references public.members(id),
  responded_at  timestamptz,
  response_note text,
  created_at    timestamptz not null default now()
);

create index if not exists debt_requests_debt_idx on public.debt_requests(debt_id, created_at desc);
create unique index if not exists one_pending_request
  on public.debt_requests(debt_id, kind)
  where status = 'pending';

-- ------------------------------------------------------------
-- transactions (private to each member)
-- ------------------------------------------------------------
create table if not exists public.transactions (
  id                uuid primary key default gen_random_uuid(),
  family_id         uuid not null references public.families(id) on delete cascade,
  member_id         uuid not null references public.members(id) on delete cascade,
  type              text not null check (type in ('income','expense')),
  amount            numeric(12,2) not null check (amount > 0),
  category_id       uuid references public.categories(id),
  account           text,
  note              text,
  tx_date           date not null default ((now() at time zone 'Asia/Bangkok')::date),
  source            text not null default 'liff' check (source in ('liff','chat')),
  client_request_id text,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists transactions_member_date_idx
  on public.transactions(member_id, tx_date desc) where deleted_at is null;
create unique index if not exists transactions_client_req
  on public.transactions(member_id, client_request_id)
  where client_request_id is not null;

-- ------------------------------------------------------------
-- rules (chat shortcuts, e.g. "กาแฟ" -> อาหาร / 50)
-- ------------------------------------------------------------
create table if not exists public.rules (
  id             uuid primary key default gen_random_uuid(),
  member_id      uuid not null references public.members(id) on delete cascade,
  keyword        text not null,
  intent         text not null default 'tx' check (intent in ('tx')),
  tx_type        text check (tx_type in ('income','expense')),
  category_id    uuid references public.categories(id),
  account        text,
  person_id      uuid references public.members(id),
  default_amount numeric(12,2),
  created_at     timestamptz not null default now(),
  unique (member_id, keyword)
);

-- ------------------------------------------------------------
-- pending_actions (chat confirm flow, 10 min TTL)
-- ------------------------------------------------------------
create table if not exists public.pending_actions (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members(id) on delete cascade,
  kind        text not null,
  payload     jsonb not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '10 minutes')
);

create index if not exists pending_actions_member_idx on public.pending_actions(member_id, expires_at);

-- ------------------------------------------------------------
-- notifications (in-app inbox + push log)
-- ------------------------------------------------------------
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members(id) on delete cascade,
  kind        text not null,
  payload     jsonb not null default '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists notifications_member_idx on public.notifications(member_id, created_at desc);

-- ------------------------------------------------------------
-- webhook_events (idempotency for LINE retries)
-- ------------------------------------------------------------
create table if not exists public.webhook_events (
  event_id     text primary key,
  received_at  timestamptz not null default now()
);

-- ------------------------------------------------------------
-- audit_log
-- ------------------------------------------------------------
create table if not exists public.audit_log (
  id           bigserial primary key,
  family_id    uuid,
  actor_id     uuid,
  action       text not null,
  target_type  text,
  target_id    uuid,
  before       jsonb,
  after        jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists audit_log_family_idx on public.audit_log(family_id, created_at desc);

-- ------------------------------------------------------------
-- updated_at trigger
-- ------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists debts_set_updated_at on public.debts;
create trigger debts_set_updated_at
  before update on public.debts
  for each row execute function public.tg_set_updated_at();

drop trigger if exists transactions_set_updated_at on public.transactions;
create trigger transactions_set_updated_at
  before update on public.transactions
  for each row execute function public.tg_set_updated_at();
