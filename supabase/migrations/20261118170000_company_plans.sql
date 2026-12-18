-- #4665 = spec 62 PR-0б = spec 44 wave (3) step 1 (Refs #3371, #2169): the company's plan and one answer «may this company
-- write?». Rule 16 step 1: the table, the fill of every company, the functions and the refusal — and nobody is refused yet.
--
-- * public.company_plans — one row per company (spec 44 §3). Every company — the existing ones and the new ones — gets
--   `active` / `manual`: a plan nobody pays for and that never ends. A trial (`trialing`, 14 days) and the Apple purchase
--   come with spec 62 PR-1/PR-2 (#2169): starting a trial now would make the beta companies «read only» in 14 days with no
--   way to pay. So after this migration no company is in `read_only`, and an old app never meets the new refusal.
-- * app.company_write_state(c) → 'ok' | 'tariff' (spec 44 §8а; `suspended` — spec 45, `closing` — spec 50 add their
--   reasons to this one function later). app.company_writable(c) = the state is 'ok'.
-- * The refusal: one trigger t00_tariff_guard on every table of a company (before insert / update / delete). A signed-in
--   person (request role `authenticated`) writing into a company whose state is not 'ok' gets SQLSTATE PT402 (PostgREST:
--   HTTP 402), hint 'tariff' — the queue's «waits», spec 62 §5.5 / 44 §7.0 п.5 (the phone learns it in spec 62 PR-3).
--   Not refused (spec 44 §7.1, S93а):
--     - the server: service_role (Stripe and Apple webhooks, lead-intake, Edge functions), pg_cron and the migrations
--       (no request role); the client's page /p/ and the site form (anon) — their own rules come in #3371 PR-C;
--     - a row a trigger writes (pg_trigger_depth() > 1): an invoice's paid total after a recorded payment, the log;
--     - a write made inside a function of app.tariff_exempt_functions(): deleting the account,
--       a refund, revoking a link or an invitation (matched by a frame of the call stack, PG_CONTEXT);
--     - a new payment on an existing invoice (cash, check); an advance without an invoice, editing or voiding a past
--       payment is refused;
--     - app.tariff_exempt_tables(): money that already happened (refunds, payment attempts, the Stripe account: a
--       dispute), a person's own rows (membership — leaving and
--       deleting the account —, prefs, signature, push, consent, location, snoozes), logs, revoking a link;
--     - companies: closing (closed_at) is always allowed; other company settings are refused like any table.
--   A new table of a company gets the guard or a line in app.tariff_exempt_tables() — T772 checks every table.
-- * Rights: the table is read by the company's members; nobody writes it but the server (PR-2 of spec 62). The functions
--   are internal: revoke from public, anon, authenticated (rule 18); the triggers run them as their owner.

-- rule16: step 1 (company_plans, company_write_state and the tariff guard; nobody is read_only until spec 62 PR-2 sells plans)
create table public.company_plans (
  company_id      uuid primary key references public.companies (id) on delete cascade,
  plan_key        text not null default 'company' check (plan_key in ('solo', 'crew', 'company')),
  status          text not null default 'active' check (status in ('trialing', 'active', 'past_due', 'read_only')),
  trial_ends_at   timestamptz,
  paid_until      timestamptz,
  grace_until     timestamptz,
  read_only_since timestamptz,
  source          text check (source in ('web', 'apple', 'manual')),
  external_id     text unique,
  conflict        boolean not null default false,
  updated_at      timestamptz not null default now(),
  row_version     integer not null default 1,
  -- the one day of the client's links and the 3 months are counted from read_only_since: it is set exactly in read_only
  constraint company_plans_read_only_since check ((status = 'read_only') = (read_only_since is not null)),
  constraint company_plans_trial check (status <> 'trialing' or trial_ends_at is not null)
);
comment on table public.company_plans is 'The plan of a company (spec 44 §3); written only by the server (spec 62 PR-2).';

alter table public.company_plans enable row level security;
revoke all on public.company_plans from public, anon, authenticated;
grant select on public.company_plans to authenticated;
create policy company_plans_select on public.company_plans for select to authenticated
  using (app.is_member(company_id));
create trigger t11_company_id_immutable before update on public.company_plans
  for each row execute function app.tg_company_id_immutable();

-- every company that exists now: the plan nobody pays for (spec 62 PR-0б «заполнение существующих компаний (manual)»)
insert into public.company_plans (company_id, plan_key, status, source)
  select c.id, 'company', 'active', 'manual' from public.companies c
  on conflict (company_id) do nothing;

-- a new company gets the same row (a trial instead — spec 62 PR-2, when a plan can be bought)
create or replace function app.tg_company_plan_new()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.company_plans (company_id, plan_key, status, source)
    values (new.id, 'company', 'active', 'manual')
    on conflict (company_id) do nothing;
  return null;
end $$;
revoke all on function app.tg_company_plan_new() from public, anon, authenticated;
create trigger t90_company_plan_new after insert on public.companies
  for each row execute function app.tg_company_plan_new();

-- spec 44 §8а: the one answer to «may this company write?». No row — 'ok' (every company has one; a missing row must not
-- stop a company's work).
create or replace function app.company_write_state(p_company uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.status = 'trialing' and p.trial_ends_at > now() then 'ok'
      when p.status = 'active' and (p.paid_until > now() or (p.source = 'manual' and p.paid_until is null)) then 'ok'
      when p.status = 'past_due' and p.grace_until > now() then 'ok'
      else 'tariff'
    end
    from public.company_plans p where p.company_id = p_company), 'ok');
$$;
revoke all on function app.company_write_state(uuid) from public, anon, authenticated;

create or replace function app.company_writable(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.company_write_state(p_company) = 'ok';
$$;
revoke all on function app.company_writable(uuid) from public, anon, authenticated;

-- spec 44 §7.1 (S93а): the tables a signed-in person keeps writing while the plan is unpaid
create or replace function app.tariff_exempt_tables()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    -- money that already happened: cash / check on an existing invoice, a refund, a dispute, the Stripe account
    -- (payments: only a new one — see the guard; editing or voiding a past payment is refused)
    'refunds', 'payment_attempts', 'stripe_accounts',
    -- a person's own rows: leaving the company and deleting the account, prefs, signature, push, consent, location
    'memberships', 'member_prefs', 'member_signatures', 'notification_reads', 'push_prefs', 'push_outbox',
    'legal_acceptance', 'user_locations', 'attention_snoozes',
    -- logs and safety: written alongside an allowed action; revoking a client's link is always allowed
    'audit_log', 'status_events', 'notifications', 'revoked_link_tokens',
    -- the plan itself (the server writes it)
    'company_plans'
  ]::text[];
$$;
revoke all on function app.tariff_exempt_tables() from public, anon, authenticated;

-- spec 44 §7.1 (S93а): what a signed-in person may always do, by the server function that does it — deleting the account
-- (the erase writes notes, companies, company contacts, invitations), a refund (it updates the payment), revoking a link
-- or an invitation. Matched against the call stack (PG_CONTEXT) only when the company is refused, so it costs nothing in
-- a company that writes.
create or replace function app.tariff_exempt_functions()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'public.delete_account', 'app.erase_account',
    'public.refund_record', 'public.credit_note_refund',
    'public.revoke_estimate_link', 'public.revoke_change_order_link', 'public.revoke_invitation'
  ]::text[];
$$;
revoke all on function app.tariff_exempt_functions() from public, anon, authenticated;

create or replace function app.tg_tariff_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_ctx     text;
begin
  -- only a signed-in person's own statement; the server, the client's page and rows written by triggers pass
  if coalesce(current_setting('role', true), 'none') <> 'authenticated' or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'companies' then
    if tg_op <> 'UPDATE' or new.closed_at is distinct from old.closed_at then
      return case when tg_op = 'DELETE' then old else new end; -- a new company; closing a company — always
    end if;
    v_company := new.id;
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
                where v_ctx ~ ('(^|\n)PL/pgSQL function ' || replace(f.name, '.', '\.') || '\(')) then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
    raise exception 'the company plan is not paid: the change is kept until it is'
      using errcode = 'PT402', hint = 'tariff';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function app.tg_tariff_guard() from public, anon, authenticated;

-- the guard on every table of a company (a column company_id) but the exempt ones, and on companies
do $$
declare
  t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p')
       and (c.relname = 'companies'
            or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped))
       and c.relname <> all (app.tariff_exempt_tables())
     order by c.relname
  loop
    execute format('create trigger t00_tariff_guard before insert or update or delete on public.%I '
                   'for each row execute function app.tg_tariff_guard()', t);
  end loop;
end $$;
