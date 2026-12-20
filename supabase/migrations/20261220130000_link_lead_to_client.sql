-- #4932 (PR-3 of #4841 / #4893, class К1, zone б): a lead of a person who is a client already is linked to that client — on the
-- server, in one transaction, with the rights checked by meaning (PR-1 did it in two table writes: the property, then the lead).
--   * app.lead_existing_client(lead): the company's live, not merged clients with ANY phone or email of the lead's people (the same keys
--     as the phone's findDuplicates: the last 10 digits, the lowercase address; the lead's own columns count too). For functions only.
--   * public.link_lead_to_client(lead, customer, property, new_property, by_hand): who — the office and the director any lead; a salesman
--     only the lead assigned to him (as sales_deal_*); a tech never. The client — of the lead's company, not merged and not deleted;
--     an archived / «do not service» client only by hand (p_by_hand = true: «Это он»). Not by hand (the app's own match) — only a client
--     that lead_existing_client names: no arbitrary client is attached by a «match». A lead that already has ANOTHER client is refused
--     (22023); the same client again — the same answer (a queued op replayed). The property is the client's, or a new one the call makes
--     (p_new_property {address, city, state, zip}; its id is p_property_id, chosen by the phone — a replay finds it, never a second one).
--     One text of refusal for «no lead / no rights / another company».
-- Rule 16: only new functions (the old two-write path of the phone keeps working for older builds). Rule 18: revoke from public, anon,
-- then the explicit grant (the public function); the app function — for nobody (only definer functions call it).

create or replace function app.lead_existing_client(p_lead_id uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  with l as (select * from public.leads where id = p_lead_id and deleted_at is null),
  phones as (
    select app.phone_key(l.phone) k from l
    union select app.phone_key(l.phone2) from l
    union select k from l, public.contacts c, lateral app.contact_phone_keys(c.id) k
      where c.lead_id = l.id and c.customer_id is null and c.deleted_at is null
  ),
  emails as (
    select lower(trim(l.email)) k from l where position('@' in coalesce(l.email, '')) > 1
    union select k from l, public.contacts c, lateral app.contact_email_keys(c.id) k
      where c.lead_id = l.id and c.customer_id is null and c.deleted_at is null
  )
  select distinct cu.id
    from l
    join public.customers cu on cu.company_id = l.company_id and cu.deleted_at is null and cu.merged_into_customer_id is null
   where exists (
           select 1 from public.contacts cc, lateral app.contact_phone_keys(cc.id) pk
            where cc.customer_id = cu.id and cc.deleted_at is null and pk is not null and pk in (select k from phones where k is not null))
      or exists (
           select 1 from public.contacts cc, lateral app.contact_email_keys(cc.id) ek
            where cc.customer_id = cu.id and cc.deleted_at is null and ek is not null and ek in (select k from emails where k is not null));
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
  select * into l from public.leads where id = p_lead_id and deleted_at is null for update;
  -- one refusal for a lead that is not there, another company's, a tech's and a salesman's on another's lead (nothing about which)
  if not found or auth.uid() is null
     or not (app.has_role(l.company_id, array['owner', 'admin', 'office'])
             or (app.has_role(l.company_id, array['sales']) and l.assigned_to = auth.uid())) then
    raise exception 'lead not found or not allowed' using errcode = '42501';
  end if;
  select * into c from public.customers where id = p_customer_id and company_id = l.company_id and deleted_at is null for share;
  if not found then raise exception 'client not found' using errcode = 'P0002'; end if;
  if c.merged_into_customer_id is not null then
    raise exception 'customer_merged' using errcode = '22023', hint = 'customer_merged';
  end if;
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
