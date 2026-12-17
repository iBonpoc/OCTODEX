-- #4529, the module Gutters' part (docs/specs/33-gutters-module.md §3): a measurement on a lead that has something drawn is
-- work with the client — the lead moves from «new» to «contacted» through the core's app.lead_work_started (migration
-- 20261118100000). An empty measurement (nothing drawn yet) moves nothing.
--   t60_lead_work_started on gutter_measurement_elements  the first live element of a measurement that has a lead
--   t60_lead_work_started on gutter_measurements          a lead given to a measurement that already has a live element
-- Only from «new»; nothing goes back when an element is removed or the measurement is moved to another lead.
-- Rule 16: new functions and triggers only. Rule 18: revoke from everybody; only the triggers call them.

create or replace function app.tg_gutter_element_lead_work_started()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_lead uuid;
begin
  if new.deleted_at is not null then
    return null;
  end if;
  select m.lead_id into v_lead from public.gutter_measurements m
   where m.id = new.measurement_id and m.company_id = new.company_id and m.deleted_at is null;
  if v_lead is not null then
    perform app.lead_work_started(new.company_id, v_lead, new.created_at, 'measurement');
  end if;
  return null;
end;
$$;
revoke all on function app.tg_gutter_element_lead_work_started() from public, anon, authenticated;

create trigger t60_lead_work_started after insert on public.gutter_measurement_elements
  for each row execute function app.tg_gutter_element_lead_work_started();

create or replace function app.tg_gutter_measurement_lead_work_started()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lead_id is not null and new.deleted_at is null and old.lead_id is distinct from new.lead_id
     and exists (select 1 from public.gutter_measurement_elements e
                  where e.measurement_id = new.id and e.company_id = new.company_id and e.deleted_at is null) then
    perform app.lead_work_started(new.company_id, new.lead_id, now(), 'measurement');
  end if;
  return null;
end;
$$;
revoke all on function app.tg_gutter_measurement_lead_work_started() from public, anon, authenticated;

create trigger t60_lead_work_started after update of lead_id on public.gutter_measurements
  for each row execute function app.tg_gutter_measurement_lead_work_started();
