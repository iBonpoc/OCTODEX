-- #3639 (после #3623, решение смены 17 — вариант (а)): запись монтажника на объекте, удалённом до синхронизации, — не 42501,
-- а отказ 22023 со своим hint property_deleted. 42501 приложение читает как «нет прав» во всей компании
-- (outboxRetry.isAccessDenied) и после MAX_TRIES выбрасывает операцию молча; 22023 — обычный отказ одной операции, и
-- приложение кладёт его в «Не отправлено» с понятным текстом (outboxRejected REJECT_REASONS.property_deleted) — правило 6.
-- Где RLS отказала бы из-за удалённого объекта (app.is_property_assignee, #3623):
--   * estimates — новый черновик монтажника на объекте (estimates_insert требует назначения; своего обхода по created_by нет);
--     перенос черновика на удалённый объект (до t27_estimate_property_assignee — у него свой hint «не назначен»);
--   * gutter_measurements — правка чужого замера (не created_by) на удалённом объекте; свой замер RLS пускает по created_by.
-- Только своя роль приложения (authenticated) и не офис: офис, функции сервера и склейка — как раньше.
-- Правило 16: только добавление (функции, триггеры). Правило 18: функции триггеров — без execute; помощники чтения
-- (security definer, только факт: удалён ли объект, чей замер, какой объект у сметы) — authenticated: их зовут триггеры от его имени.
create or replace function app.property_is_deleted(p_property_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.properties p where p.id = p_property_id and p.deleted_at is not null and app.is_member(p.company_id));
$$;
revoke all on function app.property_is_deleted(uuid) from public, anon;
grant execute on function app.property_is_deleted(uuid) to authenticated;

-- the trigger functions are NOT security definer: current_user must stay the caller's role (as t27, 20261117690000)
create or replace function app.estimate_property_of(p_id uuid)
returns table (property_id uuid) language sql stable security definer set search_path = '' as $$
  select e.property_id from public.estimates e where e.id = p_id and app.is_member(e.company_id);
$$;
revoke all on function app.estimate_property_of(uuid) from public, anon;
grant execute on function app.estimate_property_of(uuid) to authenticated;
create or replace function app.measurement_creator(p_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select m.created_by from public.gutter_measurements m where m.id = p_id and app.is_member(m.company_id);
$$;
revoke all on function app.measurement_creator(uuid) from public, anon;
grant execute on function app.measurement_creator(uuid) to authenticated;

create or replace function app.tg_estimate_property_deleted()
returns trigger language plpgsql set search_path = '' as $$
declare v_old uuid; v_found boolean;
begin
  if current_user <> 'authenticated' or app.is_staff(new.company_id) or new.property_id is null then return new; end if;
  -- an upsert of a row that already exists fires BEFORE INSERT too: only a new row or a new property counts
  if tg_op = 'INSERT' then
    select x.property_id, true into v_old, v_found from app.estimate_property_of(new.id) x;
  else
    v_old := old.property_id; v_found := true;
  end if;
  if coalesce(v_found, false) and v_old is not distinct from new.property_id then return new; end if;
  if app.property_is_deleted(new.property_id) then
    raise exception 'property_deleted: the property was deleted' using errcode = '22023', hint = 'property_deleted';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_estimate_property_deleted() from public, anon, authenticated;
drop trigger if exists t26_estimate_property_deleted on public.estimates;
create trigger t26_estimate_property_deleted before insert or update of property_id on public.estimates
  for each row execute function app.tg_estimate_property_deleted();

create or replace function app.tg_measurement_property_deleted()
returns trigger language plpgsql set search_path = '' as $$
declare v_by uuid;
begin
  if current_user <> 'authenticated' or app.is_staff(new.company_id) or new.property_id is null then return new; end if;
  if not app.property_is_deleted(new.property_id) then return new; end if;
  -- his own measurement: RLS lets it through (created_by); someone else's on a deleted property: say why, not 42501
  v_by := app.measurement_creator(new.id);
  if v_by is not null and v_by is distinct from auth.uid() then
    raise exception 'property_deleted: the property was deleted' using errcode = '22023', hint = 'property_deleted';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_measurement_property_deleted() from public, anon, authenticated;
drop trigger if exists t04_property_deleted on public.gutter_measurements;
create trigger t04_property_deleted before insert or update on public.gutter_measurements
  for each row execute function app.tg_measurement_property_deleted();
