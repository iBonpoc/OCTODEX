-- #5046 п.5 (К1): a tech adding a client picks the language of its documents — public.add_customer takes it.
--
-- * p_language — one more optional argument, the last one: 'en' / 'es' / 'ru' (what contacts.preferred_language allows), anything
--   else is refused with our own words; null (not picked) — nothing is written, the documents go in the company's language.
-- * The function is dropped and made again, not «create or replace»: a new argument makes a SECOND function beside the old
--   one, and a call with the old 13 arguments fits both («is not unique», PostgREST PGRST203). One function with a default
--   serves the old builds of the app (13 named arguments) and the new ones. One transaction: there is no moment without it.
-- * Written only on the insert of the main person: a repeat of the same op (the offline queue) changes nothing, as before —
--   a language the office set meanwhile stays. The table policies do not change: a tech changes no person (contacts_update).
-- * Everything else in the body is 20261118080000 as it was.
-- rule16: the same name again with one optional argument more; nothing the phones use goes away.
-- rule18: revoke all … from public, anon, then grant execute to authenticated (the drop took the old grants with it).
-- Tests: supabase/tests/core_rls.sql T5046 (and T691–T709: the old calls); upgrade/20261222100000_add_customer_language.after.sql.
drop function public.add_customer(uuid, uuid, uuid, uuid, text, text, text, uuid, text, text, text, text, text);

create function public.add_customer(
  p_customer_id uuid, p_contact_id uuid, p_property_id uuid, p_company_id uuid, p_name text,
  p_phone text default null, p_email text default null, p_source_id uuid default null,
  p_address text default null, p_city text default null, p_state text default null, p_zip text default null,
  p_status text default 'active', p_language text default null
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
  -- the language of the client's documents: one the app has (as contacts_preferred_language_check); none — the company's
  if p_language is not null and p_language not in ('en', 'es', 'ru') then
    raise exception 'a language the documents do not have' using errcode = '22023';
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

  insert into public.contacts (id, company_id, customer_id, name, phone, email, preferred_language, is_primary)
  values (p_contact_id, p_company_id, p_customer_id, v_name, app.one_line(p_phone, 40), app.one_line(p_email, 254), p_language,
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
revoke all on function public.add_customer(uuid, uuid, uuid, uuid, text, text, text, uuid, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.add_customer(uuid, uuid, uuid, uuid, text, text, text, uuid, text, text, text, text, text, text)
  to authenticated;
