-- #5639 (spec 96 §8.1): the history of a record — what no other table keeps. Who changed what the person sees («was → is»), each opening of an
-- estimate by the client, each sending of the same estimate again. Everything else (statuses, payments, calls, signatures, files) is read from
-- where it is kept already; nothing is copied here. The app does not read this table yet: the facts start to gather from this day.
-- Only added (rule 16). The phone has no way to write here: triggers and one server function do.

-- 1. The table -----------------------------------------------------------------------------------------------------------------
create table public.history_entries (
  id          uuid primary key default public.uuid_generate_v7(),
  company_id  uuid not null references public.companies (id),
  entity_type text not null check (entity_type in ('customer', 'lead', 'property', 'estimate', 'job', 'visit', 'invoice')),
  entity_id   uuid not null,
  kind        text not null check (kind in ('changed', 'viewed', 'resent')),
  -- sums stand in a row of their own: a role that sees no money of the record does not get that row at all
  money       boolean not null default false,
  -- {"field": {"o": was, "n": is}}; the access code — a key without values
  changes     jsonb not null default '{}'::jsonb check (jsonb_typeof(changes) = 'object'),
  actor_type  text not null check (actor_type in ('user', 'system', 'customer')),
  actor_id    uuid,
  auto        boolean not null default false,            -- the app itself recounted the prices (savedOn.auto)
  started_at  timestamptz not null default now(),
  at          timestamptz not null default now(),
  closed_at   timestamptz,                               -- null: the same person's next change joins this row
  pending     boolean not null default false,            -- an estimate being saved: «is» is counted at the end of the transaction
  check ((actor_type = 'user') = (actor_id is not null)),
  check (kind = 'changed' or changes = '{}'::jsonb)
);
comment on table public.history_entries is 'History of a record (spec 96): changed fields, views, repeated sendings. Written by the server only';
create index history_entries_entity_idx on public.history_entries (company_id, entity_type, entity_id, at desc);
-- one open row of a person on a record (and one for its sums)
create unique index history_entries_open_idx on public.history_entries
  (entity_type, entity_id, money, coalesce(actor_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where closed_at is null and kind = 'changed';

alter table public.history_entries enable row level security;
revoke all on public.history_entries from public, anon, authenticated;
grant select on public.history_entries to authenticated;
-- who reads (spec 96 §5.6): the office side — all; sales — of another's deal without the sums; a technician — his own job and visit, no sums;
-- a subcontractor — nothing
create policy history_entries_select on public.history_entries for select to authenticated
  using (app.has_role(company_id, array['owner', 'admin', 'office'])
         or (app.has_role(company_id, array['sales'])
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

-- 2. Writing -------------------------------------------------------------------------------------------------------------------
-- The person's open row of a record: the same one while less than 30 minutes pass between the changes; another person's change closes it.
create function app.history_open(p_company uuid, p_type text, p_id uuid, p_money boolean, p_auto boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
begin
  update public.history_entries set closed_at = now()
   where entity_type = p_type and entity_id = p_id and kind = 'changed' and closed_at is null
     and (actor_id is distinct from v_actor or at < now() - interval '30 minutes' or auto is distinct from p_auto);
  insert into public.history_entries (company_id, entity_type, entity_id, kind, money, actor_type, actor_id, auto)
  values (p_company, p_type, p_id, 'changed', p_money, case when v_actor is null then 'system' else 'user' end, v_actor, p_auto)
  on conflict do nothing;
  select id into v_id from public.history_entries
   where entity_type = p_type and entity_id = p_id and kind = 'changed' and money = p_money and closed_at is null
     and actor_id is not distinct from v_actor
     for update;
  return v_id;
end;
$$;

-- {"field": {"o", "n"}} joins the open row: the first «was» stays, the last «is» wins; back to what it was — the field goes, no field — no row.
create function app.history_add(p_company uuid, p_type text, p_id uuid, p_changes jsonb, p_money boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_all jsonb;
  f text;
  c jsonb;
begin
  if p_changes = '{}'::jsonb then return; end if;
  v_id := app.history_open(p_company, p_type, p_id, p_money, false);
  if v_id is null then return; end if;
  select h.changes into v_all from public.history_entries h where h.id = v_id;
  for f, c in select * from jsonb_each(p_changes) loop
    if v_all ? f and c <> '{}'::jsonb then c := jsonb_build_object('o', v_all -> f -> 'o', 'n', c -> 'n'); end if;
    if c <> '{}'::jsonb and c -> 'o' = c -> 'n' then v_all := v_all - f; else v_all := v_all || jsonb_build_object(f, c); end if;
  end loop;
  if v_all = '{}'::jsonb then
    delete from public.history_entries where id = v_id;
  else
    update public.history_entries set changes = v_all, at = now() where id = v_id;
  end if;
end;
$$;

-- one value as history keeps it: short, an empty string is nothing
create function app.history_value(p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when p is null or p in ('null'::jsonb, '""'::jsonb) then 'null'::jsonb
              when jsonb_typeof(p) = 'string' and length(p #>> '{}') > 200 then to_jsonb(left(p #>> '{}', 199) || '…')
              else p end;
$$;

-- the address in one line, as the person reads it
create function app.history_address(r jsonb, p_prefix text) returns jsonb language sql immutable set search_path = '' as $$
  select to_jsonb(nullif(concat_ws(', ', nullif(btrim(concat_ws(' ', r ->> (p_prefix || 'line1'), r ->> (p_prefix || 'line2'), r ->> (p_prefix || 'unit'))), ''),
                                   nullif(r ->> (p_prefix || 'city'), ''),
                                   nullif(btrim(concat_ws(' ', r ->> (p_prefix || 'state'), r ->> (p_prefix || 'zip'))), '')), ''));
$$;

-- A record was changed: only the fields of the list (a new column never gets here by itself). Arguments: the kind of the record, its fields,
-- its sums. «address» and «access» are made here. The history never stops the save: an error is left out of it.
create function app.tg_history_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := to_jsonb(old);
  n jsonb := to_jsonb(new);
  v_plain jsonb := '{}';
  v_money jsonb := '{}';
  f text;
begin
  -- two clients become one: the rows move, nobody changed them
  if coalesce(current_setting('app.merging_customer', true), '') <> '' then return null; end if;
  begin
    if tg_argv[0] = 'customer' then
      o := o || jsonb_build_object('address', app.history_address(o, 'billing_address_'));
      n := n || jsonb_build_object('address', app.history_address(n, 'billing_address_'));
      -- «do not service» is told by its own row, with the reason (t92_customer_dns_trace)
      if 'do_not_service' in (o ->> 'status', n ->> 'status') then n := n || jsonb_build_object('status', o -> 'status'); end if;
    elsif tg_argv[0] = 'property' then
      o := o || jsonb_build_object('address', app.history_address(o, 'address_'));
      n := n || jsonb_build_object('address', app.history_address(n, 'address_'));
      -- a gate code is never written down, only that it changed
      if coalesce(o ->> 'access_notes', '') <> coalesce(n ->> 'access_notes', '') then v_plain := '{"access": {}}'; end if;
    end if;
    foreach f in array string_to_array(tg_argv[1], ',') loop
      if app.history_value(o -> f) <> app.history_value(n -> f) then
        v_plain := v_plain || jsonb_build_object(f, jsonb_build_object('o', app.history_value(o -> f), 'n', app.history_value(n -> f)));
      end if;
    end loop;
    if tg_nargs > 2 then
      foreach f in array string_to_array(tg_argv[2], ',') loop
        if app.history_value(o -> f) <> app.history_value(n -> f) then
          v_money := v_money || jsonb_build_object(f, jsonb_build_object('o', app.history_value(o -> f), 'n', app.history_value(n -> f)));
        end if;
      end loop;
    end if;
    perform app.history_add(new.company_id, tg_argv[0], new.id, v_plain, false);
    perform app.history_add(new.company_id, tg_argv[0], new.id, v_money, true);
  exception when others then
    raise warning 'history_entries: % % not written (%)', tg_argv[0], new.id, sqlstate;
  end;
  return null;
end;
$$;

create trigger t98_history after update on public.customers for each row when (old.* is distinct from new.*)
  execute function app.tg_history_changed('customer', 'display_name,company_name,address,status,lead_source_id');
create trigger t98_history after update on public.leads for each row when (old.* is distinct from new.*)
  execute function app.tg_history_changed('lead', 'contact_name,phone,email,address_text,source_id,service_category_id');
create trigger t98_history after update on public.properties for each row when (old.* is distinct from new.*)
  execute function app.tg_history_changed('property', 'label,address');
create trigger t98_history after update on public.jobs for each row when (old.* is distinct from new.*)
  execute function app.tg_history_changed('job', 'title,description,property_id,service_category_id');
create trigger t98_history after update on public.visits for each row when (old.* is distinct from new.*)
  execute function app.tg_history_changed('visit', 'starts_at,ends_at,all_day');
create trigger t98_history after update on public.invoices for each row when (old.* is distinct from new.*)
  execute function app.tg_history_changed('invoice', 'title,due_date', 'total_cents');

-- The client's people: told on the client. The main person's name is the client's own name when they are the same words; the main phone is kept
-- in two places (contacts.phone and contact_phones) — the same key, so one line.
create function app.tg_history_contact()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c record;
  v jsonb := '{}';
  v_name text;
  v_key text;
  v_old text;
  v_new text;
begin
  if coalesce(current_setting('app.merging_customer', true), '') <> '' then return null; end if;
  begin
    if tg_table_name = 'contacts' then
      if new.customer_id is null or new.deleted_at is not null or old.deleted_at is not null or old.customer_id is distinct from new.customer_id then return null; end if;
      if old.name is distinct from new.name then
        select cu.display_name into v_name from public.customers cu where cu.id = new.customer_id;
        v := v || jsonb_build_object(case when v_name in (old.name, new.name) then 'display_name' else 'contact_name' end,
                                     jsonb_build_object('o', app.history_value(to_jsonb(old.name)), 'n', app.history_value(to_jsonb(new.name))));
      end if;
      if coalesce(old.phone, '') <> coalesce(new.phone, '') then
        v := v || jsonb_build_object(case when new.is_primary then 'phone' else 'phone:' || new.id end,
                                     jsonb_build_object('o', app.history_value(to_jsonb(old.phone)), 'n', app.history_value(to_jsonb(new.phone))));
      end if;
      if coalesce(old.email, '') <> coalesce(new.email, '') then
        v := v || jsonb_build_object(case when new.is_primary then 'email' else 'email:' || new.id end,
                                     jsonb_build_object('o', app.history_value(to_jsonb(old.email)), 'n', app.history_value(to_jsonb(new.email))));
      end if;
      perform app.history_add(new.company_id, 'customer', new.customer_id, v, false);
      return null;
    end if;
    select k.customer_id, k.is_primary, k.created_at, k.deleted_at into c from public.contacts k where k.id = new.contact_id;
    -- a person just added comes with the numbers: «client added» says it
    if c.customer_id is null or c.deleted_at is not null or c.created_at > now() - interval '5 minutes' then return null; end if;
    if tg_table_name = 'contact_phones' then
      v_key := 'phone'; v_new := new.number; if tg_op = 'UPDATE' then v_old := case when old.deleted_at is null then old.number end; end if;
    else
      v_key := 'email'; v_new := new.address; if tg_op = 'UPDATE' then v_old := case when old.deleted_at is null then old.address end; end if;
    end if;
    if new.deleted_at is not null then v_new := null; end if;
    if coalesce(v_old, '') = coalesce(v_new, '') then return null; end if;
    if not (c.is_primary and new.is_primary and v_old is not null and v_new is not null) then v_key := v_key || ':' || new.id; end if;
    perform app.history_add(new.company_id, 'customer', c.customer_id,
      jsonb_build_object(v_key, jsonb_build_object('o', app.history_value(to_jsonb(v_old)), 'n', app.history_value(to_jsonb(v_new)))), false);
  exception when others then
    raise warning 'history_entries: contact % not written (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;
create trigger t98_history after update on public.contacts for each row when (old.* is distinct from new.*) execute function app.tg_history_contact();
create trigger t98_history after insert or update on public.contact_phones for each row execute function app.tg_history_contact();
create trigger t98_history after insert or update on public.contact_emails for each row execute function app.tg_history_contact();

-- 3. The estimate --------------------------------------------------------------------------------------------------------------
-- It is saved every 2 seconds, its lines are deleted and put back. So «was» is taken before the first write of the transaction, «is» — at its
-- end (a deferred trigger on the entry itself), and 300 saves of one person are one row.
create function app.history_estimate_now(p_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', app.history_value(to_jsonb(e.title)), 'customer_id', to_jsonb(e.customer_id), 'property_id', to_jsonb(e.property_id),
                            -- the words, the quantities, the pages: that they changed, not what (the versions — #2384)
                            'content', to_jsonb((select md5((v.calc_inputs - 'savedOn')::text) from public.estimate_versions v where v.id = e.current_version_id)),
                            'items', to_jsonb((select count(*) from public.estimate_line_items l join public.estimate_options o on o.id = l.option_id
                                                where o.version_id = e.current_version_id)),
                            'total_cents', app.history_value((select v.totals -> 'total' from public.estimate_versions v where v.id = e.current_version_id)))
    from public.estimates e where e.id = p_id;
$$;

create function app.tg_history_estimate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  e record;
  v_auto boolean := false;
  v_now jsonb;
  v_plain uuid;
  v_money uuid;
begin
  if coalesce(current_setting('app.merging_customer', true), '') <> '' then return new; end if;
  begin
    if tg_table_name = 'estimates' then
      select x.id, x.company_id, x.current_version_id into e from public.estimates x where x.id = new.id;
    else
      select x.id, x.company_id, x.current_version_id into e from public.estimates x where x.id = new.estimate_id;
      v_auto := coalesce(new.calc_inputs #>> '{savedOn,auto}', '') = 'true';
    end if;
    -- the first save makes the estimate, it changes nothing; sending and signing write the version too, they have their own rows
    if e.current_version_id is null or current_setting('app.signing_estimate', true) = e.id::text
       or not exists (select 1 from public.estimate_versions v where v.id = e.current_version_id and v.totals is not null) then
      return new;
    end if;
    -- «was» is taken already in this transaction (the title comes right after the version); cleared when it is counted or sent
    if current_setting('app.history_counting', true) = e.id::text then return new; end if;
    perform set_config('app.history_counting', e.id::text, true);
    v_now := app.history_estimate_now(e.id);
    v_plain := app.history_open(e.company_id, 'estimate', e.id, false, v_auto);
    v_money := app.history_open(e.company_id, 'estimate', e.id, true, v_auto);
    -- «was» of a field is kept from the first change of the row
    update public.history_entries h set pending = true,
           changes = (select coalesce(jsonb_object_agg(k.key, jsonb_build_object('o', coalesce(h.changes -> k.key -> 'o', k.value), 'n', k.value)), '{}')
                        from jsonb_each(case when h.money then jsonb_build_object('total_cents', v_now -> 'total_cents') else v_now - 'total_cents' end) k)
     where h.id in (v_plain, v_money);
  exception when others then
    raise warning 'history_entries: estimate % not written (%)', new.id, sqlstate;
  end;
  return new;
end;
$$;
create trigger t98_history before insert or update of calc_inputs, totals on public.estimate_versions
  for each row execute function app.tg_history_estimate();
create trigger t98_history before update of title, customer_id, property_id on public.estimates
  for each row when (old.title is distinct from new.title or old.customer_id is distinct from new.customer_id or old.property_id is distinct from new.property_id)
  execute function app.tg_history_estimate();

create function app.tg_history_settle()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_now jsonb;
  v_old jsonb;
  v_all jsonb;
begin
  perform set_config('app.history_counting', '', true);
  begin
    select h.changes into v_old from public.history_entries h where h.id = new.id and h.pending for update;
    if not found then return null; end if;
    v_now := app.history_estimate_now(new.entity_id);
    select coalesce(jsonb_object_agg(k.key, jsonb_build_object('o', k.value -> 'o', 'n', v_now -> k.key)), '{}') into v_all
      from jsonb_each(v_old) k where k.value -> 'o' is distinct from v_now -> k.key;
    if v_all = '{}'::jsonb then
      delete from public.history_entries where id = new.id;
    else
      update public.history_entries set changes = v_all, pending = false,
             at = case when v_all is distinct from (select coalesce(jsonb_object_agg(k.key, k.value), '{}') from jsonb_each(v_old) k where k.value -> 'o' is distinct from k.value -> 'n')
                       then now() else at end
       where id = new.id;
    end if;
  exception when others then
    raise warning 'history_entries: % not counted (%)', new.id, sqlstate;
  end;
  return null;
end;
$$;
create constraint trigger t99_history_settle after insert or update on public.history_entries
  deferrable initially deferred for each row when (new.pending) execute function app.tg_history_settle();

-- sent, signed, declined: what was changed before it stays its own row, above and below it
create function app.tg_history_close()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.history_entries set closed_at = now()
   where entity_type = new.entity_type and entity_id = new.entity_id and kind = 'changed' and closed_at is null;
  perform set_config('app.history_counting', '', true);          -- a change after it, in the same transaction, is a new row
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

-- The same estimate sent again: no status changes, so nothing knew of it. A repeat of the queue after a lost answer is not a sending:
-- at most one in 10 minutes.
create function app.history_resent(p_company uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or exists (select 1 from public.history_entries h where h.company_id = p_company and h.entity_type = 'estimate' and h.entity_id = p_id
                                                         and h.kind = 'resent' and h.at > now() - interval '10 minutes')
     or exists (select 1 from public.status_events s where s.company_id = p_company and s.entity_type = 'estimate' and s.entity_id = p_id
                                                       and s.to_status = 'sent' and s.at > now() - interval '10 minutes') then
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

revoke all on function app.history_open(uuid, text, uuid, boolean, boolean), app.history_add(uuid, text, uuid, jsonb, boolean), app.history_value(jsonb),
  app.history_address(jsonb, text), app.tg_history_changed(), app.tg_history_contact(), app.history_estimate_now(uuid), app.tg_history_estimate(),
  app.tg_history_settle(), app.tg_history_close(), app.tg_history_viewed(), app.history_resent(uuid, uuid), app.tariff_exempt_tables()
  from public, anon, authenticated;
