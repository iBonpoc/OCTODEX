-- #5318, PR 90-3 (docs/specs/90-stock-in-order.md §4.1).
-- job_materials: the answer about the earlier orders of a material. A line that does not say how much of the material it is (no variant, a
-- «roll» of no known size) may be closed, so the answer is kept with the decision:
--   ordered_qty    how much of this material is in those lines, all together, in the item's unit; 0 — do not count them
--   ordered_basis  what the answer is about: the lines and how much is in each, «id:quantity» sorted, through commas. The phone counts the
--                  answer only while this is exactly what the job's unclear lines are; an id of anything else means nothing (no key to it)
-- Both or none. A record taken out keeps no answer: the material decided about again is asked about again — the trigger, whatever the phone.
-- job_materials.need_order, need_measured, need_by: an approved change order and the drawing say two numbers of the material; which one the job
-- needs a person said — «order» or «measured», about exactly these two (the phone asks again when either is another). All three or none; gone
-- with the record as well.
-- job_materials.skip_qty: «do not order» said when some of the material was ordered already: only so much (the item's unit) is not to be
-- ordered, what is ordered stays needed. `skipped` stays «none of it».
-- A record taken out keeps nothing at all (its own_qty and skipped too): the phone writes only the part a person changed, so an answer given
-- later must not bring back our own that was taken back long ago. The records taken out before this are cleared here.
-- purchase_order_lines.item_unit: the item's own unit when it was ordered (2 boxes of 50 «pc» say nothing about an item counted in «ft» now).
-- An older phone's save names none of them and does not clear them. Who: as the rest of their rows (20261226290000, 20261110090000).
-- Rule 16: nullable columns only; the checks hold for every row there is (the columns are new and empty).
set lock_timeout = '5s';
alter table public.job_materials
  add column if not exists ordered_qty numeric(14, 4),
  add column if not exists ordered_basis text,
  add column if not exists need_order numeric(14, 4),
  add column if not exists need_measured numeric(14, 4),
  add column if not exists need_by text,
  add column if not exists skip_qty numeric(14, 4);
alter table public.job_materials
  add constraint job_materials_skip_qty_check check (skip_qty > 0 and skip_qty <= 1000000000),
  -- the upper bound keeps NaN out too: it is more than any number
  add constraint job_materials_ordered_qty_check check (ordered_qty >= 0 and ordered_qty <= 1000000000),
  add constraint job_materials_ordered_basis_check check (length(ordered_basis) <= 8000
    and ordered_basis ~ '^[0-9a-f-]{36}:[0-9]{1,10}([.][0-9]{1,4})?(,[0-9a-f-]{36}:[0-9]{1,10}([.][0-9]{1,4})?)*$'),
  add constraint job_materials_ordered_pair_check check ((ordered_qty is null) = (ordered_basis is null)),
  add constraint job_materials_need_pick_check check (num_nulls(need_order, need_measured, need_by) in (0, 3)
    and coalesce(need_order between 0 and 1000000000 and need_measured between 0 and 1000000000 and need_by in ('order', 'measured'), true));
grant insert (ordered_qty, ordered_basis, need_order, need_measured, need_by, skip_qty), update (ordered_qty, ordered_basis, need_order, need_measured, need_by, skip_qty) on public.job_materials to authenticated;

create or replace function app.tg_job_material_answer()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null then
    new.ordered_qty := null;
    new.ordered_basis := null;
    new.need_order := null;
    new.need_measured := null;
    new.need_by := null;
    new.skip_qty := null;
    new.own_qty := 0;
    new.skipped := false;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_job_material_answer() from public, anon, authenticated;
create trigger t13_gone_no_answer before insert or update on public.job_materials
  for each row execute function app.tg_job_material_answer();
update public.job_materials set own_qty = 0, skipped = false where deleted_at is not null and (own_qty <> 0 or skipped);

alter table public.purchase_order_lines
  add column if not exists item_unit text constraint purchase_order_lines_item_unit_check check (length(btrim(item_unit)) > 0 and app.sup_text_ok(item_unit, 20));
grant insert (item_unit), update (item_unit) on public.purchase_order_lines to authenticated;
