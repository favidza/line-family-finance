-- ============================================================
-- LINE Family Finance — 0002 views
-- Balance is ALWAYS derived from confirmed ledger entries.
-- ============================================================

create or replace view public.debt_balances as
select
  d.id,
  d.family_id,
  d.creditor_id,
  d.debtor_id,
  d.title,
  d.note,
  d.due_date,
  d.status,
  d.created_by,
  d.created_at,
  d.updated_at,
  d.last_reminded_on,
  coalesce(sum(e.amount) filter (where e.kind = 'charge' and e.status = 'confirmed'), 0)::numeric(12,2) as total_charges,
  coalesce(sum(e.amount) filter (where e.kind = 'settlement' and e.status = 'confirmed'), 0)::numeric(12,2) as total_paid,
  (
    coalesce(sum(e.amount) filter (where e.kind = 'charge' and e.status = 'confirmed'), 0)
    - coalesce(sum(e.amount) filter (where e.kind = 'settlement' and e.status = 'confirmed'), 0)
  )::numeric(12,2) as balance,
  coalesce(sum(e.amount) filter (where e.kind = 'settlement' and e.status = 'pending'), 0)::numeric(12,2) as pending_amount,
  count(e.id) filter (where e.kind = 'settlement' and e.status = 'pending') as pending_count,
  count(e.id) filter (where e.kind = 'charge') as entry_count
from public.debts d
left join public.debt_entries e on e.debt_id = d.id
group by d.id;

-- Views must respect the caller's RLS when queried with anon/authenticated.
alter view public.debt_balances set (security_invoker = true);
