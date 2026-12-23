-- #5195: a tech measures, adds a client right there («＋ Новый клиент», #4364, #4503) and links his measurement to that address.
-- The address was saved, the link refused: the trigger let a tech link only to a property of his visits. Now also to a live address he
-- added himself, and only for a measurement he made himself. Nothing else changes: who sees what, the office, the server, the lead's rule,
-- the one text of every refusal. The body is the one of 20261107180000 with this one branch.
-- rule16: only the body of one trigger function; no table, column or right is touched, an older phone build works as before
create or replace function app.tg_gutter_measurement_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_lead uuid;
  v_property uuid;
  v_by uuid := auth.uid();
begin
  -- a stranger gets one answer whatever ids he sends: nobody probes whether a property or a lead is another
  -- company's (security-check M2). The server (no JWT) writes as it is.
  if auth.uid() is not null and not (app.is_staff(new.company_id) or app.has_role(new.company_id, array['tech'])) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- one text for every refusal below: nobody learns whether a lead or a property exists
  if new.property_id is not null and not exists (
       select 1 from public.properties p where p.id = new.property_id and p.company_id = new.company_id) then
    raise exception 'this lead or property cannot be linked' using errcode = '42501';
  end if;
  if new.lead_id is not null and not exists (
       select 1 from public.leads l where l.id = new.lead_id and l.company_id = new.company_id) then
    raise exception 'this lead or property cannot be linked' using errcode = '42501';
  end if;
  -- a tech links only to a lead or a property he sees; checked only when the link is set or changed, so a tech who
  -- sees the measurement through his lead still edits it although its property is not of his visits. The queue sends
  -- a full rewrite (insert … on conflict do update): BEFORE INSERT runs first, so compare with the row it rewrites.
  if auth.uid() is not null and not app.is_staff(new.company_id) then
    if tg_op = 'UPDATE' then
      v_lead := old.lead_id; v_property := old.property_id; v_by := old.created_by;
    else
      select m.lead_id, m.property_id, m.created_by into v_lead, v_property, v_by
        from public.gutter_measurements m where m.id = new.id and m.company_id = new.company_id;
      -- no such row: a new one, its author is the caller (t10)
      if not found then v_by := auth.uid(); end if;
    end if;
    if (new.lead_id is not null and new.lead_id is distinct from v_lead and not app.can_see_lead(new.lead_id))
       or (new.property_id is not null and new.property_id is distinct from v_property and not app.is_property_assignee(new.property_id)
           -- #5195: …or the live address he added himself (#4503), of a live client, for his own measurement
           and not (v_by is not distinct from auth.uid() and app.tech_added(new.property_id, new.company_id)
                    and exists (select 1 from public.properties p join public.customers c on c.id = p.customer_id
                                 where p.id = new.property_id and p.deleted_at is null and c.deleted_at is null))) then
      raise exception 'this lead or property cannot be linked' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_gutter_measurement_refs() from public, anon, authenticated;
