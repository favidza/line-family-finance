-- ============================================================
-- LINE Family Finance — 0003 business logic (PL/pgSQL)
-- Every mutating RPC validates membership + state atomically.
-- ============================================================

-- ------------------------------------------------------------
-- setup: create family + default categories
-- ------------------------------------------------------------
create or replace function public.fn_create_family(p_name text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_family uuid;
begin
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'INVALID_FAMILY_NAME';
  end if;
  if p_code is null or length(trim(p_code)) < 6 then
    raise exception 'INVITE_CODE_TOO_SHORT';
  end if;

  insert into families (name, invite_code) values (trim(p_name), trim(p_code))
  returning id into v_family;

  insert into categories (family_id, name, type, icon, sort_order, is_default) values
    (v_family, 'อาหาร',        'expense', '🍚', 10, true),
    (v_family, 'เดินทาง',      'expense', '🚗', 20, true),
    (v_family, 'ของใช้',       'expense', '🧻', 30, true),
    (v_family, 'ค่าน้ำค่าไฟ',  'expense', '💡', 40, true),
    (v_family, 'สุขภาพ',       'expense', '💊', 50, true),
    (v_family, 'บันเทิง',      'expense', '🎬', 60, true),
    (v_family, 'การศึกษา',     'expense', '📚', 70, true),
    (v_family, 'อื่นๆ',        'expense', '📦', 80, true),
    (v_family, 'เงินเดือน',    'income',  '💼', 10, true),
    (v_family, 'ขายของ',       'income',  '🛒', 20, true),
    (v_family, 'รับคืน',       'income',  '↩️', 30, true),
    (v_family, 'รายรับอื่นๆ',  'income',  '💰', 40, true);

  return jsonb_build_object('family_id', v_family, 'name', p_name, 'invite_code', p_code);
exception
  when unique_violation then
    raise exception 'INVITE_CODE_TAKEN';
end;
$$;

-- ------------------------------------------------------------
-- register / lookup member
-- ------------------------------------------------------------
create or replace function public.fn_register(
  p_line_user text,
  p_name text,
  p_picture text,
  p_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_family families;
  v_member members;
  v_count int;
  v_role text;
begin
  select * into v_member from members where line_user_id = p_line_user;
  if found then
    update members set last_seen_at = now(), picture_url = coalesce(p_picture, picture_url)
      where id = v_member.id;
    return jsonb_build_object(
      'existing', true,
      'member', (select to_jsonb(m) from members m where m.id = v_member.id),
      'family', (select jsonb_build_object('id', f.id, 'name', f.name) from families f where f.id = v_member.family_id)
    );
  end if;

  if p_code is null or length(trim(p_code)) = 0 then
    raise exception 'INVITE_CODE_REQUIRED';
  end if;

  select * into v_family from families where upper(invite_code) = upper(trim(p_code));
  if not found then
    raise exception 'INVALID_INVITE_CODE';
  end if;

  select count(*) into v_count from members where family_id = v_family.id and status = 'active';
  if v_count >= 12 then
    raise exception 'FAMILY_FULL';
  end if;

  v_role := case when v_count = 0 then 'admin' else 'member' end;

  begin
    insert into members (family_id, line_user_id, display_name, picture_url, role, last_seen_at)
    values (
      v_family.id,
      p_line_user,
      coalesce(nullif(trim(p_name), ''), 'สมาชิก'),
      p_picture,
      v_role,
      now()
    )
    returning * into v_member;
  exception
    when unique_violation then
      raise exception 'NAME_TAKEN';
  end;

  return jsonb_build_object(
    'existing', false,
    'member', to_jsonb(v_member),
    'family', jsonb_build_object('id', v_family.id, 'name', v_family.name)
  );
end;
$$;

create or replace function public.fn_get_member(p_line_user text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'member', to_jsonb(m),
    'family', jsonb_build_object(
      'id', f.id,
      'name', f.name,
      'invite_code', case when m.role = 'admin' then f.invite_code else null end
    )
  )
  into v_result
  from members m
  join families f on f.id = m.family_id
  where m.line_user_id = p_line_user and m.status = 'active';

  if v_result is not null then
    update members set last_seen_at = now() where line_user_id = p_line_user;
  end if;

  return v_result;
end;
$$;

-- ------------------------------------------------------------
-- debts
-- ------------------------------------------------------------
create or replace function public.fn_create_debt(
  p_actor uuid,
  p_other uuid,
  p_direction text,
  p_amount numeric,
  p_title text,
  p_note text,
  p_due date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor members;
  v_other members;
  v_debt uuid;
  v_creditor uuid;
  v_debtor uuid;
begin
  select * into v_actor from members where id = p_actor and status = 'active';
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;

  select * into v_other
    from members
   where id = p_other and status = 'active' and family_id = v_actor.family_id;
  if not found then raise exception 'OTHER_NOT_FOUND'; end if;

  if p_actor = p_other then raise exception 'SAME_MEMBER'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if p_amount > 1000000 then raise exception 'AMOUNT_TOO_LARGE'; end if;

  if p_direction = 'owed_to_me' then
    v_creditor := p_actor;
    v_debtor := p_other;
  elsif p_direction = 'i_owe' then
    v_creditor := p_other;
    v_debtor := p_actor;
  else
    raise exception 'INVALID_DIRECTION';
  end if;

  insert into debts (family_id, creditor_id, debtor_id, title, note, due_date, status, created_by)
  values (v_actor.family_id, v_creditor, v_debtor, p_title, p_note, p_due, 'active', p_actor)
  returning id into v_debt;

  insert into debt_entries (debt_id, kind, amount, status, requested_by, note)
  values (v_debt, 'charge', p_amount, 'confirmed', p_actor, p_note);

  return jsonb_build_object(
    'debt_id', v_debt,
    'balance', p_amount,
    'creditor_id', v_creditor,
    'debtor_id', v_debtor,
    'direction_for_actor', p_direction
  );
end;
$$;

create or replace function public.fn_add_charge(
  p_actor uuid,
  p_debt uuid,
  p_amount numeric,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt debts;
  v_balance numeric;
  v_entry uuid;
begin
  select * into v_debt from debts where id = p_debt for update;
  if not found then raise exception 'DEBT_NOT_FOUND'; end if;
  if p_actor not in (v_debt.creditor_id, v_debt.debtor_id) then raise exception 'FORBIDDEN'; end if;
  if v_debt.status <> 'active' then raise exception 'DEBT_LOCKED'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'INVALID_AMOUNT'; end if;

  insert into debt_entries (debt_id, kind, amount, status, requested_by, note)
  values (p_debt, 'charge', p_amount, 'confirmed', p_actor, p_note)
  returning id into v_entry;

  select balance into v_balance from debt_balances where id = p_debt;
  return jsonb_build_object('entry_id', v_entry, 'balance', v_balance);
end;
$$;

-- ------------------------------------------------------------
-- settlements
-- ------------------------------------------------------------
create or replace function public.fn_request_settlement(
  p_actor uuid,
  p_debt uuid,
  p_amount numeric,
  p_note text,
  p_slip text,
  p_client text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt debts;
  v_balance numeric;
  v_entry uuid;
  v_existing uuid;
begin
  if p_client is not null then
    select id into v_existing from debt_entries
     where client_request_id = p_client and kind = 'settlement'
       and debt_id = p_debt and requested_by = p_actor;
    if found then
      select balance into v_balance from debt_balances where id = p_debt;
      return jsonb_build_object('entry_id', v_existing, 'balance', v_balance, 'duplicate', true);
    end if;
  end if;

  select * into v_debt from debts where id = p_debt for update;
  if not found then raise exception 'DEBT_NOT_FOUND'; end if;
  if p_actor not in (v_debt.creditor_id, v_debt.debtor_id) then raise exception 'FORBIDDEN'; end if;
  if v_debt.status <> 'active' then raise exception 'DEBT_LOCKED'; end if;

  select balance into v_balance from debt_balances where id = p_debt;
  if v_balance <= 0.005 then raise exception 'DEBT_SETTLED'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if p_amount > v_balance + 0.005 then raise exception 'AMOUNT_EXCEEDS_BALANCE'; end if;

  if exists (
    select 1 from debt_entries
     where debt_id = p_debt and kind = 'settlement' and status = 'pending'
  ) then
    raise exception 'PENDING_EXISTS';
  end if;

  insert into debt_entries (debt_id, kind, amount, status, requested_by, note, slip_path, client_request_id)
  values (p_debt, 'settlement', p_amount, 'pending', p_actor, p_note, p_slip, p_client)
  returning id into v_entry;

  return jsonb_build_object(
    'entry_id', v_entry,
    'balance', v_balance,
    'balance_after', greatest(v_balance - p_amount, 0),
    'debt_id', p_debt
  );
end;
$$;

create or replace function public.fn_respond_settlement(
  p_actor uuid,
  p_entry uuid,
  p_approve boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry debt_entries;
  v_debt debts;
  v_balance numeric;
  v_status text;
begin
  select * into v_entry from debt_entries where id = p_entry for update;
  if not found then raise exception 'ENTRY_NOT_FOUND'; end if;
  if v_entry.kind <> 'settlement' or v_entry.status <> 'pending' then
    raise exception 'ALREADY_HANDLED';
  end if;

  select * into v_debt from debts where id = v_entry.debt_id for update;
  if not found then raise exception 'DEBT_NOT_FOUND'; end if;
  if p_actor not in (v_debt.creditor_id, v_debt.debtor_id) then raise exception 'FORBIDDEN'; end if;
  if p_actor = v_entry.requested_by then raise exception 'SELF_CONFIRM'; end if;
  if v_debt.status not in ('active') then raise exception 'DEBT_LOCKED'; end if;

  if p_approve then
    update debt_entries
       set status = 'confirmed', responded_by = p_actor, responded_at = now()
     where id = p_entry;

    select balance into v_balance from debt_balances where id = v_entry.debt_id;
    if v_balance <= 0.005 then
      update debts set status = 'settled' where id = v_entry.debt_id;
      v_status := 'settled';
      v_balance := 0;
    else
      v_status := 'active';
    end if;
  else
    update debt_entries
       set status = 'rejected', responded_by = p_actor, responded_at = now(),
           reject_reason = coalesce(p_reason, 'ไม่ได้รับเงิน')
     where id = p_entry;
    v_status := v_debt.status;
    select balance into v_balance from debt_balances where id = v_entry.debt_id;
  end if;

  return jsonb_build_object(
    'entry_id', p_entry,
    'debt_id', v_entry.debt_id,
    'approved', p_approve,
    'amount', v_entry.amount,
    'requested_by', v_entry.requested_by,
    'balance', v_balance,
    'debt_status', v_status
  );
end;
$$;

create or replace function public.fn_cancel_settlement(
  p_actor uuid,
  p_entry uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry debt_entries;
begin
  select * into v_entry from debt_entries where id = p_entry for update;
  if not found then raise exception 'ENTRY_NOT_FOUND'; end if;
  if v_entry.kind <> 'settlement' or v_entry.status <> 'pending' then
    raise exception 'ALREADY_HANDLED';
  end if;
  if v_entry.requested_by <> p_actor then raise exception 'FORBIDDEN'; end if;

  update debt_entries set status = 'cancelled', responded_by = p_actor, responded_at = now()
   where id = p_entry;

  return jsonb_build_object('entry_id', p_entry, 'debt_id', v_entry.debt_id, 'cancelled', true);
end;
$$;

-- ------------------------------------------------------------
-- delete / dispute
-- ------------------------------------------------------------
create or replace function public.fn_request_delete(
  p_actor uuid,
  p_debt uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt debts;
  v_req uuid;
begin
  select * into v_debt from debts where id = p_debt for update;
  if not found then raise exception 'DEBT_NOT_FOUND'; end if;
  if p_actor not in (v_debt.creditor_id, v_debt.debtor_id) then raise exception 'FORBIDDEN'; end if;
  if exists (
    select 1 from debt_requests where debt_id = p_debt and kind = 'delete' and status = 'pending'
  ) then
    raise exception 'ALREADY_REQUESTED';
  end if;
  if v_debt.status not in ('active','settled') then raise exception 'DEBT_LOCKED'; end if;
  if exists (
    select 1 from debt_entries where debt_id = p_debt and kind = 'settlement' and status = 'pending'
  ) then
    raise exception 'PENDING_SETTLEMENT';
  end if;

  -- 5 minute grace: creator can remove instantly
  if v_debt.created_by = p_actor and (now() - v_debt.created_at) <= interval '5 minutes' then
    update debts set status = 'cancelled' where id = p_debt;
    insert into audit_log (family_id, actor_id, action, target_type, target_id)
    values (v_debt.family_id, p_actor, 'debt.cancel_instant', 'debt', p_debt);
    return jsonb_build_object('instant', true, 'debt_id', p_debt);
  end if;

  insert into debt_requests (debt_id, kind, requested_by, reason, prev_status)
  values (p_debt, 'delete', p_actor, p_reason, v_debt.status)
  returning id into v_req;

  update debts set status = 'pending_delete' where id = p_debt;

  return jsonb_build_object('instant', false, 'request_id', v_req, 'debt_id', p_debt);
end;
$$;

create or replace function public.fn_respond_delete(
  p_actor uuid,
  p_request uuid,
  p_approve boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req debt_requests;
  v_debt debts;
  v_actor members;
begin
  select * into v_req from debt_requests where id = p_request for update;
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  if v_req.kind <> 'delete' or v_req.status <> 'pending' then raise exception 'ALREADY_HANDLED'; end if;

  select * into v_debt from debts where id = v_req.debt_id for update;
  if not found then raise exception 'DEBT_NOT_FOUND'; end if;

  select * into v_actor from members where id = p_actor and status = 'active';
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;
  if p_actor not in (v_debt.creditor_id, v_debt.debtor_id) then raise exception 'FORBIDDEN'; end if;
  if p_actor = v_req.requested_by then raise exception 'SELF_RESPONSE'; end if;

  if p_approve then
    update debts set status = 'cancelled' where id = v_req.debt_id;
    update debt_requests set status = 'approved', responded_by = p_actor, responded_at = now(), response_note = p_reason
     where id = p_request;
  else
    update debts set status = coalesce(v_req.prev_status, 'active') where id = v_req.debt_id;
    update debt_requests set status = 'rejected', responded_by = p_actor, responded_at = now(), response_note = p_reason
     where id = p_request;
  end if;

  return jsonb_build_object(
    'request_id', p_request,
    'debt_id', v_req.debt_id,
    'approved', p_approve,
    'debt_status', case when p_approve then 'cancelled' else coalesce(v_req.prev_status, 'active') end
  );
end;
$$;

create or replace function public.fn_dispute_debt(
  p_actor uuid,
  p_debt uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debt debts;
  v_req uuid;
begin
  select * into v_debt from debts where id = p_debt for update;
  if not found then raise exception 'DEBT_NOT_FOUND'; end if;
  if p_actor not in (v_debt.creditor_id, v_debt.debtor_id) then raise exception 'FORBIDDEN'; end if;
  if v_debt.status <> 'active' then raise exception 'DEBT_LOCKED'; end if;

  -- freeze any pending settlement
  update debt_entries set status = 'cancelled', responded_at = now()
   where debt_id = p_debt and kind = 'settlement' and status = 'pending';

  begin
    insert into debt_requests (debt_id, kind, requested_by, reason)
    values (p_debt, 'dispute', p_actor, p_reason)
    returning id into v_req;
  exception
    when unique_violation then
      raise exception 'ALREADY_DISPUTED';
  end;

  update debts set status = 'disputed' where id = p_debt;

  return jsonb_build_object('request_id', v_req, 'debt_id', p_debt);
end;
$$;

create or replace function public.fn_resolve_dispute(
  p_actor uuid,
  p_request uuid,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req debt_requests;
  v_debt debts;
  v_actor members;
begin
  select * into v_actor from members where id = p_actor and status = 'active';
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;
  if v_actor.role <> 'admin' then raise exception 'FORBIDDEN'; end if;

  select * into v_req from debt_requests where id = p_request for update;
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  if v_req.kind <> 'dispute' or v_req.status <> 'pending' then raise exception 'ALREADY_HANDLED'; end if;

  select * into v_debt from debts where id = v_req.debt_id for update;
  if not found then raise exception 'DEBT_NOT_FOUND'; end if;
  if v_debt.family_id <> v_actor.family_id then raise exception 'FORBIDDEN'; end if;

  if p_decision = 'cancel' then
    update debts set status = 'cancelled' where id = v_req.debt_id;
  else
    update debts set status = 'active' where id = v_req.debt_id;
  end if;

  update debt_requests set status = 'approved', responded_by = p_actor, responded_at = now(),
    response_note = case when p_decision = 'cancel' then 'ยกเลิกรายการ' else 'คงรายการไว้' end
   where id = p_request;

  return jsonb_build_object(
    'request_id', p_request,
    'debt_id', v_req.debt_id,
    'decision', p_decision,
    'debt_status', case when p_decision = 'cancel' then 'cancelled' else 'active' end
  );
end;
$$;

-- ------------------------------------------------------------
-- detail + summary
-- ------------------------------------------------------------
create or replace function public.fn_debt_detail(p_member uuid, p_debt uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member members;
  v_debt debts;
begin
  select * into v_member from members where id = p_member and status = 'active';
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;

  select * into v_debt from debts where id = p_debt and family_id = v_member.family_id;
  if not found then raise exception 'DEBT_NOT_FOUND'; end if;

  -- คู่กรณีเท่านั้น หรือ admin ที่ต้องตรวจข้อโต้แย้ง
  if p_member not in (v_debt.creditor_id, v_debt.debtor_id) and v_member.role <> 'admin' then
    raise exception 'FORBIDDEN';
  end if;

  return jsonb_build_object(
    'debt', (select to_jsonb(b) from debt_balances b where b.id = p_debt),
    'creditor', (select jsonb_build_object('id', id, 'name', display_name, 'picture_url', picture_url)
                 from members where id = v_debt.creditor_id),
    'debtor', (select jsonb_build_object('id', id, 'name', display_name, 'picture_url', picture_url)
               from members where id = v_debt.debtor_id),
    'entries', coalesce((
      select jsonb_agg(x) from (
        select e.*, m.display_name as requested_by_name, r.display_name as responded_by_name
          from debt_entries e
          left join members m on m.id = e.requested_by
          left join members r on r.id = e.responded_by
         where e.debt_id = p_debt
         order by e.created_at desc
      ) x
    ), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(y) from (
        select q.*, m.display_name as requested_by_name, r.display_name as responded_by_name
          from debt_requests q
          left join members m on m.id = q.requested_by
          left join members r on r.id = q.responded_by
         where q.debt_id = p_debt
         order by q.created_at desc
      ) y
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.fn_summary(p_member uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member members;
  v_month_start date;
  v_prev_start date;
  v_receivable numeric;
  v_payable numeric;
  v_income numeric;
  v_expense numeric;
  v_prev_income numeric;
  v_prev_expense numeric;
begin
  select * into v_member from members where id = p_member and status = 'active';
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;

  v_month_start := date_trunc('month', (now() at time zone 'Asia/Bangkok'))::date;
  v_prev_start  := (v_month_start - interval '1 month')::date;

  select coalesce(sum(balance), 0) into v_receivable
    from debt_balances
   where creditor_id = p_member
     and status in ('active','disputed','pending_delete')
     and balance > 0;

  select coalesce(sum(balance), 0) into v_payable
    from debt_balances
   where debtor_id = p_member
     and status in ('active','disputed','pending_delete')
     and balance > 0;

  select
    coalesce(sum(amount) filter (where type = 'income'), 0),
    coalesce(sum(amount) filter (where type = 'expense'), 0)
  into v_income, v_expense
  from transactions
  where member_id = p_member and deleted_at is null
    and tx_date >= v_month_start
    and tx_date < (v_month_start + interval '1 month')::date;

  select
    coalesce(sum(amount) filter (where type = 'income'), 0),
    coalesce(sum(amount) filter (where type = 'expense'), 0)
  into v_prev_income, v_prev_expense
  from transactions
  where member_id = p_member and deleted_at is null
    and tx_date >= v_prev_start
    and tx_date < v_month_start;

  return jsonb_build_object(
    'member_id', p_member,
    'receivable', v_receivable,
    'payable', v_payable,
    'net', v_receivable - v_payable,
    'month', jsonb_build_object(
      'start', v_month_start,
      'income', v_income,
      'expense', v_expense,
      'balance', v_income - v_expense
    ),
    'prev_month', jsonb_build_object(
      'start', v_prev_start,
      'income', v_prev_income,
      'expense', v_prev_expense,
      'balance', v_prev_income - v_prev_expense
    ),
    'top_debtors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'debt_id', b.id,
        'name', m.display_name,
        'amount', b.balance,
        'due_date', b.due_date
      ) order by b.balance desc)
      from debt_balances b
      join members m on m.id = b.debtor_id
      where b.creditor_id = p_member
        and b.status in ('active','disputed','pending_delete')
        and b.balance > 0
      limit 5
    ), '[]'::jsonb),
    'top_creditors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'debt_id', b.id,
        'name', m.display_name,
        'amount', b.balance,
        'due_date', b.due_date
      ) order by b.balance desc)
      from debt_balances b
      join members m on m.id = b.creditor_id
      where b.debtor_id = p_member
        and b.status in ('active','disputed','pending_delete')
        and b.balance > 0
      limit 5
    ), '[]'::jsonb),
    'expense_by_category', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'amount', amount) order by amount desc)
      from (
        select coalesce(c.name, 'ไม่ระบุ') as name, sum(t.amount) as amount
          from transactions t
          left join categories c on c.id = t.category_id
         where t.member_id = p_member and t.deleted_at is null and t.type = 'expense'
           and t.tx_date >= v_month_start
           and t.tx_date < (v_month_start + interval '1 month')::date
         group by 1
         order by 2 desc
         limit 8
      ) q
    ), '[]'::jsonb),
    'monthly', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', to_char(d, 'YYYY-MM'),
        'income', coalesce((
          select sum(t.amount) from transactions t
           where t.member_id = p_member and t.deleted_at is null and t.type = 'income'
             and t.tx_date >= d::date and t.tx_date < (d + interval '1 month')::date
        ), 0),
        'expense', coalesce((
          select sum(t.amount) from transactions t
           where t.member_id = p_member and t.deleted_at is null and t.type = 'expense'
             and t.tx_date >= d::date and t.tx_date < (d + interval '1 month')::date
        ), 0)
      ) order by d)
      from generate_series((v_month_start - interval '5 months')::date, v_month_start, interval '1 month') d
    ), '[]'::jsonb),
    'pending_confirmations', (
      select count(*) from debt_entries e
      join debts d on d.id = e.debt_id
      where e.kind = 'settlement' and e.status = 'pending'
        and e.requested_by <> p_member
        and p_member in (d.creditor_id, d.debtor_id)
    ),
    'open_debts', (
      select count(*) from debt_balances b
      where p_member in (b.creditor_id, b.debtor_id)
        and b.status in ('active','disputed','pending_delete')
        and b.balance > 0
    )
  );
end;
$$;

-- ------------------------------------------------------------
-- lock down function execution
-- ------------------------------------------------------------
revoke all on function public.fn_create_family(text, text) from public;
revoke all on function public.fn_register(text, text, text, text) from public;
revoke all on function public.fn_get_member(text) from public;
revoke all on function public.fn_create_debt(uuid, uuid, text, numeric, text, text, date) from public;
revoke all on function public.fn_add_charge(uuid, uuid, numeric, text) from public;
revoke all on function public.fn_request_settlement(uuid, uuid, numeric, text, text, text) from public;
revoke all on function public.fn_respond_settlement(uuid, uuid, boolean, text) from public;
revoke all on function public.fn_cancel_settlement(uuid, uuid) from public;
revoke all on function public.fn_request_delete(uuid, uuid, text) from public;
revoke all on function public.fn_respond_delete(uuid, uuid, boolean, text) from public;
revoke all on function public.fn_dispute_debt(uuid, uuid, text) from public;
revoke all on function public.fn_resolve_dispute(uuid, uuid, text) from public;
revoke all on function public.fn_debt_detail(uuid, uuid) from public;
revoke all on function public.fn_summary(uuid) from public;

grant execute on function public.fn_create_family(text, text) to service_role;
grant execute on function public.fn_register(text, text, text, text) to service_role;
grant execute on function public.fn_get_member(text) to service_role;
grant execute on function public.fn_create_debt(uuid, uuid, text, numeric, text, text, date) to service_role;
grant execute on function public.fn_add_charge(uuid, uuid, numeric, text) to service_role;
grant execute on function public.fn_request_settlement(uuid, uuid, numeric, text, text, text) to service_role;
grant execute on function public.fn_respond_settlement(uuid, uuid, boolean, text) to service_role;
grant execute on function public.fn_cancel_settlement(uuid, uuid) to service_role;
grant execute on function public.fn_request_delete(uuid, uuid, text) to service_role;
grant execute on function public.fn_respond_delete(uuid, uuid, boolean, text) to service_role;
grant execute on function public.fn_dispute_debt(uuid, uuid, text) to service_role;
grant execute on function public.fn_resolve_dispute(uuid, uuid, text) to service_role;
grant execute on function public.fn_debt_detail(uuid, uuid) to service_role;
grant execute on function public.fn_summary(uuid) to service_role;
