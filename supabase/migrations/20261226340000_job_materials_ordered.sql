-- #5318, PR 90-3 (docs/specs/90-stock-in-order.md §4.1): the answer about the earlier orders of a material. An order made before the
-- variant and the pack were kept («check the earlier order») does not say how much of the material it is; its lines may be closed, so the
-- answer is kept with the decision:
--   ordered_qty       how much of this material is in those lines, all together, in the item's unit; 0 — do not count them
--   ordered_line_ids  the lines the answer is about (purchase_order_lines.id): the phone counts it only while they are exactly the unclear
--                     lines of this job — any other id means nothing, so there is no key to the lines
-- Both or none. Nullable: an older phone's save does not name them and does not clear the answer.
-- Who: as the rest of the row (20261226290000). Rule 16: two nullable columns.
set lock_timeout = '5s';
alter table public.job_materials
  add column if not exists ordered_qty numeric(14, 4),
  add column if not exists ordered_line_ids uuid[];
alter table public.job_materials
  -- the upper bound keeps NaN out too: it is more than any number
  add constraint job_materials_ordered_qty_check check (ordered_qty >= 0 and ordered_qty <= 1000000000),
  add constraint job_materials_ordered_lines_check check (cardinality(ordered_line_ids) between 1 and 200 and array_position(ordered_line_ids, null) is null),
  add constraint job_materials_ordered_pair_check check ((ordered_qty is null) = (ordered_line_ids is null));
grant insert (ordered_qty, ordered_line_ids), update (ordered_qty, ordered_line_ids) on public.job_materials to authenticated;
