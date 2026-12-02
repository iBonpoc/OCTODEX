-- #3623 (находка security-check при сдаче #3170): объект, удалённый (properties.deleted_at), — не «свой» для исполнителя. app.is_property_assignee решала только по
-- выездам; сама политика properties_select и ветка 'property' заметок удаление проверяют, а сметы монтажника
-- (estimates_select / estimates_insert, app.can_read_estimate, tech_link), замеры Gutters
-- (gutter_measurements: чтение и смена объекта) и смета на объекте (20261117690000) — нет. Сегодняшние пути объект с
-- живым выездом не удаляют (склейка объекты переносит, отмена импорта не трогает карточки с выездами, корзина клиента
-- не пускает при живых работах) — это защита в глубину: будущий серверный путь не откроет монтажнику сметы и замеры
-- удалённого объекта.
-- Восстановили — снова его (функция ничего не хранит). Своя смета монтажника (created_by) видна по-прежнему.
-- Удалённый клиент при живом объекте здесь НЕ проверяется — нарочно: #597 (T175 №3) — карточку убрала отмена импорта,
-- дом жив, офлайн-задача монтажника по дому принимается (ложится убранной), а не 42501. Корзина клиента и так удаляет
-- его объекты (app.trash_note_row), а склейка переносит их на оставшегося клиента.
-- Правило 16: тело функции, подпись та же. Правило 18: права те же (authenticated — зовут политики RLS).
create or replace function app.is_property_assignee(p_property_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.properties p where p.id = p_property_id and p.deleted_at is null)
     and exists (
    select 1 from public.visits v
     where v.property_id = p_property_id and v.deleted_at is null
       and app.tech_visit_counts(v.id)
  );
$$;
revoke all on function app.is_property_assignee(uuid) from public, anon;
grant execute on function app.is_property_assignee(uuid) to authenticated;
