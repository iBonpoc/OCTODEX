-- #4721 (#3371; spec 44 §8а «запись ❌»): an unpaid company's team changes like the rest of its data. Before: the tariff
-- guard on memberships checked only a new membership (joining); any other change of the team passed. Now an update or a
-- delete of a membership by a signed-in member is refused with PT402 hint 'tariff' while the plan is unpaid, except:
-- * deleting the account (public.delete_account, app.erase_account — already exempt) and handing the company over before it
--   (public.transfer_ownership — added: the last owner's way to delete the account, Apple 5.1.1(v); the director 19.12);
-- * what only takes access away: location sharing switched off (the person or the office, LEG-19) and a person switched
--   off (security-check Ж1: a tech who left must not keep reading the clients); switching back on waits.
-- The server (service_role, erase queue) and rows written by other triggers pass as before.

create or replace function app.tariff_exempt_functions()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'public.delete_account', 'app.erase_account', 'public.transfer_ownership',
    'public.refund_record', 'public.credit_note_refund',
    'public.revoke_estimate_link', 'public.revoke_change_order_link', 'public.revoke_invitation',
    'public.record_visit_payment'
  ]::text[];
$$;
revoke all on function app.tariff_exempt_functions() from public, anon, authenticated;

create or replace function app.tg_tariff_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role    text := coalesce(current_setting('role', true), 'none');
  v_company uuid;
  v_ctx     text;
begin
  -- a signature by the client's link — 1 day in an unpaid company, whoever opens the link (anon, or a person signed in to
  -- another company: the link runs without his account, T551); the server is not limited
  if v_role in ('anon', 'authenticated') and tg_op = 'INSERT'
     and tg_table_name in ('estimate_approvals', 'change_order_approvals')
     and not app.company_sign_open((to_jsonb(new) ->> 'company_id')::uuid) then
    raise exception 'the document is not available right now: the company plan is not paid'
      using errcode = 'PT402', hint = 'tariff';
  end if;
  -- the rest of the client's page (anon: the payment of an invoice already sent) passes the whole term
  if v_role = 'anon' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  -- only a signed-in person's own statement; the server and rows written by triggers pass
  if v_role <> 'authenticated' or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'companies' then
    if tg_op <> 'UPDATE' or new.closed_at is distinct from old.closed_at then
      return case when tg_op = 'DELETE' then old else new end; -- a new company; closing a company — always
    end if;
    v_company := new.id;
  elsif tg_table_name = 'memberships' then
    if tg_op = 'INSERT' then
      -- joining (an old invitation): the newcomer is no member yet, so the member check below would let it pass
      if app.company_write_state(new.company_id) <> 'ok' then
        raise exception 'the company plan is not paid: joining waits until it is'
          using errcode = 'PT402', hint = 'tariff';
      end if;
      return new;
    end if;
    -- #4721: the team is the company's data like any other (spec 44 §8а «запись ❌»): bringing a person back, his title,
    -- number, the right to sign, a colour — refused while the plan is unpaid (the check below). Allowed: deleting the
    -- account and handing the company over before it (app.tariff_exempt_functions); and what only takes access away —
    -- privacy and safety are never behind a payment: location sharing switched off (by the person or the office, LEG-19),
    -- a person switched off (a tech who left must not keep reading the clients; security-check of #4721 Ж1)
    if tg_op = 'UPDATE'
       and ((coalesce((to_jsonb(old) ->> 'share_location')::boolean, false)
             and not coalesce((to_jsonb(new) ->> 'share_location')::boolean, false)
             and (to_jsonb(new) - array['share_location', 'updated_at', 'updated_by', 'row_version'])
               = (to_jsonb(old) - array['share_location', 'updated_at', 'updated_by', 'row_version']))
         or (to_jsonb(old) ->> 'status' = 'active' and to_jsonb(new) ->> 'status' = 'disabled'
             and (to_jsonb(new) - array['status', 'suspended_at', 'share_location', 'updated_at', 'updated_by', 'row_version'])
               = (to_jsonb(old) - array['status', 'suspended_at', 'share_location', 'updated_at', 'updated_by', 'row_version']))) then
      return new;
    end if;
    v_company := (to_jsonb(case when tg_op = 'DELETE' then old else new end) ->> 'company_id')::uuid;
  elsif tg_op = 'DELETE' then
    v_company := (to_jsonb(old) ->> 'company_id')::uuid;
  else
    v_company := (to_jsonb(new) ->> 'company_id')::uuid;
    -- a payment on an existing invoice (a new invoice can not be made); an advance without one, an edit — refused
    -- (read through jsonb: plpgsql would resolve new.invoice_id on every table)
    if tg_table_name = 'payments' and tg_op = 'INSERT' and (to_jsonb(new) ->> 'invoice_id') is not null then
      return new;
    end if;
  end if;
  -- only a member learns the plan: an outsider gets RLS's own refusal, the same for a paid and an unpaid company
  if v_company is not null and app.is_member(v_company) and app.company_write_state(v_company) <> 'ok' then
    get diagnostics v_ctx = pg_context;
    -- a frame of the call stack, at the start of its line (not text inside a quoted SQL statement of the stack)
    if exists (select 1 from unnest(app.tariff_exempt_functions()) f(name)
                where v_ctx ~ ('(^|\n)PL/pgSQL function ' || replace(f.name, '.', '\.') || '\(')
                  and (f.name <> 'public.record_visit_payment'
                       or app.tariff_visit_assignee(tg_table_name, to_jsonb(case when tg_op = 'DELETE' then old else new end)))) then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
    raise exception 'the company plan is not paid: the change is kept until it is'
      using errcode = 'PT402', hint = 'tariff';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function app.tg_tariff_guard() from public, anon, authenticated;
