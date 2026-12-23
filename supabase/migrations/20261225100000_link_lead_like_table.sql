-- #4841 PR-1 (class К1, zone б): the two functions of 20261220130000 put right; no table, no row, no signature changes.
--   * public.link_lead_to_client — the RIGHTS are the table's own: whoever may set leads.customer_id by hand (app.is_staff: owner, admin,
--     office, sales — any lead of the company, assigned or not: leads_update, t12_lead_member_guard, properties_insert) may link it.
--     20261220130000 let a salesman link only the lead assigned to him, narrower than the table (his phone linked, the server refused),
--     while a lead assigned to nobody went through (NULL = auth.uid() is NULL). A tech, a subcontractor, a disabled member, another
--     company — refused as before, with one text. Proved by the T4841 matrix: never wider than a direct write.
--   * the LOCKS — no deadlock with merge_customers (clients, then their leads), with the signing (the lead, then its client) or with another
--     lead of the same client: first the client FOR KEY SHARE (it waits for a merge only), then the lead FOR UPDATE, then the client again
--     FOR NO KEY UPDATE (t87 writes its people and language). The rights and the rows are read again after each wait.
--     Known, as before: a DIRECT update of leads.customer_id against a merge of that client may still deadlock (40P01, the phone sends again).
--     So may a link against cancel_visit / visit_no_show of the lead's visit (the visit, then the lead; t87_visit_follow_property goes the other way).
--   * app.lead_existing_client — the same answer, the company's phones and emails read once instead of once per person (30 s → 0.1 s on
--     6,000 clients). No index: one on app.phone_key would ask EXECUTE of every role that writes the table (CHECKS §9 №47).
-- Rule 16: only create or replace. Rule 18: the revokes and the grant are said again.

create or replace function app.lead_existing_client(p_lead_id uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  with l as materialized (select * from public.leads where id = p_lead_id and deleted_at is null),
  phones as materialized (
    select k from (
      select app.phone_key(l.phone) k from l
      union select app.phone_key(l.phone2) from l
      union select pk from l join public.contacts c on c.company_id = l.company_id and c.lead_id = l.id, lateral app.contact_phone_keys(c.id) pk
        where c.customer_id is null and c.deleted_at is null
    ) x where k is not null
  ),
  emails as materialized (
    select k from (
      select lower(trim(l.email)) k from l where position('@' in coalesce(l.email, '')) > 1
      union select ek from l join public.contacts c on c.company_id = l.company_id and c.lead_id = l.id, lateral app.contact_email_keys(c.id) ek
        where c.customer_id is null and c.deleted_at is null
    ) x where k is not null
  ),
  -- the company's people with one of those phones or emails (the rows and the person's own columns, as contact_phone_keys / contact_email_keys)
  people as (
    select p.contact_id id from l join public.contact_phones p on p.company_id = l.company_id
      where p.deleted_at is null and app.phone_key(p.number) in (select k from phones)
    union select c.id from l join public.contacts c on c.company_id = l.company_id
      where c.deleted_at is null and c.customer_id is not null and app.phone_key(c.phone) in (select k from phones)
    union select e.contact_id from l join public.contact_emails e on e.company_id = l.company_id
      where e.deleted_at is null and lower(trim(e.address)) in (select k from emails)
    union select c.id from l join public.contacts c on c.company_id = l.company_id
      where c.deleted_at is null and c.customer_id is not null and position('@' in coalesce(c.email, '')) > 1 and lower(trim(c.email)) in (select k from emails)
  )
  select distinct cu.id
    from l
    join public.contacts cc on cc.company_id = l.company_id and cc.deleted_at is null and cc.id in (select id from people)
    join public.customers cu on cu.id = cc.customer_id and cu.company_id = l.company_id and cu.deleted_at is null and cu.merged_into_customer_id is null;
$$;
revoke all on function app.lead_existing_client(uuid) from public, anon, authenticated;

create or replace function public.link_lead_to_client(
  p_lead_id uuid, p_customer_id uuid, p_property_id uuid default null, p_new_property jsonb default null, p_by_hand boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.leads;
  c public.customers;
  pr public.properties;
  n jsonb := case when jsonb_typeof(p_new_property) = 'object' then p_new_property else null end;
begin
  -- the lead without a lock and the rights: a stranger holds and waits for nothing. One refusal for a lead that is not there, another
  -- company's, and for whoever may not set a lead's client in the table itself (a tech, a subcontractor, a disabled member)
  select * into l from public.leads where id = p_lead_id and deleted_at is null;
  if not found or auth.uid() is null or app.is_staff(l.company_id) is not true then
    raise exception 'lead not found or not allowed' using errcode = '42501';
  end if;
  -- the client first, against a merge only (it takes the clients for update, then their leads)
  select * into c from public.customers where id = p_customer_id and company_id = l.company_id and deleted_at is null for key share;
  if not found then raise exception 'client not found' using errcode = 'P0002'; end if;
  if c.merged_into_customer_id is not null then
    raise exception 'customer_merged' using errcode = '22023', hint = 'customer_merged';
  end if;
  -- the lead as it is after the wait; the member may have been switched off meanwhile
  select * into l from public.leads where id = p_lead_id and company_id = c.company_id and deleted_at is null for update;
  if not found or app.is_staff(l.company_id) is not true then
    raise exception 'lead not found or not allowed' using errcode = '42501';
  end if;
  -- the client to be written (t87: its people, its language) — after the lead, the order of the signing and of a direct update
  select * into c from public.customers where id = p_customer_id and company_id = l.company_id and deleted_at is null for no key update;
  if not found then raise exception 'client not found' using errcode = 'P0002'; end if;
  -- the same client again: the answer of the first call (a replay of the queued op)
  if l.customer_id is not null and l.customer_id <> c.id then
    raise exception 'the lead has a client already' using errcode = '22023', hint = 'lead_has_client';
  end if;
  if l.customer_id is null then
    -- archived / «do not service»: only by hand («Это он» — the person decided); the app's own match never attaches them
    if c.status in ('archived', 'do_not_service') and not coalesce(p_by_hand, false) then
      raise exception 'client_not_linkable' using errcode = '22023', hint = 'client_not_linkable';
    end if;
    -- not by hand: only a client the lead's own phone or email names — a «match» never attaches an arbitrary client
    if not coalesce(p_by_hand, false) and not exists (select 1 from app.lead_existing_client(l.id) x where x = c.id) then
      raise exception 'client_not_a_match' using errcode = '22023', hint = 'client_not_a_match';
    end if;
  end if;
  -- the property: the client's own, or the new one this call makes (one: a replay finds it by its id)
  if p_property_id is null then raise exception 'a property is required' using errcode = '22023'; end if;
  -- a new property first (insert ... on conflict do nothing: two calls with one id never meet a raw unique violation), then ONE check of
  -- the row the id names: the client's own and live — a foreign id answers as a missing one, with or without p_new_property
  if n is not null then
    insert into public.properties (id, company_id, customer_id, address_line1, address_city, address_state, address_zip, stories)
    values (p_property_id, l.company_id, c.id,
            left(coalesce(nullif(trim(regexp_replace(n ->> 'address', '[\r\n\t]+', ' ', 'g')), ''), nullif(trim(regexp_replace(n ->> 'city', '[\r\n\t]+', ' ', 'g')), ''), '—'), 200),
            left(coalesce(nullif(trim(regexp_replace(n ->> 'city', '[\r\n\t]+', ' ', 'g')), ''), '—'), 100),
            coalesce(upper(left(nullif(trim(n ->> 'state'), ''), 2)), 'CA'),
            left(nullif(trim(regexp_replace(n ->> 'zip', '[\r\n\t]+', ' ', 'g')), ''), 20), 1)
    on conflict (id) do nothing;
  end if;
  select * into pr from public.properties where id = p_property_id;
  if not found or pr.company_id <> l.company_id or pr.customer_id <> c.id or pr.deleted_at is not null then
    raise exception 'property not found' using errcode = 'P0002';
  end if;
  update public.leads set customer_id = c.id, property_id = p_property_id
   where id = l.id and (customer_id is distinct from c.id or property_id is distinct from p_property_id);
  return jsonb_build_object('customer_id', c.id, 'property_id', p_property_id, 'repeat', coalesce(l.customer_id = c.id, false));
end;
$$;
revoke all on function public.link_lead_to_client(uuid, uuid, uuid, jsonb, boolean) from public, anon;
grant execute on function public.link_lead_to_client(uuid, uuid, uuid, jsonb, boolean) to authenticated;
