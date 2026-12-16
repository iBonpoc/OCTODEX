-- #4503 (К1, founder 16.12.2026, #4440: «Мастер может добавить и адрес и клиента и в истории видно кто это сделал»):
-- a tech adds a client and an address; the history says who.
--
-- * Adding — only through two server functions, only inserts (stage 0 of #4503, variant Б, agreed by the director 16.12):
--   public.add_customer  — the client, the main person and the first address in one step (what the app's createCustomer
--                          does in four statements, one of them an UPDATE the tech has no right to);
--   public.add_property  — an address of a client the caller sees (the app's property.save is an upsert = ON CONFLICT DO
--                          UPDATE, which would need the right to change addresses).
--   Allowed: owner, admin, office, sales, tech of the company; never a subcontractor. The table policies of insert, update
--   and delete do not change: a tech still changes, archives, tags, merges and deletes nothing (the office does).
-- * Sending the same op again (the offline queue) changes nothing: every id comes from the phone, a row that is there
--   already is read back and must be the caller's own (created_by) in the same company; anything else is refused with the
--   same words as «no right» (no guessing other ids; db rules). A source, a kind, the people of an address are checked
--   before the insert — never a foreign-key or check text with table names back to the app (security-check №3).
-- * The author: customers / contacts / properties already have created_by, set by t10_service_fields from the JWT (never
--   from the app) — nothing new is stored for it; the app reads it for «Клиент добавлен · кто» (#4503 PR а / г).
-- * Seeing: a tech sees, besides the clients and addresses of his own visits (as before), exactly the rows he added AS A
--   TECH through these functions — app.tech_additions, written by them only. Not by created_by alone (security-check №1:
--   an office worker made a tech would keep every client he ever created or imported), and not the other people and
--   addresses of his client (security-check №2: a merge into his client would show him the other card's people).
-- * As every definer write of the core (record_visit_payment, merge_customers), the functions run as the owner, which in
--   Supabase passes force RLS (supabase/README «Открытые вопросы» №7); the caller's rights are checked here, first; each
--   write is read back (security-check №4: a write that silently did nothing is refused, never «done»).
-- * Not taken (security-check №5, in the PR as «не взято»): a phone / email format check and a rate limit — the office
--   path has none either; texts are cut to a length and kept on one line.
-- rule16: a new table, new functions and widened select policies (one step: nothing renamed or dropped).
-- rule18: revoke all … from public, anon (the helpers and the table — from authenticated too), then grant execute.
-- Tests: supabase/tests/core_rls.sql T691–T709; upgrade/20261118080000_tech_adds_clients.{before,after}.sql.

-- 1 ------------------------------------------------------------------------------------------------------------------------
-- what a tech added himself (written only by the functions below; no API access)
create table app.tech_additions (
  entity_id    uuid primary key,          -- a customer, contact or property id (uuid v7 / v4: never shared between tables)
  company_id   uuid not null references public.companies (id),
  entity_type  text not null check (entity_type in ('customer', 'contact', 'property')),
  created_by   uuid not null,
  created_at   timestamptz not null default now()
);
create index tech_additions_company_idx on app.tech_additions (company_id);
alter table app.tech_additions enable row level security;
alter table app.tech_additions force row level security;
revoke all on app.tech_additions from public, anon, authenticated;
create trigger t11_company_id_immutable before update on app.tech_additions
  for each row execute function app.tg_company_id_immutable();

-- 2 ------------------------------------------------------------------------------------------------------------------------
-- is this row one the caller added as a tech of its company (the policies ask it)
create or replace function app.tech_added(p_entity_id uuid, p_company_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from app.tech_additions t
     where t.entity_id = p_entity_id and t.company_id = p_company_id and t.created_by = auth.uid()
  ) and app.has_role(p_company_id, array['tech']);
$$;
revoke all on function app.tech_added(uuid, uuid) from public, anon, authenticated;
grant execute on function app.tech_added(uuid, uuid) to authenticated;

-- seeing what he added (the other branches are as they were: core, 20261105120000_lead_people)
alter policy customers_select on public.customers
  using (app.is_staff(company_id)
         or (app.has_role(company_id, array['tech']) and deleted_at is null
             and (app.is_customer_assignee(id) or app.tech_added(id, company_id))));

alter policy contacts_select on public.contacts
  using (app.is_staff(company_id)
         or (customer_id is not null and app.has_role(company_id, array['tech']) and deleted_at is null
             and (app.is_customer_assignee(customer_id)
                  -- his own person of his own live client (a client in the trash takes its people with it)
                  or (app.tech_added(id, company_id) and app.tech_added(customer_id, company_id)
                      and exists (select 1 from public.customers c where c.id = customer_id and c.deleted_at is null))))
         -- deleted ones too: a soft delete by the lead's own people must stay visible to them (UPDATE checks the new row)
         or (customer_id is null and app.can_see_lead(lead_id)));

alter policy properties_select on public.properties
  using (app.is_staff(company_id)
         or (app.has_role(company_id, array['tech']) and deleted_at is null
             and (app.is_property_assignee(id) or app.tech_added(id, company_id))));

-- 3 ------------------------------------------------------------------------------------------------------------------------
-- a text as one line, cut to a length (db rules: «текст перед записью чистить от \n и резать по длине»); empty — null
create or replace function app.one_line(p_text text, p_max int)
returns text language sql immutable set search_path = '' as $$
  select nullif(left(btrim(regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]+', ' ', 'g')), p_max), '');
$$;
revoke all on function app.one_line(text, int) from public, anon, authenticated;

-- may the caller add an address to this client: the office of its company; a tech — a live client of his visits or his own
create or replace function app.may_add_property(p_customer_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.customers c
     where c.id = p_customer_id and c.deleted_at is null and c.merged_into_customer_id is null
       and (app.is_staff(c.company_id)
            or (app.has_role(c.company_id, array['tech'])
                and (app.is_customer_assignee(c.id) or app.tech_added(c.id, c.company_id))))
  );
$$;
revoke all on function app.may_add_property(uuid) from public, anon, authenticated;

-- a row of the caller, read back: written by THIS call (p_inserted) — a tech's is remembered as his; a repeat — a tech's
-- must be remembered already (security-check, round 2: an office worker made a tech replaying the ids of his old rows
-- would get them «remembered» and see them again); the office's repeat passes (it sees the rows anyway)
create or replace function app.note_tech_addition(p_entity_id uuid, p_company_id uuid, p_type text, p_inserted boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.is_staff(p_company_id) then
    return;
  end if;
  if p_inserted then
    insert into app.tech_additions (entity_id, company_id, entity_type, created_by)
    values (p_entity_id, p_company_id, p_type, auth.uid());
  elsif not exists (select 1 from app.tech_additions t
                     where t.entity_id = p_entity_id and t.company_id = p_company_id and t.created_by = auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end;
$$;
revoke all on function app.note_tech_addition(uuid, uuid, text, boolean) from public, anon, authenticated;

-- an address row of the caller: inserted now, or the same one sent before (a repeat); anything else is refused
create or replace function app.put_property(
  p_property_id uuid, p_company_id uuid, p_customer_id uuid, p_address text, p_unit text, p_city text, p_state text,
  p_zip text, p_label text, p_kind text, p_access_notes text, p_contact_ids uuid[], p_stories int
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v_new uuid;
  r public.properties;
begin
  -- what the table's checks would refuse with their own words: refused here, as «not allowed» / «a bad address»
  if p_kind is not null and p_kind not in ('single_family', 'multi_family', 'commercial', 'hoa_common')
     or coalesce(p_stories, 1) not between 1 and 10 then
    raise exception 'a bad address' using errcode = '22023';
  end if;
  -- the people of the address are live people of this client
  if exists (select 1 from unnest(coalesce(p_contact_ids, '{}')) x(id)
              where not exists (select 1 from public.contacts k
                                 where k.id = x.id and k.customer_id = p_customer_id and k.company_id = p_company_id
                                   and k.deleted_at is null)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- the state as typed; none — the company's (#2065: never a guessed «CA»), as the app's saveProperty
  v_state := coalesce(upper(app.one_line(p_state, 2)),
                      (select upper(app.one_line(co.address_state, 2)) from public.companies co where co.id = p_company_id), '');
  insert into public.properties (id, company_id, customer_id, address_line1, address_unit, address_city, address_state,
                                 address_zip, label, kind, access_notes, contact_ids, stories)
  values (p_property_id, p_company_id, p_customer_id,
          coalesce(app.one_line(p_address, 200), app.one_line(p_city, 120), '—'), app.one_line(p_unit, 40),
          coalesce(app.one_line(p_city, 120), '—'), v_state, app.one_line(p_zip, 10),
          app.one_line(p_label, 80), p_kind, left(nullif(btrim(p_access_notes), ''), 2000), coalesce(p_contact_ids, '{}'),
          coalesce(p_stories, 1))
  on conflict (id) do nothing
  returning id into v_new;
  -- read it back: «do nothing» is silent on another one's id too (db rules); a merge may have moved it to the kept client
  select * into r from public.properties where id = p_property_id;
  if r.id is null or r.company_id <> p_company_id or r.created_by is distinct from auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app.note_tech_addition(p_property_id, p_company_id, 'property', v_new is not null);
end;
$$;
revoke all on function app.put_property(uuid, uuid, uuid, text, text, text, text, text, text, text, text, uuid[], int)
  from public, anon, authenticated;

-- 4 ------------------------------------------------------------------------------------------------------------------------
create or replace function public.add_customer(
  p_customer_id uuid, p_contact_id uuid, p_property_id uuid, p_company_id uuid, p_name text,
  p_phone text default null, p_email text default null, p_source_id uuid default null,
  p_address text default null, p_city text default null, p_state text default null, p_zip text default null,
  p_status text default 'active'
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_name text := app.one_line(p_name, 200);
  v_new uuid;
  c public.customers;
  k public.contacts;
begin
  if v_uid is null or p_customer_id is null or p_contact_id is null or p_company_id is null
     or not app.has_role(p_company_id, array['owner', 'admin', 'office', 'sales', 'tech']) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_name is null then
    raise exception 'a client needs a name' using errcode = '22023';
  end if;
  if coalesce(p_status, 'active') not in ('active', 'prospect') then
    raise exception 'a new client is active or a prospect' using errcode = '22023';
  end if;
  -- the source is one of the company's own (never a foreign-key text back)
  if p_source_id is not null
     and not exists (select 1 from public.lead_sources s where s.id = p_source_id and s.company_id = p_company_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  insert into public.customers (id, company_id, display_name, lead_source_id, status)
  values (p_customer_id, p_company_id, v_name, p_source_id, coalesce(p_status, 'active'))
  on conflict (id) do nothing
  returning id into v_new;
  select * into c from public.customers where id = p_customer_id;
  if c.id is null or c.company_id <> p_company_id or c.created_by is distinct from v_uid then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app.note_tech_addition(p_customer_id, p_company_id, 'customer', v_new is not null);
  -- a repeat of a client put in the trash since (the office): nothing more to do — the op is done, the card stays there
  if c.deleted_at is not null then
    return;
  end if;

  insert into public.contacts (id, company_id, customer_id, name, phone, email, is_primary)
  values (p_contact_id, p_company_id, p_customer_id, v_name, app.one_line(p_phone, 40), app.one_line(p_email, 254),
          not exists (select 1 from public.contacts x where x.customer_id = p_customer_id and x.is_primary and x.deleted_at is null))
  on conflict (id) do nothing
  returning id into v_new;
  select * into k from public.contacts where id = p_contact_id;
  if k.id is null or k.customer_id is distinct from p_customer_id or k.created_by is distinct from v_uid then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app.note_tech_addition(p_contact_id, p_company_id, 'contact', v_new is not null);
  update public.customers set primary_contact_id = p_contact_id where id = p_customer_id and primary_contact_id is null;
  if not exists (select 1 from public.customers where id = p_customer_id and primary_contact_id is not null) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_property_id is not null then
    perform app.put_property(p_property_id, p_company_id, p_customer_id, p_address, null, p_city, p_state, p_zip,
                             null, null, null, '{}', 1);
  end if;
end;
$$;
revoke all on function public.add_customer(uuid, uuid, uuid, uuid, text, text, text, uuid, text, text, text, text, text)
  from public, anon;
grant execute on function public.add_customer(uuid, uuid, uuid, uuid, text, text, text, uuid, text, text, text, text, text)
  to authenticated;

create or replace function public.add_property(
  p_property_id uuid, p_customer_id uuid, p_address text,
  p_unit text default null, p_city text default null, p_state text default null, p_zip text default null,
  p_label text default null, p_kind text default null, p_access_notes text default null,
  p_contact_ids uuid[] default '{}', p_stories int default 1
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
begin
  if auth.uid() is null or p_property_id is null or not app.may_add_property(p_customer_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select company_id into v_company from public.customers where id = p_customer_id;
  perform app.put_property(p_property_id, v_company, p_customer_id, p_address, p_unit, p_city, p_state, p_zip,
                           p_label, p_kind, p_access_notes, p_contact_ids, p_stories);
end;
$$;
revoke all on function public.add_property(uuid, uuid, text, text, text, text, text, text, text, text, uuid[], int)
  from public, anon;
grant execute on function public.add_property(uuid, uuid, text, text, text, text, text, text, text, text, uuid[], int)
  to authenticated;
