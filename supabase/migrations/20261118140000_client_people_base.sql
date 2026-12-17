-- #795 PR-2 (К1): a client's or a lead's edit made on an older copy never silently writes over another phone's edit.
-- Not row_version: customers.row_version and leads.row_version move with the server's own writes (prospect → active on a
-- send, primary_contact_id on every people save, a lead's status, its last activity) — comparing it would refuse edits
-- nobody overlapped. The phone sends instead the values it edited FROM (compare-and-set, director 17.12.2026):
--   * update_customer_checked(id, set, was): each column it changes must still hold `was` on the server (or already the
--     new value — a repeat after a lost answer). A column another phone changed meanwhile → 40001 row_version_conflict,
--     nothing written. Other columns are not compared: someone else's edit of another field stays, no conflict.
--   * save_customer_people / save_lead_people with p_base: the people list the sheet opened with; the server's list now,
--     in the same canonical form (app.people_canon), must be it (or already the new one).
-- Absent `was` / base (an older build, a client just made on this phone) — as before, no check.
-- rule16: step 1 — the 2-argument save_*_people stay for older builds (their queued ops); a later PR removes them.

-- ---- 1. The canonical form of a people list: what the phone shows (data/people.ts peopleByCustomer), order-free beyond the
--         main person. Name «—» is the server's empty name; role «owner» is «main»; unknown roles / labels are «other»; the
--         primary phone / email first, then the order. A lead's main person is the lead itself (its name and role are the
--         lead's, never the sheet's) — p_lead drops them.
create or replace function app.people_canon(p_people jsonb, p_lead boolean)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(x.v order by x.o <> 1, x.v ->> 'id'), '[]'::jsonb)
  from (
    select o, jsonb_build_object(
      'id', p ->> 'id',
      'name', case when p_lead and o = 1 then null else nullif(nullif(btrim(coalesce(p ->> 'name', '')), ''), '—') end,
      'role', case when p_lead and o = 1 then null
                   -- a lead's other people are never «main» (save_lead_people writes «other»)
                   when p_lead and p ->> 'role' in ('main', 'owner') then 'other'
                   when p ->> 'role' = 'owner' then 'main'
                   when p ->> 'role' in ('main', 'spouse', 'assistant', 'tenant', 'property_manager', 'accountant') then p ->> 'role'
                   else 'other' end,
      'lang', case when p ->> 'language' in ('en', 'es', 'ru') then p ->> 'language' end,
      'phones', (select coalesce(jsonb_agg(jsonb_build_array(btrim(f ->> 'number'),
                          case when f ->> 'label' in ('mobile', 'home', 'work') then f ->> 'label' else 'other' end)
                        order by coalesce((f ->> 'primary')::boolean, false) desc, k), '[]'::jsonb)
                   from jsonb_array_elements(case when jsonb_typeof(p -> 'phones') = 'array' then p -> 'phones' else '[]'::jsonb end) with ordinality a(f, k)
                  where btrim(coalesce(f ->> 'number', '')) <> ''),
      'emails', (select coalesce(jsonb_agg(btrim(f ->> 'address') order by coalesce((f ->> 'primary')::boolean, false) desc, k), '[]'::jsonb)
                   from jsonb_array_elements(case when jsonb_typeof(p -> 'emails') = 'array' then p -> 'emails' else '[]'::jsonb end) with ordinality a(f, k)
                  where btrim(coalesce(f ->> 'address', '')) <> '')
    ) as v
    from jsonb_array_elements(case when jsonb_typeof(p_people) = 'array' then p_people else '[]'::jsonb end) with ordinality e(p, o)
  ) x
$$;
-- called inside the invoker saves below, so the caller needs EXECUTE (schema app is not exposed by PostgREST)
revoke all on function app.people_canon(jsonb, boolean) from public, anon;
grant execute on function app.people_canon(jsonb, boolean) to authenticated;

-- ---- 2. The people of a client (p_customer) or of a lead without a client (p_lead) as they are now, in the phone's shape
--         (data/people.ts peopleByCustomer: the primary person first, a contact without phone rows has its phone column).
--         Security invoker: the caller sees what RLS lets them see (a save of people is staff's — checked before).
create or replace function app.people_now(p_customer uuid, p_lead uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'role', c.role, 'language', c.preferred_language,
      'phones', coalesce(
        (select jsonb_agg(jsonb_build_object('number', ph.number, 'label', ph.label, 'primary', ph.is_primary) order by ph.is_primary desc, ph.position)
           from public.contact_phones ph where ph.contact_id = c.id and ph.deleted_at is null),
        case when c.phone is not null then jsonb_build_array(jsonb_build_object('number', c.phone, 'label', 'mobile', 'primary', true)) else '[]'::jsonb end),
      'emails', coalesce(
        (select jsonb_agg(jsonb_build_object('address', em.address, 'primary', em.is_primary) order by em.is_primary desc, em.position)
           from public.contact_emails em where em.contact_id = c.id and em.deleted_at is null),
        case when c.email is not null then jsonb_build_array(jsonb_build_object('address', c.email, 'primary', true)) else '[]'::jsonb end)
    ) order by c.is_primary desc, c.created_at, c.id), '[]'::jsonb)
  from public.contacts c
  where c.deleted_at is null
    and (case when p_customer is not null then c.customer_id = p_customer else c.lead_id = p_lead and c.customer_id is null end)
$$;
revoke all on function app.people_now(uuid, uuid) from public, anon;
grant execute on function app.people_now(uuid, uuid) to authenticated;

-- ---- 3. All people of a client, checked against the list the sheet opened with ---------------------------------------
create or replace function public.save_customer_people(p_customer_id uuid, p_people jsonb, p_base jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_now jsonb;
  v_company uuid;
  v_merged uuid;
begin
  -- the 2-argument save's own answers first (security-check №2): another company or none — «not found», not a conflict; a
  -- merged card — customer_merged (its own card), never «changed on another phone»
  select company_id, merged_into_customer_id into v_company, v_merged from public.customers where id = p_customer_id;
  if v_company is null then raise exception 'client not found' using errcode = 'P0002'; end if;
  if not app.is_staff(v_company) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_merged is not null then raise exception 'customer_merged' using errcode = '22023', hint = 'customer_merged'; end if;
  if jsonb_array_length(case when jsonb_typeof(p_people) = 'array' then p_people else '[]'::jsonb end) > 50
     or jsonb_array_length(case when jsonb_typeof(p_base) = 'array' then p_base else '[]'::jsonb end) > 50 then
    raise exception 'save_customer_people: too many people' using errcode = '22023';
  end if;
  -- two saves of the same client's people (and update_customer_checked, which writes the main contact) wait for each other:
  -- the check and the write of one are never split by the other. An advisory lock, not «for update» of the client row: that
  -- needs the caller's update right on customers. update_customer_checked takes the same lock first (one order: no deadlock).
  perform pg_advisory_xact_lock(hashtextextended('people:customer:' || p_customer_id::text, 0));
  if p_base is not null then
    v_now := app.people_canon(app.people_now(p_customer_id, null), false);
    if v_now is distinct from app.people_canon(p_base, false) and v_now is distinct from app.people_canon(p_people, false) then
      raise exception 'save_customer_people: the people were changed on another phone' using errcode = '40001', hint = 'row_version_conflict';
    end if;
  end if;
  perform public.save_customer_people(p_customer_id, p_people);
end;
$$;
revoke all on function public.save_customer_people(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_customer_people(uuid, jsonb, jsonb) to authenticated;

-- ---- 4. All people of a lead (no client yet), checked the same way ----------------------------------------------------
create or replace function public.save_lead_people(p_lead_id uuid, p_people jsonb, p_base jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_now jsonb;
  v_company uuid;
  v_customer uuid;
begin
  -- the 2-argument save's own answers first (security-check №2)
  select company_id, customer_id into v_company, v_customer from public.leads where id = p_lead_id and deleted_at is null;
  if v_company is null then raise exception 'lead not found' using errcode = 'P0002'; end if;
  if v_customer is not null then raise exception 'the lead has a client: edit the client''s people' using errcode = '42501'; end if;
  if jsonb_array_length(case when jsonb_typeof(p_people) = 'array' then p_people else '[]'::jsonb end) > 50
     or jsonb_array_length(case when jsonb_typeof(p_base) = 'array' then p_base else '[]'::jsonb end) > 50 then
    raise exception 'save_lead_people: too many people' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('people:lead:' || p_lead_id::text, 0));
  if p_base is not null then
    v_now := app.people_canon(app.people_now(null, p_lead_id), true);
    if v_now is distinct from app.people_canon(p_base, true) and v_now is distinct from app.people_canon(p_people, true) then
      raise exception 'save_lead_people: the people were changed on another phone' using errcode = '40001', hint = 'row_version_conflict';
    end if;
  end if;
  perform public.save_lead_people(p_lead_id, p_people);
end;
$$;
revoke all on function public.save_lead_people(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_lead_people(uuid, jsonb, jsonb) to authenticated;

-- ---- 5. A client's fields, each checked against the value the editor opened with ---------------------------------------
-- p_set / p_was: column → value (text, or JSON boolean for tax_exempt; null — empty). Only the columns below (the client
-- form's — cloud/ops.ts customerCols), plus «phone» / «email» of the main contact; any other key is refused (22023). The
-- write is the caller's own (security invoker): RLS, column grants and the customers triggers apply as to a direct update.
create or replace function public.update_customer_checked(p_customer_id uuid, p_set jsonb, p_was jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  c_cols constant text[] := array['display_name', 'first_name', 'last_name', 'company_name', 'lead_source_id', 'tax_exempt', 'tax_exempt_note',
    'billing_address_line1', 'billing_address_line2', 'billing_address_unit', 'billing_address_city', 'billing_address_state', 'billing_address_zip'];
  v_row jsonb;
  v_company uuid;
  v_primary uuid;
  v_k text;
  v_now text;
  v_sets text[] := '{}';
  v_contact jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p_set) is distinct from 'object' or (p_was is not null and jsonb_typeof(p_was) <> 'object') then
    raise exception 'update_customer_checked: bad arguments' using errcode = '22023';
  end if;
  for v_k in select jsonb_object_keys(p_set) union select jsonb_object_keys(coalesce(p_was, '{}'::jsonb)) loop
    if not (v_k = any (c_cols) or v_k in ('phone', 'email')) then
      raise exception 'update_customer_checked: not a client field' using errcode = '22023';
    end if;
  end loop;
  -- the people saves' lock first, then the row (one order everywhere: the main contact is written below — security-check №1)
  perform pg_advisory_xact_lock(hashtextextended('people:customer:' || p_customer_id::text, 0));
  select to_jsonb(x), x.company_id into v_row, v_company from public.customers x where x.id = p_customer_id for update;
  if v_company is null then raise exception 'client not found' using errcode = 'P0002'; end if;
  select x.id, jsonb_build_object('phone', x.phone, 'email', x.email) into v_primary, v_contact
    from public.contacts x where x.customer_id = p_customer_id and x.is_primary and x.deleted_at is null;
  -- the check: a field this edit changes holds neither the value it was edited from nor the new one → another phone wrote it
  if p_was is not null then
    for v_k in select jsonb_object_keys(p_was) loop
      continue when not p_set ? v_k;
      v_now := case when v_k in ('phone', 'email') then coalesce(v_contact, '{}'::jsonb) ->> v_k else v_row ->> v_k end;
      if v_now is distinct from p_was ->> v_k and v_now is distinct from p_set ->> v_k then
        raise exception 'update_customer_checked: the client was changed on another phone' using errcode = '40001', hint = 'row_version_conflict';
      end if;
    end loop;
  end if;
  -- the write: only the columns named (format %I of a listed name — never a name from the phone as such)
  for v_k in select k from jsonb_object_keys(p_set) k where k = any (c_cols) loop
    v_sets := v_sets || format('%I = ($1 ->> %L)::%s', v_k, v_k,
      case v_k when 'tax_exempt' then 'boolean' when 'lead_source_id' then 'uuid' else 'text' end);
  end loop;
  if array_length(v_sets, 1) > 0 then
    execute format('update public.customers set %s where id = $2', array_to_string(v_sets, ', ')) using p_set, p_customer_id;
  end if;
  -- the main contact's phone / email (as cloud/ops.ts did: its columns; none yet — one is made)
  if p_set ? 'phone' or p_set ? 'email' then
    if v_primary is not null then
      update public.contacts set
        phone = case when p_set ? 'phone' then nullif(p_set ->> 'phone', '') else phone end,
        email = case when p_set ? 'email' then nullif(p_set ->> 'email', '') else email end
       where id = v_primary;
    else
      insert into public.contacts (company_id, customer_id, name, is_primary, phone, email)
      values (v_company, p_customer_id, coalesce(nullif(p_set ->> 'display_name', ''), '—'), true, nullif(p_set ->> 'phone', ''), nullif(p_set ->> 'email', ''));
    end if;
  end if;
end;
$$;
revoke all on function public.update_customer_checked(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.update_customer_checked(uuid, jsonb, jsonb) to authenticated;
