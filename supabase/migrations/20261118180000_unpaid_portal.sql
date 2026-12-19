-- #3371 PR-C (spec 44 §7.1, §7.2, §8а ред. 6; the founder 18.12: #4643 (в), #4644; the director 19.12): what the client,
-- the site form and a new member meet in an unpaid company. On top of 20261118170000 (#4665).
--
-- * The client's link /p/ (role anon): the estimate and the change order are signed only for 1 day from read_only_since
--   (the insert of estimate_approvals / change_order_approvals is refused after it, PT402 hint 'tariff'); paying an
--   invoice already sent — the whole term (as before: the payment path is not refused). The day counts from the moment the
--   company stopped writing (app.company_read_only_from). The page learns the window from public.portal_plan(p_token) →
--   {can_sign, sign_until} (the date only while it may sign); hiding «Sign» is the screen's work (zone г).
--   After the client signs an estimate the job and the invoices come with the contractor's countersign — a write of the
--   company, refused until the plan is paid (spec 44 §7.2: the actions wait for the payment). A change order the client
--   approves inside the day makes its invoice at once (the director's default (а), 19.12).
-- * The site form /f/ (lead-intake: anon and the server) — accepted always; the phone counts «N leads wait — pay» itself
--   from company_plans and its leads (#3371 PR-D).
-- * The tech's cash on site (public.record_visit_payment) — always (the founder 18.12): with it the visit is completed and
--   the final invoice is made or sent for the rest of the contract — only for a person on that visit
--   (app.tariff_visit_assignee; the director 19.12: the office through the same function is refused).
-- * Joining by an old invitation — refused while the plan is unpaid (spec 44 §8а: a new member is a write; the director's
--   default (а), 19.12). Leaving, deleting the account and the rest of a membership's changes stay allowed.

-- the tech's payment on site — always (the founder 18.12)
create or replace function app.tariff_exempt_functions()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'public.delete_account', 'app.erase_account',
    'public.refund_record', 'public.credit_note_refund',
    'public.revoke_estimate_link', 'public.revoke_change_order_link', 'public.revoke_invitation',
    'public.record_visit_payment'
  ]::text[];
$$;
revoke all on function app.tariff_exempt_functions() from public, anon, authenticated;

-- memberships leave the exempt list: the guard checks only a new membership there (joining), nothing else
create or replace function app.tariff_exempt_tables()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    -- money that already happened: a refund, a payment attempt, the Stripe account (a dispute); a payment — see the guard
    'refunds', 'payment_attempts', 'stripe_accounts',
    -- a person's own rows: prefs, signature, push, consent, location, snoozes (memberships — see the guard)
    'member_prefs', 'member_signatures', 'notification_reads', 'push_prefs', 'push_outbox',
    'legal_acceptance', 'user_locations', 'attention_snoozes',
    -- logs and safety: written alongside an allowed action; revoking a client's link is always allowed
    'audit_log', 'status_events', 'notifications', 'revoked_link_tokens',
    -- the plan itself (the server writes it)
    'company_plans'
  ]::text[];
$$;
revoke all on function app.tariff_exempt_tables() from public, anon, authenticated;

-- when the company stopped writing: read_only_since, or — while the server has not moved the status yet — the moment its
-- trial, grace or paid period ended (the client keeps the whole day either way; security-check of PR-C №2). null — writes.
create or replace function app.company_read_only_from(p_company uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when app.company_write_state(p_company) = 'ok' then null
              else coalesce(p.read_only_since,
                            case p.status when 'trialing' then p.trial_ends_at when 'past_due' then p.grace_until
                                          when 'active' then p.paid_until end,
                            now()) end
    from public.company_plans p where p.company_id = p_company;
$$;
revoke all on function app.company_read_only_from(uuid) from public, anon, authenticated;

-- the client's signature lives 1 day from that moment (spec 44 §7.2); a company that writes — always
create or replace function app.company_sign_open(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.company_write_state(p_company) = 'ok'
      or coalesce(now() < app.company_read_only_from(p_company) + interval '1 day', false);
$$;
revoke all on function app.company_sign_open(uuid) from public, anon, authenticated;

-- the tech's cash on site passes only for a person on that visit (the director 19.12: the office through the same
-- function is refused like any write). The rows record_visit_payment writes: the visit, the job's invoice, the payment.
create or replace function app.tariff_visit_assignee(p_table text, p_row jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select case p_table
    when 'visits'   then app.is_visit_assignee((p_row ->> 'id')::uuid)
    when 'payments' then p_row ->> 'visit_id' is not null and app.is_visit_assignee((p_row ->> 'visit_id')::uuid)
    when 'invoices' then exists (select 1 from public.visits v
                                  where v.job_id = (p_row ->> 'job_id')::uuid and v.status in ('on_site', 'completed')
                                    and app.is_visit_assignee(v.id))
    else false
  end;
$$;
revoke all on function app.tariff_visit_assignee(text, jsonb) from public, anon, authenticated;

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
    if tg_op <> 'INSERT' then
      return case when tg_op = 'DELETE' then old else new end; -- leaving, deleting the account, a role — as before
    end if;
    -- joining (an old invitation): the newcomer is no member yet, so the member check below would let it pass
    if app.company_write_state(new.company_id) <> 'ok' then
      raise exception 'the company plan is not paid: joining waits until it is'
        using errcode = 'PT402', hint = 'tariff';
    end if;
    return new;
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

create trigger t00_tariff_guard before insert or update or delete on public.memberships
  for each row execute function app.tg_tariff_guard();

-- the client's page asks the window (estimate or change order link) → {can_sign, sign_until}. The reason is not told (the
-- page says «not available right now», spec 44 §7.2). An unknown, revoked or deleted link, a closed company — the same null.
create or replace function public.portal_plan(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_company uuid;
  v_co      record;
  v_until   timestamptz;
begin
  if p_token is null or length(p_token) not between 20 and 128 then
    return null;
  end if;
  select e.company_id into v_company from public.estimates e
   where e.id = app.estimate_of_token(p_token) and e.deleted_at is null;
  if v_company is null then
    select * into v_co from app.change_order_of_token(p_token);
    if v_co.co_id is not null and not v_co.revoked then
      select c.company_id into v_company from public.change_orders c where c.id = v_co.co_id and c.deleted_at is null;
    end if;
  end if;
  if v_company is null or app.company_closed(v_company) then
    return null;
  end if;
  -- the date only while the page may still sign: after the window nobody with the link learns when the plan stopped
  if not app.company_sign_open(v_company) then
    return jsonb_build_object('can_sign', false, 'sign_until', null);
  end if;
  v_until := app.company_read_only_from(v_company) + interval '1 day';
  return jsonb_build_object('can_sign', true, 'sign_until', v_until);
end $$;
revoke all on function public.portal_plan(text) from public, anon, authenticated;
grant execute on function public.portal_plan(text) to anon, authenticated;
