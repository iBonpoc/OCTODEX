-- #5639 (spec 96 §8.1): the history of a record — what no other table keeps. Who changed what the person sees («was → is»), each opening of an
-- estimate by the client, each sending of the same estimate again. Everything else (statuses, payments, calls, signatures, files) is read from
-- where it is kept already; nothing is copied here. The app does not read this table yet: the facts start to gather from this day.
-- Only added (rule 16). The phone has no way to write here: only triggers and one function of the server do.
--
-- How «was → is» is found. The app saves one thing by many statements: an estimate every 2 seconds, its lines deleted and put back; all the
-- phones of a client deleted and put back with new ids. So the record is read as the person sees it (app.history_now) before its first change in
-- the transaction and once more at its end (a deferred trigger), and only the difference is kept. Saved without a change — no row.
-- Two things never happen because of the history: a save refused (every trigger catches its own error) and a save that waits for another's
-- (app.history_mine: a lock that is tried, never waited for).

-- 1. The table -----------------------------------------------------------------------------------------------------------------
create table public.history_entries (
  id          uuid primary key default public.uuid_generate_v7(),
  company_id  uuid not null references public.companies (id),
  entity_type text not null check (entity_type in ('customer', 'lead', 'property', 'estimate', 'job', 'visit', 'invoice')),
  entity_id   uuid not null,
  kind        text not null check (kind in ('changed', 'viewed', 'resent')),
  -- {"field": {"o": was, "n": is}}; {"field": {}} — it changed, and what it was is not told (the gate code, the words of an estimate)
  changes     jsonb not null default '{}'::jsonb check (jsonb_typeof(changes) = 'object'),
  -- the sums stand in a row of their own (`of` — the row of the change): a role that sees no money of the record does not get that row at all
  money       boolean not null default false,
  of          uuid references public.history_entries (id) on delete cascade,
  actor_type  text not null check (actor_type in ('user', 'system', 'customer')),
  actor_id    uuid,
  auto        boolean not null default false,            -- the app itself recounted the prices (savedOn.auto)
  started_at  timestamptz not null default now(),
  at          timestamptz not null default now(),
  closed_at   timestamptz,                               -- null: the same person's next change joins this row
  pending     boolean not null default false,            -- «is» is read at the end of this transaction
  -- the record as it was before the first change of the row and after the last one: the server's own, nobody reads them (no grant below)
  was         jsonb,
  last        jsonb,
  check ((actor_type = 'user') = (actor_id is not null)),
  check (kind = 'changed' or changes = '{}'::jsonb),
  check (money = (of is not null))
);
comment on table public.history_entries is 'History of a record (spec 96): changed fields, views, repeated sendings. Written by the server only';
create index history_entries_entity_idx on public.history_entries (company_id, entity_type, entity_id, at desc);
create unique index history_entries_of_idx on public.history_entries (of) where of is not null;
-- one open row of a person on a record
create unique index history_entries_open_idx on public.history_entries
  (entity_type, entity_id, coalesce(actor_id, '00000000-0000-0000-0000-000000000000'::uuid)) where closed_at is null and kind = 'changed' and not money;

alter table public.history_entries enable row level security;
revoke all on public.history_entries from public, anon, authenticated;
-- by columns: `was` and `last` are not for the phone
grant select (id, company_id, entity_type, entity_id, kind, changes, money, of, actor_type, actor_id, auto, started_at, at, closed_at)
  on public.history_entries to authenticated;
-- who reads (spec 96 §5.6), never wider than the record's own table: the office side — all; sales — of another's deal no sums and no invoice;
-- a technician — his own job and visit, no sums; a subcontractor — nothing
create policy history_entries_select on public.history_entries for select to authenticated
  using (app.has_role(company_id, array['owner', 'admin', 'office'])
         or (app.has_role(company_id, array['sales'])
             and (entity_type <> 'invoice' or app.sales_deal_invoice(entity_id))
             and (not money or not app.sales_foreign_subject(company_id, entity_type, entity_id)))
         or (app.has_role(company_id, array['tech']) and not money and kind = 'changed'
             and ((entity_type = 'job' and app.is_job_assignee(entity_id))
                  or (entity_type = 'visit' and app.is_visit_assignee(entity_id)))));
create trigger t11_company_id_immutable before update on public.history_entries
  for each row execute function app.tg_company_id_immutable();

-- a log: written alongside an allowed action (the list — as in 20261118180000, one name added)
create or replace function app.tariff_exempt_tables()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    -- money that already happened: a refund, a payment attempt, the Stripe account (a dispute); a payment — see the guard
    'refunds', 'payment_attempts', 'stripe_accounts',
    -- a person's own rows: prefs, signature, push, consent, location, snoozes (memberships — see the guard)
    'member_prefs', 'member_signatures', 'notification_reads', 'push_prefs', 'push_outbox',
    'legal_acceptance', 'user_locations', 'attention_snoozes',
    -- logs and safety: written alongside an allowed action; revoking a client's link is always allowed
    'audit_log', 'status_events', 'history_entries', 'notifications', 'revoked_link_tokens',
    -- the plan itself (the server writes it)
    'company_plans'
  ]::text[];
$$;

-- 2. «Was → is» -----------------------------------------------------------------------------------------------------------------
-- a value as the history keeps it: short, an empty string is nothing
create function app.history_value(p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when p is null or p in ('null'::jsonb, '""'::jsonb) then 'null'::jsonb
              when jsonb_typeof(p) = 'string' and length(p #>> '{}') > 200 then to_jsonb(left(p #>> '{}', 199) || '…')
              else p end;
$$;

-- the address in one line, as the person reads it
create function app.history_address(p_street text, p_unit text, p_city text, p_state text, p_zip text) returns text language sql immutable set search_path = '' as $$
  select nullif(concat_ws(', ', nullif(btrim(concat_ws(' ', btrim(p_street), btrim(p_unit))), ''), nullif(btrim(p_city), ''),
                                nullif(btrim(concat_ws(' ', case when coalesce(btrim(p_city), '') <> '' or coalesce(btrim(p_zip), '') <> '' then btrim(p_state) end, btrim(p_zip))), '')), '');
$$;

-- The record as the person sees it: only these fields get into the history (a new column never gets here by itself).
-- An estimate: `content` — a sign of its words, quantities and pages; what exactly changed in them — the versions (#2384). `savedOn`, `savedAt` —
-- the marks of a save, new every time. Only a record of that company (a trigger runs before the foreign key is checked) and one that is not deleted:
-- deleting takes the people of a client along, and has its own row.
create function app.history_now(p_company uuid, p_type text, p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  case p_type
    when 'customer' then
      select jsonb_build_object('display_name', c.display_name, 'company_name', c.company_name, 'lead_source_id', c.lead_source_id,
               'address', app.history_address(concat_ws(' ', c.billing_address_line1, c.billing_address_line2), c.billing_address_unit, c.billing_address_city, c.billing_address_state, c.billing_address_zip),
               -- «prospect → active» follows a job by itself; «do not service» has its own row with the reason (t92_customer_dns_trace)
               'status', case when c.status = 'archived' then 'archived' else 'active' end,
               'contact_name', (select k.name from public.contacts k where k.customer_id = c.id and k.deleted_at is null and k.is_primary order by k.created_at, k.id limit 1),
               'people', (select jsonb_agg(k.name order by k.name) from public.contacts k where k.customer_id = c.id and k.deleted_at is null and not k.is_primary),
               'phones', (select jsonb_agg(x.v order by x.v) from (
                            select p.number as v from public.contact_phones p join public.contacts k on k.id = p.contact_id where k.customer_id = c.id and k.deleted_at is null and p.deleted_at is null
                            union select k.phone from public.contacts k where k.customer_id = c.id and k.deleted_at is null and coalesce(k.phone, '') <> ''
                                     and not exists (select 1 from public.contact_phones p where p.contact_id = k.id and p.deleted_at is null)) x),
               'emails', (select jsonb_agg(x.v order by x.v) from (
                            select m.address as v from public.contact_emails m join public.contacts k on k.id = m.contact_id where k.customer_id = c.id and k.deleted_at is null and m.deleted_at is null
                            union select k.email from public.contacts k where k.customer_id = c.id and k.deleted_at is null and coalesce(k.email, '') <> ''
                                     and not exists (select 1 from public.contact_emails m where m.contact_id = k.id and m.deleted_at is null)) x))
        into r from public.customers c where c.id = p_id and c.company_id = p_company and c.deleted_at is null;
    when 'lead' then
      select jsonb_build_object('contact_name', l.contact_name, 'phone', l.phone, 'phone2', l.phone2, 'email', l.email, 'address_text', l.address_text,
                                'source_id', l.source_id, 'service_category_id', l.service_category_id) into r from public.leads l where l.id = p_id and l.company_id = p_company and l.deleted_at is null;
    when 'property' then
      select jsonb_build_object('label', p.label, 'address', app.history_address(concat_ws(' ', p.address_line1, p.address_line2), p.address_unit, p.address_city, p.address_state, p.address_zip))
        into r from public.properties p where p.id = p_id and p.company_id = p_company and p.deleted_at is null;
    when 'job' then
      select jsonb_build_object('title', j.title, 'description', j.description, 'property_id', j.property_id, 'service_category_id', j.service_category_id)
        into r from public.jobs j where j.id = p_id and j.company_id = p_company and j.deleted_at is null;
    when 'visit' then
      select jsonb_build_object('starts_at', v.starts_at, 'ends_at', v.ends_at, 'all_day', v.all_day) into r from public.visits v where v.id = p_id and v.company_id = p_company and v.deleted_at is null;
    when 'invoice' then
      select jsonb_build_object('title', i.title, 'due_date', i.due_date, 'total_cents', i.total_cents) into r from public.invoices i where i.id = p_id and i.company_id = p_company and i.deleted_at is null;
    when 'estimate' then
      select jsonb_build_object('title', e.title, 'customer_id', e.customer_id, 'property_id', e.property_id, 'service_category_id', e.service_category_id,
               'total_cents', v.totals -> 'total', 'content', md5((v.calc_inputs - 'savedOn' - 'savedAt')::text),
               'items', (select count(*) from public.estimate_line_items l join public.estimate_options o on o.id = l.option_id where o.version_id = v.id))
        into r from public.estimates e join public.estimate_versions v on v.id = e.current_version_id
       where e.id = p_id and e.company_id = p_company and e.deleted_at is null and v.totals is not null;                           -- the first save makes the estimate, it changes nothing
  end case;
  if r is null then return null; end if;
  return (select jsonb_object_agg(x.key, app.history_value(x.value)) from jsonb_each(r) x);
end;
$$;

-- The history of a record belongs to one transaction at a time. Tried, never waited for: a wait here could hold another person's save, or end in
-- a deadlock (security-check). Not got — the change goes to a row of its own, closed at once.
create function app.history_mine(p_type text, p_id uuid) returns boolean language sql volatile set search_path = '' as $$
  select pg_try_advisory_xact_lock(hashtextextended('history:' || p_type || ':' || p_id::text, 0));
$$;

-- Before the first change of a record in the transaction: its «was». p_fact — a change whose value is never told.
-- More than 50 records in one transaction is not a person at a card (an import undone, a migration, a night job): no history of them — one lock
-- for each would fill the lock table, which all sessions share (security-check).
create function app.history_touch(p_company uuid, p_type text, p_id uuid, p_auto boolean default false, p_fact text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_seen text := coalesce(current_setting('app.history_seen', true), '');
  v_count int := coalesce(nullif(current_setting('app.history_count', true), '')::int, 0);
  v_key text := p_type || ':' || p_id || ';';
  v_fact jsonb := case when p_fact is null then '{}'::jsonb else jsonb_build_object(p_fact, '{}'::jsonb) end;
  v_mine boolean;
  v_now jsonb;
  v_id uuid;
begin
  if p_id is null or v_count >= 50 or (p_fact is null and position(v_key in v_seen) > 0)
     or (p_type = 'estimate' and current_setting('app.signing_estimate', true) = p_id::text) then    -- sending and signing have their own rows
    return;
  end if;
  v_now := app.history_now(p_company, p_type, p_id);
  if v_now is null then return; end if;
  perform set_config('app.history_seen', v_seen || v_key, true), set_config('app.history_count', (v_count + 1)::text, true);
  v_mine := app.history_mine(p_type, p_id);
  -- two clients become one, a lead goes to another client: told by their own rows. What the person was changing ends here, so that the next
  -- change does not take this one along
  if coalesce(current_setting('app.merging_customer', true), '') <> '' or (p_type = 'estimate' and coalesce(current_setting('app.moving_lead', true), '') <> '') then
    if v_mine then
      update public.history_entries set closed_at = now() where entity_type = p_type and entity_id = p_id and kind = 'changed' and not money and closed_at is null;
    end if;
    return;
  end if;
  if v_mine and not p_auto then
    update public.history_entries set closed_at = now()
     where entity_type = p_type and entity_id = p_id and kind = 'changed' and not money and closed_at is null
       and (actor_id is distinct from v_actor or at < now() - interval '30 minutes');
    update public.history_entries set pending = true, changes = changes || v_fact
     where entity_type = p_type and entity_id = p_id and kind = 'changed' and not money and closed_at is null returning id into v_id;
    if v_id is not null then return; end if;
  end if;
  insert into public.history_entries (company_id, entity_type, entity_id, kind, actor_type, actor_id, auto, pending, changes, was, last, closed_at)
  values (p_company, p_type, p_id, 'changed', case when v_actor is null then 'system' else 'user' end, v_actor, p_auto, true, v_fact, v_now, v_now,
          -- the recount of the app, and a change while another transaction writes this history: a row of its own
          case when p_auto or not v_mine then now() end);
end;
$$;

-- The end of the transaction: what is different. Nothing — no row.
create function app.tg_history_settle()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  h public.history_entries;
  v_now jsonb;
  v_diff jsonb;
  v_plain jsonb;
  v_money jsonb;
begin
  begin
    perform set_config('app.history_seen', replace(coalesce(current_setting('app.history_seen', true), ''), new.entity_type || ':' || new.entity_id || ';', ''), true);
    select * into h from public.history_entries x where x.id = new.id and x.pending;
    if not found then return null; end if;
    v_now := app.history_now(h.company_id, h.entity_type, h.entity_id);
    -- deleted meanwhile (its people with it): nothing was changed by hand; what was told before stays
    if v_now is null then
      if h.changes = '{}'::jsonb and h.was = h.last then delete from public.history_entries where id = h.id;
      else update public.history_entries set pending = false, closed_at = now() where id = h.id; end if;
      return null;
    end if;
    select coalesce(jsonb_object_agg(k.key, case when k.key = 'content' then '{}'::jsonb else jsonb_build_object('o', k.value, 'n', v_now -> k.key) end), '{}') into v_diff
      from jsonb_each(h.was) k where k.value is distinct from v_now -> k.key
       -- a client is made by several requests: what comes to a new one within 5 minutes is «client added»
       and not (h.entity_type = 'customer' and k.value = 'null'::jsonb
                and exists (select 1 from public.customers c where c.id = h.entity_id and c.created_at > h.started_at - interval '5 minutes'));
    -- the main person is the client himself: one line for both
    if v_diff -> 'contact_name' -> 'n' = v_now -> 'display_name' then v_diff := v_diff - 'contact_name'; end if;
    -- the recount of the app that left the sum as it was is not history (spec 96 §5.1)
    if h.auto and v_diff - 'content' = '{}'::jsonb then delete from public.history_entries where id = h.id; return null; end if;
    v_money := case when v_diff ? 'total_cents' then jsonb_build_object('total_cents', v_diff -> 'total_cents') else '{}'::jsonb end;
    -- what was only touched (the gate code) stays told
    v_plain := (v_diff - 'total_cents') || (select coalesce(jsonb_object_agg(k.key, k.value), '{}') from jsonb_each(h.changes) k where k.value = '{}'::jsonb and k.key <> 'content');
    if v_plain = '{}'::jsonb and v_money = '{}'::jsonb then delete from public.history_entries where id = h.id; return null; end if;
    update public.history_entries set changes = v_plain, pending = false, last = coalesce(v_now, last),
           at = case when v_now is distinct from h.last or v_plain is distinct from h.changes then now() else at end
     where id = h.id;
    if v_money = '{}'::jsonb then
      delete from public.history_entries where of = h.id;
    else
      insert into public.history_entries (company_id, entity_type, entity_id, kind, money, of, actor_type, actor_id, auto, started_at, changes, closed_at)
      values (h.company_id, h.entity_type, h.entity_id, 'changed', true, h.id, h.actor_type, h.actor_id, h.auto, h.started_at, v_money, now())
      on conflict (of) where of is not null do update set changes = excluded.changes, at = now();
    end if;
    -- the sum moved by itself: the person's next change starts from here
    if h.auto and app.history_mine(h.entity_type, h.entity_id) then
      update public.history_entries set closed_at = now()
       where entity_type = h.entity_type and entity_id = h.entity_id and kind = 'changed' and not money and closed_at is null and not pending;
    end if;
  exception when others then
    raise warning 'history_entries: % not counted (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;
create constraint trigger t99_history_settle after insert or update on public.history_entries
  deferrable initially deferred for each row when (new.pending) execute function app.tg_history_settle();

-- A record is about to change. The argument — what it is; the rows of a client's people speak for the client.
create function app.tg_history_touch()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  n jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_co uuid := (n ->> 'company_id')::uuid;
  v_id uuid;
begin
  begin
    if tg_table_name in ('contacts', 'contact_phones', 'contact_emails') then
      v_id := case when tg_table_name = 'contacts' then (n ->> 'customer_id')::uuid else (select k.customer_id from public.contacts k where k.id = (n ->> 'contact_id')::uuid) end;
      -- the people of a client just made (also by an import of thousands): nothing to read, nothing to lock
      if tg_op = 'INSERT' and exists (select 1 from public.customers c where c.id = v_id and c.created_at > now() - interval '5 minutes') then return new; end if;
      perform app.history_touch(v_co, 'customer', v_id);
      return case when tg_op = 'DELETE' then old else new end;
    end if;
    case tg_table_name
      when 'property_secrets' then
        perform app.history_touch(v_co, 'property', (n ->> 'property_id')::uuid, false, 'access');
      when 'estimate_versions' then
        perform app.history_touch(v_co, 'estimate', (n ->> 'estimate_id')::uuid, coalesce(n #>> '{calc_inputs,savedOn,auto}', '') = 'true');
      else
        if tg_table_name = 'customers' and old.deleted_at is distinct from new.deleted_at then    -- to the trash and back: its own row; the people go along
          perform set_config('app.history_seen', coalesce(current_setting('app.history_seen', true), '') || 'customer:' || new.id || ';', true);
        else
          perform app.history_touch(v_co, tg_argv[0], (n ->> 'id')::uuid);
        end if;
    end case;
  exception when others then
    raise warning 'history_entries: % of % not written (%)', tg_op, tg_table_name, sqlstate;
  end;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- t98: after the triggers that set the row right; only when a field of the history is written differently
create trigger t98_history before update on public.customers for each row when (old.deleted_at is distinct from new.deleted_at or
    (old.display_name, old.company_name, old.lead_source_id, old.status, old.billing_address_line1, old.billing_address_line2, old.billing_address_unit, old.billing_address_city, old.billing_address_state, old.billing_address_zip)
      is distinct from (new.display_name, new.company_name, new.lead_source_id, new.status, new.billing_address_line1, new.billing_address_line2, new.billing_address_unit, new.billing_address_city, new.billing_address_state, new.billing_address_zip))
  execute function app.tg_history_touch('customer');
create trigger t98_history before insert or update or delete on public.contacts for each row execute function app.tg_history_touch('customer');
create trigger t98_history before insert or update or delete on public.contact_phones for each row execute function app.tg_history_touch('customer');
create trigger t98_history before insert or update or delete on public.contact_emails for each row execute function app.tg_history_touch('customer');
create trigger t98_history before update on public.leads for each row when (
    (old.contact_name, old.phone, old.phone2, old.email, old.address_text, old.source_id, old.service_category_id)
      is distinct from (new.contact_name, new.phone, new.phone2, new.email, new.address_text, new.source_id, new.service_category_id))
  execute function app.tg_history_touch('lead');
create trigger t98_history before update on public.properties for each row when (
    (old.label, old.address_line1, old.address_line2, old.address_unit, old.address_city, old.address_state, old.address_zip)
      is distinct from (new.label, new.address_line1, new.address_line2, new.address_unit, new.address_city, new.address_state, new.address_zip))
  execute function app.tg_history_touch('property');
-- the gate code: that it was set, changed or taken away — never the code (spec 96 §5.1)
create trigger t98_history before update on public.property_secrets for each row when (
    coalesce(case when old.deleted_at is null then old.gate_code end, '') <> coalesce(case when new.deleted_at is null then new.gate_code end, ''))
  execute function app.tg_history_touch('property');
create trigger t98_history_new before insert on public.property_secrets for each row when (coalesce(new.gate_code, '') <> '' and new.deleted_at is null)
  execute function app.tg_history_touch('property');
create trigger t98_history before update on public.jobs for each row when (
    (old.title, old.description, old.property_id, old.service_category_id) is distinct from (new.title, new.description, new.property_id, new.service_category_id))
  execute function app.tg_history_touch('job');
create trigger t98_history before update on public.visits for each row when (
    (old.starts_at, old.ends_at, old.all_day) is distinct from (new.starts_at, new.ends_at, new.all_day))
  execute function app.tg_history_touch('visit');
create trigger t98_history before update on public.invoices for each row when (
    (old.title, old.due_date, old.total_cents) is distinct from (new.title, new.due_date, new.total_cents))
  execute function app.tg_history_touch('invoice');
create trigger t98_history before update on public.estimates for each row when (
    (old.title, old.customer_id, old.property_id, old.service_category_id) is distinct from (new.title, new.customer_id, new.property_id, new.service_category_id))
  execute function app.tg_history_touch('estimate');
create trigger t98_history before insert or update of calc_inputs, totals on public.estimate_versions for each row execute function app.tg_history_touch('estimate');

-- 3. Sent, signed, opened, sent again --------------------------------------------------------------------------------------------
-- Sent, signed, declined: what was changed before it stays its own row. Signed on the spot: the app sends first, then signs — that sending is
-- the signing's own step, not «sent again».
create function app.tg_history_close()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_count int := coalesce(nullif(current_setting('app.history_count', true), '')::int, 0);
  v_signed boolean := new.entity_type = 'estimate' and new.to_status in ('awaiting_countersign', 'approved') and new.actor_id is not null;
begin
  begin
    -- a change after it, in the same transaction, is a new row
    perform set_config('app.history_seen', replace(coalesce(current_setting('app.history_seen', true), ''), new.entity_type || ':' || new.entity_id || ';', ''), true);
    -- nothing to end — no lock; and within the same 50 of a transaction (app.history_touch)
    if v_count >= 50
       or not exists (select 1 from public.history_entries h where h.company_id = new.company_id and h.entity_type = new.entity_type and h.entity_id = new.entity_id
                        and ((h.kind = 'changed' and not h.money and h.closed_at is null)
                             or (v_signed and h.kind = 'resent' and h.actor_id = new.actor_id and h.at > now() - interval '10 minutes'))) then
      return null;
    end if;
    perform set_config('app.history_count', (v_count + 1)::text, true);
    if app.history_mine(new.entity_type, new.entity_id) then
      update public.history_entries set closed_at = now()
       where company_id = new.company_id and entity_type = new.entity_type and entity_id = new.entity_id and kind = 'changed' and not money and closed_at is null;
      if v_signed then
        delete from public.history_entries where company_id = new.company_id and entity_type = 'estimate' and entity_id = new.entity_id and kind = 'resent'
                                             and actor_id = new.actor_id and at > now() - interval '10 minutes';
      end if;
    end if;
  exception when others then
    raise warning 'history_entries: % % not closed (%)', new.entity_type, new.entity_id, sqlstate;
  end;
  return null;
end;
$$;
create trigger t98_history_close after insert on public.status_events for each row when (new.entity_type in ('estimate', 'invoice'))
  execute function app.tg_history_close();

-- The client opened the estimate again: the first opening is a status; the next ones — once an hour at most.
create function app.tg_history_viewed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    if not exists (select 1 from public.history_entries h where h.company_id = new.company_id and h.entity_type = 'estimate' and h.entity_id = new.id
                                                            and h.kind = 'viewed' and h.at > now() - interval '1 hour')
       and not exists (select 1 from public.status_events s where s.company_id = new.company_id and s.entity_type = 'estimate' and s.entity_id = new.id
                                                              and s.to_status = 'viewed' and s.at > now() - interval '1 hour') then
      insert into public.history_entries (company_id, entity_type, entity_id, kind, actor_type, closed_at)
      values (new.company_id, 'estimate', new.id, 'viewed', 'customer', now());
    end if;
  exception when others then
    raise warning 'history_entries: a view of % not written (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;
create trigger t98_history_viewed after update of viewed_count on public.estimates
  for each row when (new.viewed_count > old.viewed_count and new.status = old.status) execute function app.tg_history_viewed();

-- The same estimate sent again: no status changes, so nothing knew of it. An app of now repeats a lost answer under the same op id
-- (send_estimate_to returns before this); an older one sends the call again — within a minute it is the same sending.
create function app.history_resent(p_company uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or exists (select 1 from public.history_entries h where h.company_id = p_company and h.entity_type = 'estimate' and h.entity_id = p_id
                                                         and h.kind = 'resent' and h.at > now() - interval '1 minute')
     or exists (select 1 from public.status_events s where s.company_id = p_company and s.entity_type = 'estimate' and s.entity_id = p_id
                                                       and s.to_status = 'sent' and s.at > now() - interval '1 minute') then
    return;
  end if;
  insert into public.history_entries (company_id, entity_type, entity_id, kind, actor_type, actor_id, closed_at)
  values (p_company, 'estimate', p_id, 'resent', 'user', auth.uid(), now());
exception when others then
  raise warning 'history_entries: a sending of % not written (%)', p_id, sqlstate;
end;
$$;

-- the body — 20261220100000, one line added (#5639)
create or replace function public.send_estimate(p_estimate_id uuid, p_token text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare e public.estimates; v_token text;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null for update;
  if not found or not app.is_staff(e.company_id) or not app.can_edit_estimate(e.id)
     or (app.has_role(e.company_id, array['sales']) and not app.sales_deal_estimate(e.id)) then
    raise exception 'only the office or the director sends an estimate' using errcode = '42501';
  end if;
  if e.status not in ('draft', 'sent', 'viewed') then
    return app.estimate_current_token(e.id);              -- signed or closed: nothing to send, keep the link
  end if;
  perform set_config('app.signing_estimate', e.id::text, true);
  if e.status = 'draft' then
    if e.current_version_id is null then
      raise exception 'nothing to send: the estimate has no version' using errcode = '22023';
    end if;
    update public.estimate_versions set locked_at = coalesce(locked_at, now()), sent_at = coalesce(sent_at, now())
     where id = e.current_version_id;
    update public.estimates set status = 'sent', sent_version_id = e.current_version_id where id = e.id;
  else
    perform app.history_resent(e.company_id, e.id);                 -- #5639
  end if;
  v_token := app.estimate_current_token(e.id);
  -- the phone's own token (an older app shows and copies the link it made itself): kept as one more live link of this
  -- estimate, so what the office already sent works (spec 35 §4е, step 2); a new estimate's first link is the same
  if p_token is not null and length(p_token) between 20 and 128 and p_token ~ '^[A-Za-z0-9_-]+$' and p_token is distinct from v_token
     and not exists (select 1 from public.revoked_link_tokens r where r.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex'))
     and not exists (select 1 from app.estimate_tokens k where k.token = p_token) then
    -- no endless pile: at most 5 live links — the OLDEST one ends (its hash kept: «no longer valid»), the new one always
    -- works (an older app sends the link it made; the client must never get a dead one — director's check of #464)
    if (select count(*) from app.estimate_tokens k where k.estimate_id = e.id) >= 5 then
      with old as (
        delete from app.estimate_tokens k
         where k.token = (select x.token from app.estimate_tokens x where x.estimate_id = e.id order by x.created_at, x.token limit 1)
        returning k.token, k.company_id, k.estimate_id)
      insert into public.revoked_link_tokens (token_hash, company_id, estimate_id)
      select encode(sha256(convert_to(old.token, 'UTF8')), 'hex'), old.company_id, old.estimate_id from old
      on conflict (token_hash) do nothing;
    end if;
    insert into app.estimate_tokens (token, estimate_id, company_id) values (p_token, e.id, e.company_id);
    v_token := p_token;                          -- the newest: the one the office sees (estimate_link, estimate_links)
    update public.estimates set link_revoked_at = null where id = e.id;
  elsif v_token is null then
    v_token := encode(extensions.gen_random_bytes(24), 'hex');
    insert into app.estimate_tokens (token, estimate_id, company_id) values (v_token, e.id, e.company_id);
    update public.estimates set link_revoked_at = null where id = e.id;
  end if;
  perform set_config('app.signing_estimate', '', true);
  return v_token;
end;
$$;
revoke all on function public.send_estimate(uuid, text) from public, anon;
grant execute on function public.send_estimate(uuid, text) to authenticated;

revoke all on function app.history_value(jsonb), app.history_address(text, text, text, text, text), app.history_now(uuid, text, uuid), app.history_mine(text, uuid),
  app.history_touch(uuid, text, uuid, boolean, text), app.tg_history_settle(), app.tg_history_touch(), app.tg_history_close(), app.tg_history_viewed(),
  app.history_resent(uuid, uuid), app.tariff_exempt_tables()
  from public, anon, authenticated;
