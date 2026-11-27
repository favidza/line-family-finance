-- ============================================================
-- LINE Family Finance — 0004 security
--
-- The Edge Functions use the service_role key through supabase-js
-- (PostgREST / Data API) and enforce authorization in code + RPC.
-- RLS here is defense-in-depth: no anon/authenticated access at all.
--
-- NOTE (Supabase change effective 2026-10-30):
-- New tables in the public schema no longer receive automatic
-- Data API grants. We therefore grant access explicitly to
-- service_role only. Future migrations that add tables, views,
-- sequences, or functions must repeat the grants below.
-- ============================================================

alter table public.families        enable row level security;
alter table public.members         enable row level security;
alter table public.categories      enable row level security;
alter table public.debts           enable row level security;
alter table public.debt_entries    enable row level security;
alter table public.debt_requests   enable row level security;
alter table public.transactions    enable row level security;
alter table public.rules           enable row level security;
alter table public.pending_actions enable row level security;
alter table public.notifications   enable row level security;
alter table public.webhook_events  enable row level security;
alter table public.audit_log       enable row level security;

-- No policies are created on purpose: only service_role (Edge Functions)
-- can read or write. The LIFF app never talks to PostgREST directly.
revoke all on table public.families        from anon, authenticated;
revoke all on table public.members         from anon, authenticated;
revoke all on table public.categories      from anon, authenticated;
revoke all on table public.debts           from anon, authenticated;
revoke all on table public.debt_entries    from anon, authenticated;
revoke all on table public.debt_requests   from anon, authenticated;
revoke all on table public.transactions    from anon, authenticated;
revoke all on table public.rules           from anon, authenticated;
revoke all on table public.pending_actions from anon, authenticated;
revoke all on table public.notifications   from anon, authenticated;
revoke all on table public.webhook_events  from anon, authenticated;
revoke all on table public.audit_log       from anon, authenticated;

revoke all on public.debt_balances from anon, authenticated;

-- ------------------------------------------------------------
-- Explicit Data API grants (service_role only)
-- ------------------------------------------------------------
-- The Edge Functions connect with the service_role key. They need
-- USAGE on the schema, table privileges, sequence privileges for
-- any future serial columns, and EXECUTE on the RPC functions.
grant usage on schema public to service_role;

grant select, insert, update, delete
  on all tables in schema public
  to service_role;

grant usage, select
  on all sequences in schema public
  to service_role;

-- RPC functions are SECURITY DEFINER. Without this revoke, PostgreSQL
-- grants EXECUTE to PUBLIC by default, which would expose the RPCs
-- through the Data API to anon/authenticated callers.
revoke execute on all functions in schema public from public;
revoke execute on all functions in schema public from anon, authenticated;
grant execute on all functions in schema public to service_role;
