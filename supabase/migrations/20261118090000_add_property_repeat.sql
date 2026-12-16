-- #4503 (code review of PR а, №2): a repeat of public.add_property after a lost answer is done, never «refused».
-- The address was inserted, the answer did not reach the phone; meanwhile the office merged its client into another one
-- or put it in the trash. The repeat failed app.may_add_property (merged / deleted client) and the phone showed a «refused»
-- card for an address that is on the server. Now: an address that is already there, written by the caller — for a tech,
-- one remembered as his (app.tech_additions) — is a done repeat: nothing is changed, nothing is checked again. Anything
-- else goes through the same checks as before (another one's id stays «not allowed», T712). add_customer already treats a
-- repeat into the trash so (20261118080000).
-- rule16: the body of one function, its signature and rights the same. rule18: rights restated as they were.
-- Tests: supabase/tests/core_rls.sql T710–T712 (red before: T710 «not allowed»).
create or replace function public.add_property(
  p_property_id uuid, p_customer_id uuid, p_address text,
  p_unit text default null, p_city text default null, p_state text default null, p_zip text default null,
  p_label text default null, p_kind text default null, p_access_notes text default null,
  p_contact_ids uuid[] default '{}', p_stories int default 1
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
begin
  if auth.uid() is null or p_property_id is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- a repeat of the caller's own address (the answer was lost): done as it is, wherever its client is now
  if exists (select 1 from public.properties p
              where p.id = p_property_id and p.created_by = auth.uid()
                and (app.is_staff(p.company_id)
                     or (app.has_role(p.company_id, array['tech'])
                         and exists (select 1 from app.tech_additions t
                                      where t.entity_id = p.id and t.company_id = p.company_id and t.created_by = auth.uid())))) then
    return;
  end if;
  if not app.may_add_property(p_customer_id) then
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
