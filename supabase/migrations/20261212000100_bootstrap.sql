-- ============================================================
-- LINE Family Finance — bootstrap RPC (one round trip)
-- ============================================================

-- ------------------------------------------------------------
-- fn_bootstrap: the whole dashboard payload in a single call.
-- Keys: member, family, members, categories, summary, unread,
-- notifications (20), today, recent_transactions (5).
-- ------------------------------------------------------------
create or replace function public.fn_bootstrap(p_member uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member members;
begin
  select * into v_member from members where id = p_member and status = 'active';
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;

  return jsonb_build_object(
    'member', to_jsonb(v_member),
    -- invite_code is admin-only; non-admin callers get the key omitted
    'family', case when v_member.role = 'admin'
                   then (select jsonb_build_object('id', f.id, 'name', f.name, 'invite_code', f.invite_code)
                           from families f where f.id = v_member.family_id)
                   else (select jsonb_build_object('id', f.id, 'name', f.name)
                           from families f where f.id = v_member.family_id)
              end,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'display_name', m.display_name, 'picture_url', m.picture_url,
        'role', m.role, 'status', m.status) order by m.created_at)
      from members m
      where m.family_id = v_member.family_id
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.sort_order)
      from categories c
      where c.family_id = v_member.family_id
    ), '[]'::jsonb),
    'summary', public.fn_summary(p_member),
    'unread', (select count(*)
                 from notifications n
                where n.member_id = p_member and n.read_at is null),
    'notifications', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.created_at desc)
      from (select * from notifications
             where member_id = p_member
             order by created_at desc
             limit 20) n
    ), '[]'::jsonb),
    'today', to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
    'recent_transactions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'type', t.type, 'amount', t.amount, 'note', t.note,
        'tx_date', t.tx_date, 'category_name', c.name) order by t.created_at desc)
      from (select * from transactions
             where member_id = p_member and deleted_at is null
             order by created_at desc
             limit 5) t
      left join categories c on c.id = t.category_id
    ), '[]'::jsonb)
  );
end;
$$;

-- ------------------------------------------------------------
-- lock down function execution
-- ------------------------------------------------------------
revoke all on function public.fn_bootstrap(uuid) from public, anon, authenticated;
grant execute on function public.fn_bootstrap(uuid) to service_role;
