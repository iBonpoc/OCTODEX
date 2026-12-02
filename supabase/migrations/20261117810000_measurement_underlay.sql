-- #3557 (спека 83 §5.2, PR #3621; решение смены 17): подложка-фото под чертежом Gutters — gutter_measurements.underlay.
-- JSON (формат — Gutters №3, apps/mobile/src/modules/gutters/canvas/underlay.ts): {photoId, corners[4][2], paper,
-- landscape?, scale?{a,b,lengthIn}|null, opacity?}. Сервер держит то, без чего данные ломаются: объект, не больше 4 КБ,
-- обязательные photoId / corners (4 точки) / paper из списка; photoId — файл этого же замера и этой же компании (триггер).
-- Геометрию (конечные числа, opacity 0..1) проверяет код чтения приложения — неверная подложка там не рисуется.
-- Правило 16, шаг 1: только добавление, null по умолчанию. Старые телефоны шлют measurement.save полной строкой без поля:
-- upsert PostgREST обновляет только присланные колонки — подложка не обнуляется (тест T492).
-- Права: таблица выдана authenticated целиком (20261107180000:202) — колонка их наследует; новая функция — без execute (правило 18).
alter table public.gutter_measurements add column if not exists underlay jsonb null;
alter table public.gutter_measurements drop constraint if exists gutter_measurements_underlay_check;
alter table public.gutter_measurements add constraint gutter_measurements_underlay_check check (
  underlay is null or (
    jsonb_typeof(underlay) = 'object'
    and octet_length(underlay::text) <= 4096
    and jsonb_typeof(underlay -> 'photoId') = 'string'
    and jsonb_typeof(underlay -> 'corners') = 'array' and jsonb_array_length(underlay -> 'corners') = 4
    and underlay ->> 'paper' in ('letter', 'tabloid', 'archC', 'archD', 'archE', 'a4', 'a3', 'a1')
  )
);

create or replace function app.tg_measurement_underlay_photo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_photo uuid;
begin
  -- not an object / no photoId: the check constraint refuses it (it runs after this trigger)
  if new.underlay is null or jsonb_typeof(new.underlay) <> 'object' or jsonb_typeof(new.underlay -> 'photoId') is distinct from 'string' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.underlay is not distinct from old.underlay then return new; end if;
  begin
    v_photo := (new.underlay ->> 'photoId')::uuid;
  exception when invalid_text_representation then
    raise exception 'underlay_photo: photoId is not an id' using errcode = '22023';
  end;
  if not exists (select 1 from public.files f
                  where f.id = v_photo and f.company_id = new.company_id and f.measurement_id = new.id and f.deleted_at is null) then
    raise exception 'underlay_photo: the photo is not of this measurement' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_measurement_underlay_photo() from public, anon, authenticated;
drop trigger if exists t14_underlay_photo on public.gutter_measurements;
create trigger t14_underlay_photo before insert or update of underlay on public.gutter_measurements
  for each row execute function app.tg_measurement_underlay_photo();
