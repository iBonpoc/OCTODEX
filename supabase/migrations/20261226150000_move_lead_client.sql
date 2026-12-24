-- #4841 PR 1 («Не тот клиент?», class К1): a lead linked to the wrong client goes to another one, to a new one or back to no client — with
-- its draft estimates, planned visits and measurements, in one transaction. Docs: docs/specs/04 §16.
--   * app.lead_client_links — the journal of the links: what the link itself added to the client (ids; of a person who came whole — also a hash salted with his id, to tell an edit). By it the
--     move takes back exactly that. A lead linked before this migration has no journal: nothing is taken from its client («kept»).
--   * public.move_lead_client — rights as the table's own (app.is_staff, as link_lead_to_client). A sent estimate, a started visit, a job or
--     a payment refuse. The client made from this very lead is merged, not left (lead_client_made_here).
--   * what an old phone still writes for the client the lead has left: an estimate and the lead itself are refused (lead_client_changed), a
--     visit and a measurement stay at the lead's place (as t87_visit_follow_property). The chosen client of a draft (#2643) is not touched.
-- Known and accepted: a direct write of the same rows at the same moment may meet the move (40001 / 40P01: the phone sends again); a client
-- the link woke from the archive stays active; the move of a measurement goes on with the Gutters module off.
-- Rule 16: a new table and functions, create or replace of three trigger functions and app.move_lead_people. Rule 18: revokes, then grants.

create table app.lead_client_links (
  id          uuid primary key default public.uuid_generate_v7(),
  company_id  uuid not null,
  lead_id     uuid not null,
  customer_id uuid not null,
  at          timestamptz not null default now(),   -- the link's transaction: the language and the address it made carry the same time
  people      jsonb not null default '[]',          -- app.move_lead_people: one object per person of the lead
  made        boolean not null default false,       -- the client was made for this lead by move_lead_client
  ended_at    timestamptz,                          -- the lead has left this client
  move_id     uuid,                                 -- the move (the queued op) that made it — of a lead that had no client
  end_move_id uuid                                  -- the move that ended it: a repeat of either changes nothing
);
create index lead_client_links_lead_idx on app.lead_client_links (lead_id, at desc);
revoke all on app.lead_client_links from public, anon, authenticated, service_role;
alter table app.lead_client_links enable row level security;
alter table app.lead_client_links force row level security;
create trigger t11_company_id_immutable before update on app.lead_client_links for each row execute function app.tg_company_id_immutable();

/* ---------- keys ---------- */
-- the phones and emails of a person as comparable keys: 'p:' the last 10 digits, 'e:' the lowercase address
create function app.contact_keys(p_contact_id uuid)
returns setof text language sql stable security definer set search_path = '' as $$
  select 'p:' || k from app.contact_phone_keys(p_contact_id) t(k) where k is not null
  union select 'e:' || k from app.contact_email_keys(p_contact_id) t(k) where coalesce(k, '') <> '';
$$;
revoke all on function app.contact_keys(uuid) from public, anon, authenticated;

-- every phone and email that names this lead: its own columns and its people, wherever they are now; p_all — also the deleted ones (a person
-- the link merged into the client's)
create function app.lead_keys(p_lead_id uuid, p_all boolean)
returns setof text language sql stable security definer set search_path = '' as $$
  select 'p:' || k from public.leads l, lateral (values (app.phone_key(l.phone)), (app.phone_key(l.phone2))) v(k) where l.id = p_lead_id and k is not null
  union select 'e:' || lower(trim(l.email)) from public.leads l where l.id = p_lead_id and position('@' in coalesce(l.email, '')) > 1
  union select k from public.contacts c, lateral app.contact_keys(c.id) k where c.lead_id = p_lead_id and (p_all or c.deleted_at is null)
  union select 'p:' || app.phone_key(p.number) from public.contacts c join public.contact_phones p on p.contact_id = c.id
    where p_all and c.lead_id = p_lead_id and app.phone_key(p.number) is not null
  union select 'e:' || lower(trim(e.address)) from public.contacts c join public.contact_emails e on e.contact_id = c.id where p_all and c.lead_id = p_lead_id;
$$;
revoke all on function app.lead_keys(uuid, boolean) from public, anon, authenticated;

-- the person's name, numbers and emails as one hash (salted with his id: personal data are not guessed from it)
create function app.person_sig(p_contact_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select md5(c.id::text || '|' || c.name || '|' || coalesce((select string_agg(k, ',' order by k) from app.contact_keys(c.id) k), '')) from public.contacts c where c.id = p_contact_id;
$$;
revoke all on function app.person_sig(uuid) from public, anon, authenticated;

-- the client and the ones it was merged into, one after another
create function app.merged_chain(p_customer_id uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  with recursive c as (
    select id, merged_into_customer_id, 0 n from public.customers where id = p_customer_id
    union all select x.id, x.merged_into_customer_id, c.n + 1 from c join public.customers x on x.id = c.merged_into_customer_id where c.n < 10)
  select id from c;
$$;
revoke all on function app.merged_chain(uuid) from public, anon, authenticated;

/* ---------- the link writes its journal ---------- */
-- the body of 20261222120000; new: the journal
create or replace function app.move_lead_people(p_lead_id uuid, p_customer_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_was public.contacts;
  v_target uuid;
  v_company uuid;
  v_primary uuid;
  v_now timestamptz := now();
  v_pos int;
  v_phones uuid[];
  v_emails uuid[];
  v_people jsonb := '[]';
begin
  select company_id, primary_contact_id into v_company, v_primary from public.customers where id = p_customer_id;
  if v_company is null then return; end if;
  if v_primary is null then
    select id into v_primary from public.contacts where customer_id = p_customer_id and is_primary and deleted_at is null;
  end if;
  for r in select * from public.contacts where lead_id = p_lead_id and customer_id is null and deleted_at is null
            order by is_primary desc, created_at, id loop
    -- the same person on the client: a shared phone (last 10 digits) or email
    select c.id into v_target
      from public.contacts c
     where c.customer_id = p_customer_id and c.deleted_at is null
       and (exists (select 1 from app.contact_phone_keys(c.id) a(k) join app.contact_phone_keys(r.id) b(k) on a.k = b.k where a.k is not null)
            or exists (select 1 from app.contact_email_keys(c.id) a(k) join app.contact_email_keys(r.id) b(k) on a.k = b.k))
     order by c.is_primary desc, c.created_at
     limit 1;
    if v_target is not null then
      select * into v_was from public.contacts where id = v_target;
      -- a client person known only by its own columns (made by the app before C1) first gets them as rows,
      -- so adding rows does not hide them
      insert into public.contact_phones (company_id, contact_id, number, label, is_primary, position)
      select c.company_id, c.id, trim(c.phone), 'mobile', true, 0 from public.contacts c
       where c.id = v_target and coalesce(trim(c.phone), '') <> ''
         and not exists (select 1 from public.contact_phones p where p.contact_id = c.id and p.deleted_at is null);
      insert into public.contact_emails (company_id, contact_id, address, is_primary, position)
      select c.company_id, c.id, trim(c.email), true, 0 from public.contacts c
       where c.id = v_target and position('@' in coalesce(c.email, '')) > 1
         and not exists (select 1 from public.contact_emails e where e.contact_id = c.id and e.deleted_at is null);
      select coalesce(max(position) + 1, 0) into v_pos from public.contact_phones where contact_id = v_target and deleted_at is null;
      with added as (
        insert into public.contact_phones (company_id, contact_id, number, label, is_primary, position)
        select v_company, v_target, p.number, p.label,
               not exists (select 1 from public.contact_phones x where x.contact_id = v_target and x.is_primary and x.deleted_at is null) and p.is_primary,
               v_pos + p.position
          from public.contact_phones p
         where p.contact_id = r.id and p.deleted_at is null
           and app.phone_key(p.number) is not null
           and app.phone_key(p.number) not in (select k from app.contact_phone_keys(v_target) t(k) where k is not null)
        returning id)
      select coalesce(array_agg(id), '{}') into v_phones from added;
      select coalesce(max(position) + 1, 0) into v_pos from public.contact_emails where contact_id = v_target and deleted_at is null;
      with added as (
        insert into public.contact_emails (company_id, contact_id, address, is_primary, position)
        select v_company, v_target, e.address,
               not exists (select 1 from public.contact_emails x where x.contact_id = v_target and x.is_primary and x.deleted_at is null) and e.is_primary,
               v_pos + e.position
          from public.contact_emails e
         where e.contact_id = r.id and e.deleted_at is null
           and lower(trim(e.address)) not in (select k from app.contact_email_keys(v_target) t(k) where k is not null)
        returning id)
      select coalesce(array_agg(id), '{}') into v_emails from added;
      v_people := v_people || jsonb_build_object('contact', r.id, 'target', v_target, 'primary', r.is_primary, 'role', r.role,
        'phones', to_jsonb(v_phones), 'emails', to_jsonb(v_emails), 'sms', v_was.sms_consent_status);
      -- the person's refusals and language are never lost (TCPA / CAN-SPAM, rule 7): the strict side wins
      update public.contacts t set
        sms_consent_status = case when 'opted_out' in (t.sms_consent_status, r.sms_consent_status) then 'opted_out'
                                  when 'pending_revocation_review' in (t.sms_consent_status, r.sms_consent_status) then 'pending_revocation_review'
                                  when t.sms_consent_status = 'unknown' then r.sms_consent_status else t.sms_consent_status end,
        sms_opted_out_at = least(t.sms_opted_out_at, r.sms_opted_out_at),
        email_unsubscribed_at = least(t.email_unsubscribed_at, r.email_unsubscribed_at)
       where t.id = v_target;
      -- #5062: the request's language — only where none was chosen, «as the company» by hand included
      perform app.fill_contact_language(v_target, r.preferred_language);
      update public.contact_phones set deleted_at = v_now where contact_id = r.id and deleted_at is null;
      update public.contact_emails set deleted_at = v_now where contact_id = r.id and deleted_at is null;
      update public.contacts set deleted_at = v_now, is_primary = false where id = r.id;
    else
      -- the person as he goes: his rows, values (a hash) and language — the move gives back only an unchanged one
      v_people := v_people || jsonb_build_object('contact', r.id, 'target', null, 'primary', r.is_primary, 'role', r.role,
        'sig', app.person_sig(r.id), 'lang', r.preferred_language,
        'phones', (select coalesce(jsonb_agg(p.id), '[]') from public.contact_phones p where p.contact_id = r.id and p.deleted_at is null),
        'emails', (select coalesce(jsonb_agg(e.id), '[]') from public.contact_emails e where e.contact_id = r.id and e.deleted_at is null));
      update public.contacts
         set customer_id = p_customer_id,
             is_primary = (v_primary is null),
             role = case when r.role = 'main' and v_primary is not null then 'other' else r.role end
       where id = r.id;
      if v_primary is null then
        v_primary := r.id;
        update public.customers set primary_contact_id = r.id where id = p_customer_id;
      end if;
    end if;
  end loop;
  insert into app.lead_client_links (company_id, lead_id, customer_id, people) values (v_company, p_lead_id, p_customer_id, v_people);
end;
$$;
revoke all on function app.move_lead_people(uuid, uuid) from public, anon, authenticated;

create or replace function app.tg_lead_people_to_client()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_lang text;
begin
  if new.customer_id is null or (tg_op = 'UPDATE' and old.customer_id is not null) then return null; end if;
  v_lang := app.request_language(new.id);  -- read before the lead's people move
  if tg_op = 'UPDATE' then
    perform app.move_lead_people(new.id, new.customer_id);
  else
    -- a request that came with its client (the intake) has no people of its own; the journal still says when its language came
    insert into app.lead_client_links (company_id, lead_id, customer_id) values (new.company_id, new.id, new.customer_id);
  end if;
  perform app.fill_client_language(new.customer_id, v_lang);
  return null;
end;
$$;
revoke all on function app.tg_lead_people_to_client() from public, anon, authenticated;

/* ---------- two guards let the move through (only a definer that marked its lead) ---------- */
create or replace function app.tg_contact_language_source()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.language_source := null; new.language_source_at := null;
  elsif new.preferred_language is not distinct from old.preferred_language then
    -- not a change of the language: the marks are nobody's to write
    new.language_source := old.language_source; new.language_source_at := old.language_source_at;
  elsif new.preferred_language is null and old.language_source = 'request' and current_user not in ('authenticated', 'anon')
        and coalesce(current_setting('app.moving_lead', true), '') <> '' then
    -- move_lead_client: the request's language leaves with the request — not «as the company» by hand, the next request fills it
    new.language_source := null; new.language_source_at := null;
  elsif new.preferred_language is null then
    -- a lead's person without a language of its own goes by the request — only a client's is «as the company»
    new.language_source := case when new.customer_id is not null then 'company' end;
    new.language_source_at := case when new.customer_id is not null then now() end;
  elsif old.preferred_language is null and old.language_source is null and new.language_source = 'request' then
    new.language_source_at := now();  -- app.fill_contact_language
  else
    new.language_source := null; new.language_source_at := null;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_contact_language_source() from public, anon, authenticated;

create or replace function app.tg_visit_cancel_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.status is distinct from old.status and new.status in ('cancelled', 'no_show'))
     or new.cancel_reason is distinct from old.cancel_reason or new.cancel_reason_text is distinct from old.cancel_reason_text then
    if current_user in ('authenticated', 'anon') or coalesce(current_setting('app.cancelling_visit', true), '') <> new.id::text then
      raise exception 'a visit is cancelled only with public.cancel_visit' using errcode = '42501';
    end if;
  end if;
  if new.customer_notified_at is distinct from old.customer_notified_at
     -- move_lead_client: the new client was not told — the mark only goes away
     and not (new.customer_notified_at is null and current_user not in ('authenticated', 'anon')
              and coalesce(current_setting('app.moving_lead', true), '') = new.lead_id::text)
     and not app.has_role(old.company_id, array['owner', 'admin', 'office']) then
    raise exception 'only the office marks the client as told' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_visit_cancel_guard() from public, anon, authenticated;

/* ---------- the client the lead has left ---------- */
-- true — the lead was at this client (or at one merged into it) and is not now. A member's own company only: no answer about others.
-- (the schema app is not open to the API; before it ever is — narrow this one and lead_place to who sees the lead)
-- p_wait — a new row: wait for a move in flight (the lead for key share, before the row's own foreign key would)
create function app.lead_left(p_lead_id uuid, p_customer_id uuid, p_wait boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  if p_lead_id is null or p_customer_id is null then return false; end if;
  select company_id, customer_id into l from public.leads where id = p_lead_id;
  if not found or not app.is_member(l.company_id) then return false; end if;
  if p_wait then
    select company_id, customer_id into l from public.leads where id = p_lead_id for key share;
  end if;
  return l.customer_id is distinct from p_customer_id
     and exists (select 1 from app.lead_client_links k where k.lead_id = p_lead_id and k.ended_at is not null and p_customer_id in (select app.merged_chain(k.customer_id)));
end;
$$;
revoke all on function app.lead_left(uuid, uuid, boolean) from public, anon;
grant execute on function app.lead_left(uuid, uuid, boolean) to authenticated;

-- the place of a visit / a measurement of a lead: the lead's own when the one written belongs to the client the lead has left, else as written
create function app.lead_place(p_lead_id uuid, p_property_id uuid, p_wait boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_company uuid; v_place uuid;
begin
  select customer_id, company_id into v_customer, v_company from public.properties where id = p_property_id;
  if not found or not app.is_member(v_company) or not app.lead_left(p_lead_id, v_customer, p_wait) then return p_property_id; end if;
  select property_id into v_place from public.leads where id = p_lead_id and company_id = v_company;
  return v_place;
end;
$$;
revoke all on function app.lead_place(uuid, uuid, boolean) from public, anon;
grant execute on function app.lead_place(uuid, uuid, boolean) to authenticated;

-- a person's own writes only: the server's functions (the merge, the signing, the move) know the client they write
create function app.tg_left_client()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_table_name = 'leads' then
    -- also a lead left without a client: «Тот же клиент» links it by link_lead_to_client, not by a direct write
    if new.customer_id is not null and new.customer_id is distinct from old.customer_id
       and app.lead_left(new.id, new.customer_id) then
      raise exception 'the lead went to another client' using errcode = '22023', hint = 'lead_client_changed';
    end if;
  elsif tg_op = 'INSERT' then
    if app.lead_left(new.lead_id, new.customer_id, true) then
      raise exception 'the lead went to another client' using errcode = '22023', hint = 'lead_client_changed';
    end if;
  elsif (new.customer_id is distinct from old.customer_id or new.lead_id is distinct from old.lead_id) and app.lead_left(new.lead_id, new.customer_id) then
    raise exception 'the lead went to another client' using errcode = '22023', hint = 'lead_client_changed';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_left_client() from public, anon, authenticated;
create trigger t02_left_client before update of customer_id on public.leads for each row execute function app.tg_left_client();
create trigger t02_left_client before insert or update of customer_id, lead_id on public.estimates for each row execute function app.tg_left_client();

create function app.tg_left_place()
returns trigger language plpgsql set search_path = '' as $$
declare v_place uuid;
begin
  if current_user not in ('authenticated', 'anon') or new.lead_id is null or new.property_id is null then return new; end if;
  if tg_table_name = 'visits' then
    if new.job_id is not null then return new; end if;
  end if;
  if tg_op = 'UPDATE' and new.property_id is not distinct from old.property_id and new.lead_id is not distinct from old.lead_id then return new; end if;
  v_place := app.lead_place(new.lead_id, new.property_id, tg_op = 'INSERT');
  if v_place is null and tg_table_name = 'visits' then
    raise exception 'the lead went to another client' using errcode = '22023', hint = 'lead_client_changed';
  end if;
  new.property_id := v_place;
  return new;
end;
$$;
revoke all on function app.tg_left_place() from public, anon, authenticated;
create trigger t04a_left_place before insert or update of lead_id, property_id, job_id on public.visits for each row execute function app.tg_left_place();
-- before t04_property_deleted: the address the link made is gone with the move
create trigger t03_left_place before insert or update of lead_id, property_id on public.gutter_measurements for each row execute function app.tg_left_place();

/* ---------- the module's part (Gutters): the core's move only calls it ---------- */
create function app.gutters_lead_measured(p_lead_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gutter_measurements where lead_id = p_lead_id and deleted_at is null);
$$;
create function app.gutters_place_used(p_property_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gutter_measurements where property_id = p_property_id);
$$;
-- the measurements of the lead at the places of the client it leaves (deleted ones too: a restore must not bring the place back)
create function app.gutters_lead_moved(p_lead_id uuid, p_from uuid, p_property_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.gutter_measurements m set property_id = p_property_id
   where m.lead_id = p_lead_id and m.property_id is distinct from p_property_id
     and exists (select 1 from public.properties p where p.id = m.property_id and p.customer_id = p_from);
$$;
revoke all on function app.gutters_lead_measured(uuid) from public, anon, authenticated;
revoke all on function app.gutters_place_used(uuid) from public, anon, authenticated;
revoke all on function app.gutters_lead_moved(uuid, uuid, uuid) from public, anon, authenticated;

/* ---------- the lead's people come back ---------- */
-- After leads.customer_id is empty. Takes from the client p_from only what the link p_link added and nobody changed since; a doubt stays at
-- the client. No journal (linked before this migration): nothing is taken, the lead gets its main person from its own columns.
create function app.return_lead_people(p_lead_id uuid, p_from uuid, p_link uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  l public.leads;
  k app.lead_client_links;
  r public.contacts;
  t public.contacts;
  x jsonb;
  v_id uuid;
  v_all text[];         -- the numbers other leads of this client name: they stay
  v_mine text[];
  v_work boolean;       -- the client has other work: his last person stays
  v_primary uuid;
begin
  select * into l from public.leads where id = p_lead_id;
  select * into k from app.lead_client_links where id = p_link;
  if found then
    select coalesce(array_agg(distinct y), '{}') into v_all from public.leads o, lateral app.lead_keys(o.id, true) y where o.company_id = l.company_id and o.customer_id = p_from and o.id <> l.id;
    v_work := exists (select 1 from public.leads o where o.company_id = l.company_id and o.customer_id = p_from and o.id <> l.id)
      or exists (select 1 from public.estimates e where e.company_id = l.company_id and e.customer_id = p_from and e.lead_id is distinct from l.id)
      or exists (select 1 from public.jobs j where j.company_id = l.company_id and j.customer_id = p_from)
      or exists (select 1 from public.invoices i where i.company_id = l.company_id and i.customer_id = p_from)
      or exists (select 1 from public.payments p where p.company_id = l.company_id and p.customer_id = p_from);
    -- the last link of a person first (two people of the lead in one of the client's)
    for x in select e from jsonb_array_elements(k.people) with ordinality a(e, o) order by o desc loop
      select * into r from public.contacts where id = (x ->> 'contact')::uuid and lead_id = l.id;
      continue when not found;
      if x ->> 'target' is null then
        if r.customer_id = p_from and r.deleted_at is null
           -- nobody has saved him since: the same rows (a save of the people makes new ones), name, numbers and language
           and x ->> 'sig' = app.person_sig(r.id)
           and (select coalesce(array_agg(p.id::text order by p.id::text), '{}') from public.contact_phones p where p.contact_id = r.id and p.deleted_at is null)
               = (select coalesce(array_agg(y order by y), '{}') from jsonb_array_elements_text(x -> 'phones') y)
           and (select coalesce(array_agg(e.id::text order by e.id::text), '{}') from public.contact_emails e where e.contact_id = r.id and e.deleted_at is null)
               = (select coalesce(array_agg(y order by y), '{}') from jsonb_array_elements_text(x -> 'emails') y)
           and (r.preferred_language is not distinct from x ->> 'lang' or (r.language_source = 'request' and r.language_source_at = k.at))
           and not exists (select 1 from app.contact_keys(r.id) y where y = any (v_all))
           and not exists (select 1 from public.properties p where p.company_id = l.company_id and p.customer_id = p_from and p.deleted_at is null and r.id = any (p.contact_ids))
           and not (v_work and not exists (select 1 from public.contacts c where c.customer_id = p_from and c.id <> r.id and c.deleted_at is null)) then
          -- unchanged and nobody else's: the row itself goes back
          update public.customers set primary_contact_id = null where id = p_from and primary_contact_id = r.id;
          update public.contacts set customer_id = null, is_primary = (x ->> 'primary')::boolean, role = x ->> 'role' where id = r.id;
        else
          -- he stays with the client; the lead has a copy as he came (the rows of that moment, not what was written since)
          insert into public.contacts (company_id, lead_id, name, role, is_primary, phone, email, preferred_language, sms_consent_status, sms_opted_out_at, email_unsubscribed_at)
          select l.company_id, l.id, case when (x ->> 'primary')::boolean then coalesce(nullif(trim(l.contact_name), ''), r.name) else r.name end, x ->> 'role', (x ->> 'primary')::boolean,
                 (select p.number from public.contact_phones p where p.contact_id = r.id and p.id::text in (select jsonb_array_elements_text(x -> 'phones')) order by p.is_primary desc, p.position limit 1),
                 (select e.address from public.contact_emails e where e.contact_id = r.id and e.id::text in (select jsonb_array_elements_text(x -> 'emails')) order by e.is_primary desc, e.position limit 1),
                 null, case when r.sms_consent_status = 'opted_in' then 'unknown' else r.sms_consent_status end, r.sms_opted_out_at, r.email_unsubscribed_at
          returning id into v_id;
          insert into public.contact_phones (company_id, contact_id, number, label, is_primary, position)
          select l.company_id, v_id, p.number, p.label, p.is_primary, p.position from public.contact_phones p
           where p.contact_id = r.id and p.id::text in (select jsonb_array_elements_text(x -> 'phones'));
          insert into public.contact_emails (company_id, contact_id, address, is_primary, position)
          select l.company_id, v_id, e.address, e.is_primary, e.position from public.contact_emails e
           where e.contact_id = r.id and e.id::text in (select jsonb_array_elements_text(x -> 'emails'));
        end if;
      elsif r.customer_id is null and r.deleted_at = k.at then
        -- merged into the client's person: the lead's own rows live again
        select * into t from public.contacts where id = (x ->> 'target')::uuid;
        update public.contacts set deleted_at = null, is_primary = (x ->> 'primary')::boolean, role = x ->> 'role',
          -- a refusal the client's person got meanwhile is this number's too (the strict side)
          sms_consent_status = case when 'opted_out' in (sms_consent_status, t.sms_consent_status) then 'opted_out'
                                    when 'pending_revocation_review' in (sms_consent_status, t.sms_consent_status) then 'pending_revocation_review' else sms_consent_status end,
          sms_opted_out_at = least(sms_opted_out_at, t.sms_opted_out_at), email_unsubscribed_at = least(email_unsubscribed_at, t.email_unsubscribed_at)
         where id = r.id;
        update public.contact_phones set deleted_at = null where contact_id = r.id and deleted_at = k.at;
        update public.contact_emails set deleted_at = null where contact_id = r.id and deleted_at = k.at;
        -- what the link added to the client's person: the very rows, untouched, a number of this lead, nobody else's
        select coalesce(array_agg(y), '{}') into v_mine from app.contact_keys(r.id) y;
        update public.contact_phones p set deleted_at = now()
         where p.id::text in (select jsonb_array_elements_text(x -> 'phones')) and p.contact_id = t.id and t.customer_id = p_from and p.deleted_at is null and p.row_version = 1
           and app.phone_key(p.number) is distinct from app.phone_key(t.phone)
           and 'p:' || app.phone_key(p.number) = any (v_mine) and not ('p:' || app.phone_key(p.number) = any (v_all));
        update public.contact_emails e set deleted_at = now()
         where e.id::text in (select jsonb_array_elements_text(x -> 'emails')) and e.contact_id = t.id and t.customer_id = p_from and e.deleted_at is null and e.row_version = 1
           and lower(trim(e.address)) is distinct from lower(trim(t.email))
           and 'e:' || lower(trim(e.address)) = any (v_mine) and not ('e:' || lower(trim(e.address)) = any (v_all));
        -- «yes» to SMS came from the lead's person, not from the client's (a «no» stays at both)
        if x ->> 'sms' = 'unknown' and r.sms_consent_status = 'opted_in' then
          update public.contacts set sms_consent_status = 'unknown' where id = t.id and customer_id = p_from and sms_consent_status = 'opted_in';
        end if;
      end if;
    end loop;
    -- the request's language goes with the request (its mark carries the link's time)
    update public.contacts set preferred_language = null
     where customer_id = p_from and language_source = 'request' and language_source_at = k.at;
    -- the client's main person has gone with the lead: the next one
    if not exists (select 1 from public.contacts where customer_id = p_from and is_primary and deleted_at is null) then
      select id into v_primary from public.contacts where customer_id = p_from and deleted_at is null order by created_at, id limit 1;
      if v_primary is not null then
        update public.contacts set is_primary = true where id = v_primary;
        update public.customers set primary_contact_id = v_primary where id = p_from and primary_contact_id is null;
      end if;
    end if;
  end if;
  -- a main person of the lead in any case: from its own columns (linked before the journal, or came with its client)
  if not exists (select 1 from public.contacts where lead_id = l.id and customer_id is null and deleted_at is null and is_primary) then
    v_id := app.add_lead_main_person(l);
    if v_id is null then
      update public.contacts set is_primary = true
       where id = (select id from public.contacts where lead_id = l.id and customer_id is null and deleted_at is null order by created_at, id limit 1);
    end if;
  end if;
  -- a refusal of SMS or email of a client's person with the same number or email is this number's too, wherever he is after a merge (the
  -- strict side; a «yes» is not handed on)
  for r in select * from public.contacts where lead_id = l.id and customer_id is null and deleted_at is null loop
    update public.contacts n set
      sms_consent_status = case when o.out then 'opted_out' when o.review and n.sms_consent_status <> 'opted_out' then 'pending_revocation_review' else n.sms_consent_status end,
      sms_opted_out_at = least(n.sms_opted_out_at, o.sms_at), email_unsubscribed_at = least(n.email_unsubscribed_at, o.email_at)
      from (select bool_or(c.sms_consent_status = 'opted_out') as out, bool_or(c.sms_consent_status = 'pending_revocation_review') as review,
                   min(c.sms_opted_out_at) as sms_at, min(c.email_unsubscribed_at) as email_at
              from public.contacts c where c.customer_id = p_from and c.deleted_at is null
               and exists (select 1 from app.contact_keys(c.id) y where y in (select app.contact_keys(r.id)))) o
     where n.id = r.id and (o.out or o.review or o.sms_at is not null or o.email_at is not null);
  end loop;
  -- the calls of the lead name its own people only (the client's person stays with the client)
  update public.activities a set contact_id = null
   where a.company_id = l.company_id and a.subject_type = 'lead' and a.subject_id = l.id
     and exists (select 1 from public.contacts c where c.id = a.contact_id and c.customer_id = p_from);
end;
$$;
revoke all on function app.return_lead_people(uuid, uuid, uuid) from public, anon, authenticated;

/* ---------- the move ---------- */
create function public.move_lead_client(
  p_lead_id uuid, p_from_customer_id uuid, p_to_customer_id uuid default null, p_property_id uuid default null,
  p_new_property jsonb default null, p_new_client boolean default false, p_move_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.leads;
  a public.customers;
  b public.customers;
  pr public.properties;
  n jsonb := case when jsonb_typeof(p_new_property) = 'object' then p_new_property else null end;
  v_company uuid;
  v_from uuid := p_from_customer_id;
  v_next uuid;
  v_i int;
  v_est uuid[];
  v_link uuid;
  v_at timestamptz;
  v_made boolean := false;
  v_kept int := 0;
  v_tax boolean := false;
  v_old_place uuid;
  e record;
begin
  -- the rights first, without a lock: one refusal for no lead, another company's and no right
  select * into l from public.leads where id = p_lead_id and deleted_at is null;
  if not found or auth.uid() is null or app.is_staff(l.company_id) is not true then
    raise exception 'lead not found or not allowed' using errcode = '42501';
  end if;
  v_company := l.company_id;
  -- a salesman: only a lead whose estimates are his own deals (as can_edit_estimate), before any answer about them
  if exists (select 1 from public.estimates x where x.lead_id = l.id and x.company_id = v_company and app.sales_foreign_estimate(x.id)) then
    raise exception 'an estimate of this lead is another person''s deal' using errcode = '42501', hint = 'lead_estimate_not_yours';
  end if;
  -- the same move again: done already, whatever has happened to the lead and the clients since
  if p_move_id is not null and exists (select 1 from app.lead_client_links k where k.lead_id = l.id and p_move_id in (k.move_id, k.end_move_id)) then
    return jsonb_build_object('customer_id', l.customer_id, 'property_id', l.property_id, 'repeat', true, 'kept', 0, 'tax', false);
  end if;
  -- the client the phone knew may have been merged since
  for v_i in 1 .. 10 loop
    select merged_into_customer_id into v_next from public.customers where id = v_from and company_id = v_company;
    exit when v_next is null;
    v_from := v_next;
  end loop;
  -- the people of both clients and of the lead: one save at a time (the lock of save_customer_people / update_customer_checked)
  perform pg_advisory_xact_lock(hashtextextended('people:customer:' || c::text, 0)) from (select x c from unnest(array[v_from, p_to_customer_id]) x where x is not null order by x) y;
  perform pg_advisory_xact_lock(hashtextextended('people:lead:' || l.id::text, 0));

  if p_to_customer_id is not null and p_new_client then
    insert into public.customers (id, company_id, display_name, status, lead_source_id)
    values (p_to_customer_id, v_company, left(coalesce(nullif(trim(l.contact_name), ''), '—'), 200), 'prospect', l.source_id)
    on conflict (id) do nothing;
    v_made := found;
  end if;
  -- the clients (against a merge), then the estimates, the lead, its visits, the clients again: the order of the signing and of cancel_visit
  perform 1 from public.customers where id in (v_from, p_to_customer_id) and company_id = v_company order by id for key share;
  if p_to_customer_id is not null then
    select * into b from public.customers where id = p_to_customer_id and company_id = v_company and deleted_at is null;
    if not found then raise exception 'client not found' using errcode = 'P0002'; end if;
    if b.merged_into_customer_id is not null then raise exception 'customer_merged' using errcode = '22023', hint = 'customer_merged'; end if;
  end if;
  select * into a from public.customers where id = v_from and company_id = v_company;
  if a.merged_into_customer_id is not null then
    raise exception 'the client was merged at the same moment' using errcode = '40001';
  end if;
  begin
    -- not waited for: «do not service» holds the client and waits for the estimates
    select coalesce(array_agg(x.id), '{}') into v_est
      from (select id from public.estimates where lead_id = l.id and company_id = v_company order by id for update nowait) x;
  exception when lock_not_available then
    raise exception 'an estimate of the lead is being written' using errcode = '40001';
  end;
  select * into l from public.leads where id = p_lead_id and company_id = v_company and deleted_at is null for update;
  if not found or app.is_staff(v_company) is not true then
    raise exception 'lead not found or not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.estimates x where x.lead_id = l.id and x.company_id = v_company and x.id <> all (v_est)) then
    raise exception 'an estimate of the lead was made at the same moment' using errcode = '40001';
  end if;

  -- the same move again: done already (also when somebody has moved the lead on since)
  if l.customer_id is not distinct from p_to_customer_id
     -- (read again after the wait)
     or (p_move_id is not null and exists (select 1 from app.lead_client_links k where k.lead_id = l.id and p_move_id in (k.move_id, k.end_move_id))) then
    return jsonb_build_object('customer_id', l.customer_id, 'property_id', l.property_id, 'repeat', true, 'kept', 0, 'tax', false);
  end if;
  -- no client at all (its link was refused) and one is chosen: he is linked. Else the lead is not where the person saw it
  if l.customer_id is not null and l.customer_id is distinct from v_from then
    raise exception 'the lead has another client now' using errcode = '22023', hint = 'lead_client_changed';
  end if;
  v_from := l.customer_id;
  if v_from is null then a := null; end if;

  perform 1 from public.visits where lead_id = l.id and company_id = v_company order by id for update;
  perform 1 from public.customers where id in (v_from, p_to_customer_id) order by id for no key update;

  -- the link that brought it to THIS client (a direct write of an old phone changes the client past the journal)
  select k.id, k.at into v_link, v_at from app.lead_client_links k
   where k.lead_id = l.id and k.ended_at is null and v_from in (select app.merged_chain(k.customer_id)) order by k.at desc, k.id desc limit 1;

  if v_from is not null
     -- the client was made from this lead: nothing else at him, nobody but the lead's people, and somebody besides the ones the link brought
     and a.created_at >= l.created_at
     and not exists (select 1 from public.leads o where o.company_id = v_company and o.customer_id = v_from and o.id <> l.id and o.deleted_at is null)
     and not exists (select 1 from public.estimates x where x.company_id = v_company and x.customer_id = v_from and x.lead_id is distinct from l.id)
     and not exists (select 1 from public.jobs j where j.company_id = v_company and j.customer_id = v_from and j.estimate_id is null)
     and not exists (select 1 from public.invoices i where i.company_id = v_company and i.customer_id = v_from and i.job_id is null)
     and not exists (select 1 from public.contacts c where c.customer_id = v_from and c.deleted_at is null and c.lead_id is distinct from l.id
                       and not exists (select 1 from app.contact_keys(c.id) y where y in (select app.lead_keys(l.id, true))))
     and (exists (select 1 from app.lead_client_links k where k.id = v_link and k.made)
          or exists (select 1 from public.contacts c where c.customer_id = v_from and c.deleted_at is null and c.lead_id is distinct from l.id)) then
    raise exception 'the client was made from this lead: merge the two' using errcode = '22023', hint = 'lead_client_made_here';
  end if;

  if l.status = 'won' then raise exception 'the lead is won' using errcode = '22023', hint = 'lead_is_won'; end if;
  if exists (select 1 from public.jobs j where j.company_id = v_company and j.estimate_id = any (v_est))
     or exists (select 1 from public.visits v where v.lead_id = l.id and v.company_id = v_company and v.deleted_at is null and v.job_id is not null)
     or exists (select 1 from public.payments p join public.visits v on v.id = p.visit_id where v.lead_id = l.id and v.company_id = v_company and p.company_id = v_company) then
    raise exception 'the lead has a job' using errcode = '22023', hint = 'lead_has_job';
  end if;
  -- the client has seen it: not a draft, or sent once and edited since; in the Trash too
  if exists (select 1 from public.estimates x where x.id = any (v_est)
               and (x.status <> 'draft' or x.sent_version_id is not null
                    or exists (select 1 from public.estimate_versions v where v.estimate_id = x.id and (v.sent_at is not null or v.locked_at is not null))
                    or exists (select 1 from public.estimate_approvals s where s.estimate_id = x.id))) then
    raise exception 'an estimate of the lead was sent' using errcode = '22023', hint = 'lead_estimate_sent';
  end if;
  if exists (select 1 from public.estimates x where x.id = any (v_est) and x.deleted_at is null
               and x.customer_id is distinct from v_from and x.customer_id is distinct from p_to_customer_id) then
    raise exception 'an estimate of the lead is another client''s' using errcode = '22023', hint = 'lead_estimate_other_client';
  end if;
  if exists (select 1 from public.visits v where v.lead_id = l.id and v.company_id = v_company and v.deleted_at is null
               and (v.status in ('en_route', 'on_site', 'completed') or v.work_started_at is not null)) then
    raise exception 'a visit of the lead has started' using errcode = '22023', hint = 'lead_visit_started';
  end if;
  -- a salesman changes only inspections (tg_visit_sales_guard)
  if app.has_role(v_company, array['sales']) and not app.has_role(v_company, array['owner', 'admin', 'office'])
     and exists (select 1 from public.visits v where v.lead_id = l.id and v.company_id = v_company and v.kind <> 'inspection') then
    raise exception 'a visit of the lead is the office''s' using errcode = '22023', hint = 'lead_visit_office';
  end if;

  if p_to_customer_id is null then
    if exists (select 1 from public.estimates x where x.id = any (v_est) and x.deleted_at is null)
       or exists (select 1 from public.visits v where v.lead_id = l.id and v.company_id = v_company and v.deleted_at is null)
       or app.gutters_lead_measured(l.id) then
      raise exception 'an estimate, a visit or a measurement needs a client' using errcode = '22023', hint = 'lead_unlink_has_work';
    end if;
    if cardinality(v_est) > 0 then
      raise exception 'an estimate in the Trash needs a client' using errcode = '22023', hint = 'lead_unlink_trash';
    end if;
  else
    select * into b from public.customers where id = p_to_customer_id;
    if b.status = 'do_not_service' and (cardinality(v_est) > 0 or exists (
         select 1 from public.visits v where v.lead_id = l.id and v.company_id = v_company and v.deleted_at is null and v.status = 'scheduled')) then
      raise exception 'customer_do_not_service' using errcode = '22023', hint = 'lead_client_no_service';
    end if;
    -- the place: the client's own, or the new one this call makes (as link_lead_to_client)
    if p_property_id is null then raise exception 'a property is required' using errcode = '22023'; end if;
    if n is not null then
      insert into public.properties (id, company_id, customer_id, address_line1, address_city, address_state, address_zip, stories)
      values (p_property_id, v_company, b.id,
              left(coalesce(nullif(trim(regexp_replace(n ->> 'address', '[\r\n\t]+', ' ', 'g')), ''), nullif(trim(regexp_replace(n ->> 'city', '[\r\n\t]+', ' ', 'g')), ''), '—'), 200),
              left(coalesce(nullif(trim(regexp_replace(n ->> 'city', '[\r\n\t]+', ' ', 'g')), ''), '—'), 100),
              coalesce(upper(left(nullif(trim(n ->> 'state'), ''), 2)), 'CA'),
              left(nullif(trim(regexp_replace(n ->> 'zip', '[\r\n\t]+', ' ', 'g')), ''), 20), 1)
      on conflict (id) do nothing;
    end if;
    select * into pr from public.properties where id = p_property_id;
    if not found or pr.company_id <> v_company or pr.customer_id <> b.id or pr.deleted_at is not null then
      raise exception 'property not found' using errcode = 'P0002';
    end if;
  end if;

  perform set_config('app.moving_lead', l.id::text, true);
  v_old_place := l.property_id;
  if v_from is not null then
    update public.leads set customer_id = null, property_id = null where id = l.id;
    perform app.return_lead_people(l.id, v_from, v_link);
    update app.lead_client_links set ended_at = now() where lead_id = l.id and ended_at is null and id is distinct from v_link;
    -- left: what an old phone still writes for this client is known by this row (also of a lead linked before the journal)
    if v_link is not null then
      update app.lead_client_links set ended_at = now(), end_move_id = p_move_id where id = v_link;
    else
      insert into app.lead_client_links (company_id, lead_id, customer_id, ended_at, end_move_id) values (v_company, l.id, v_from, now(), p_move_id);
    end if;
    -- how many numbers and emails of the lead are still at the client (his own, or in doubt): the screen says so
    select count(*) into v_kept from app.lead_keys(l.id, false) y
     where exists (select 1 from public.contacts c, lateral app.contact_keys(c.id) z where c.customer_id = v_from and c.deleted_at is null and z = y);
  end if;

  if p_to_customer_id is not null then
    -- t87: the people and the language go to the client, the visits to the place
    update public.leads set customer_id = b.id, property_id = p_property_id where id = l.id;
    -- (a lead that had no client: the move is known by the new link — nothing has ended)
    update app.lead_client_links set made = v_made, move_id = case when v_from is null then p_move_id end where lead_id = l.id and customer_id = b.id and ended_at is null;
    -- the drafts, the ones in the Trash too; a link prepared for the first client is not the second one's
    for e in select x.id from public.estimates x where x.id = any (v_est) and (x.customer_id = v_from or x.customer_id = b.id) order by x.id loop
      if exists (select 1 from app.estimate_tokens k where k.estimate_id = e.id) then
        perform app.estimate_tokens_revoke(e.id);
        perform set_config('app.signing_estimate', e.id::text, true);
        update public.estimates set link_revoked_at = now() where id = e.id;
        perform set_config('app.signing_estimate', '', true);
      end if;
      update public.estimates set customer_id = b.id, property_id = p_property_id where id = e.id;
    end loop;
    v_tax := v_from is not null and a.tax_exempt is distinct from b.tax_exempt
             and exists (select 1 from public.estimates x where x.id = any (v_est) and x.deleted_at is null);
    -- the removed visits too: a restore must not bring the first client's place back
    update public.visits set property_id = p_property_id where lead_id = l.id and company_id = v_company and deleted_at is not null and job_id is null;
    update public.visits set customer_notified_at = null
     where lead_id = l.id and company_id = v_company and customer_notified_at is not null and status = 'scheduled';
    if v_from is not null then
      update public.files f set customer_id = b.id
       where f.company_id = v_company and f.customer_id = v_from and f.visit_id in (select v.id from public.visits v where v.lead_id = l.id and v.company_id = v_company);
    end if;
    -- chosen by the person: a client from the Archive is a client again (as «Тот же клиент»)
    update public.customers set status = 'active', do_not_service_reason = null where id = b.id and status = 'archived';
  end if;
  if v_from is not null then
    perform app.gutters_lead_moved(l.id, v_from, p_property_id);
    -- the address the link itself made, never touched and used by nothing: it was this lead's
    update public.properties p set deleted_at = now()
     where p.id = v_old_place and p.customer_id = v_from and p.created_at = v_at and p.row_version = 1 and p.deleted_at is null
       and not exists (select 1 from public.leads x where x.company_id = v_company and x.property_id = p.id)
       and not exists (select 1 from public.estimates x where x.company_id = v_company and x.property_id = p.id)
       and not exists (select 1 from public.visits x where x.company_id = v_company and x.property_id = p.id)
       and not exists (select 1 from public.jobs x where x.company_id = v_company and x.property_id = p.id)
       and not exists (select 1 from public.property_secrets x where x.property_id = p.id)
       and not app.gutters_place_used(p.id);
  end if;
  -- the history of the lead: ids only (who sees the lead may not see the clients)
  insert into public.activities (company_id, subject_type, subject_id, kind, actor_id, meta)
  values (v_company, 'lead', l.id, 'edited', auth.uid(),
          jsonb_strip_nulls(jsonb_build_object('what', 'client', 'from', v_from, 'to', p_to_customer_id, 'kept', nullif(v_kept, 0)::text, 'tax', case when v_tax then '1' end)));
  perform set_config('app.moving_lead', '', true);
  return jsonb_build_object('customer_id', p_to_customer_id, 'property_id', case when p_to_customer_id is not null then p_property_id end, 'repeat', false, 'kept', v_kept, 'tax', v_tax);
end;
$$;
revoke all on function public.move_lead_client(uuid, uuid, uuid, uuid, jsonb, boolean, uuid) from public, anon;
grant execute on function public.move_lead_client(uuid, uuid, uuid, uuid, jsonb, boolean, uuid) to authenticated;
