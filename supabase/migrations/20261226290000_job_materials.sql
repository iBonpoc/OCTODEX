-- #5318, PR 90-1 (docs/specs/90-stock-in-order.md §3.11, §4.1): what a person decided about a material of a job — «we have N of
-- our own» or «do not order». What the job NEEDS is not kept: the phone counts it from the estimate and the module.
--   job_materials                 one row per job + item + variant (no variant = '' — null would not be unique). Saved by an
--                                 upsert on that key, the last one wins: a repeat, or two phones, never make two rows. Back to
--                                 nothing — deleted_at (no DELETE); the same key saved again brings the row back.
--   purchase_order_lines          + variant_attr, variant_value, pack_size (a snapshot): which variant was ordered and how much was in a
--                                 pack then. Nullable: the lines before have none («check the earlier order», never subtracted
--                                 silently), and an older phone's save does not name the columns, so it does not touch them.
-- Who: owner / admin / office read and write; the tech reads the decisions of the jobs he is on (as their orders —
-- app.can_read_po); sales, subcontractors, other companies — nothing. No money here.
-- Rule 16: a new table and nullable columns only. The checks on purchase_order_lines hold for every line there is (the columns are
-- new and empty), and for an older phone's save, which names none of them.
set lock_timeout = '5s';
create table public.job_materials (
  id                uuid primary key default public.uuid_generate_v7(),
  company_id        uuid not null references public.companies (id),
  job_id            uuid not null,
  item_id           uuid not null,
  variant_attr      text not null default '' check (variant_attr = '' or app.sup_text_ok(variant_attr, 60)),
  -- as the price list keeps its variants (app.variant_skus_ok): «White» and «white» are never two rows
  variant_value     text not null default '' check (variant_value = '' or (variant_value = lower(btrim(variant_value)) and app.sup_text_ok(variant_value, 120))),
  -- our own, in the item's unit
  own_qty           numeric(14, 4) not null default 0 check (own_qty >= 0 and own_qty <= 1000000000),
  -- «do not order»
  skipped           boolean not null default false,
  -- how much the job needed when it was decided (the upper bounds keep NaN out too: it is more than any number)
  need_seen         numeric(14, 4) not null default 0 check (need_seen >= 0 and need_seen <= 1000000000),
  created_at_device timestamptz, synced_at timestamptz, origin_device_id uuid,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  deleted_at timestamptz, row_version bigint not null default 1,
  check ((variant_attr = '') = (variant_value = '')),
  unique (company_id, id),
  unique (company_id, job_id, item_id, variant_attr, variant_value),
  foreign key (company_id, job_id) references public.jobs (company_id, id),
  foreign key (company_id, item_id) references public.catalog_items (company_id, id)
);
create index job_materials_item_idx on public.job_materials (company_id, item_id);  -- the FK; a new table
select app.attach_standard_triggers('public.job_materials');

-- a decision never moves to another job, item or variant (an upsert names its key again: the same values)
create or replace function app.tg_job_material_key()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.id := old.id;
  new.job_id := old.job_id;
  new.item_id := old.item_id;
  new.variant_attr := old.variant_attr;
  new.variant_value := old.variant_value;
  return new;
end;
$$;
revoke all on function app.tg_job_material_key() from public, anon, authenticated;
create trigger t12_keep_key before update on public.job_materials
  for each row execute function app.tg_job_material_key();
-- a company whose plan is not paid: as every table of a company (20261118170000)
create trigger t00_tariff_guard before insert or update or delete on public.job_materials
  for each row execute function app.tg_tariff_guard();

alter table public.job_materials enable row level security;
alter table public.job_materials force row level security;
revoke all on public.job_materials from anon, authenticated;
grant select on public.job_materials to authenticated;
-- the upsert names every column it sends, the key too (t11, t12 keep it)
grant insert (company_id, job_id, item_id, variant_attr, variant_value, own_qty, skipped, need_seen, deleted_at),
      update (company_id, job_id, item_id, variant_attr, variant_value, own_qty, skipped, need_seen, deleted_at)
  on public.job_materials to authenticated;

create policy job_materials_select on public.job_materials for select to authenticated
  using (app.can_read_po(company_id, job_id));
create policy job_materials_insert on public.job_materials for insert to authenticated
  with check (app.has_role(company_id, array['owner', 'admin', 'office']));
create policy job_materials_update on public.job_materials for update to authenticated
  using (app.has_role(company_id, array['owner', 'admin', 'office']))
  with check (app.has_role(company_id, array['owner', 'admin', 'office']));

-- ---- the lines of an order: the variant and the pack as they were ---------------------------------------------------
alter table public.purchase_order_lines
  add column if not exists variant_attr  text constraint purchase_order_lines_variant_attr_check check (app.sup_text_ok(variant_attr, 60)),
  add column if not exists variant_value text constraint purchase_order_lines_variant_value_check check (app.sup_text_ok(variant_value, 120)),
  add column if not exists pack_size     numeric(14, 4) constraint purchase_order_lines_pack_size_check check (pack_size > 0 and pack_size <= 1000000000);
-- a variant is its property and its value, both or none: half of one would be read as «not known» for ever
alter table public.purchase_order_lines
  add constraint purchase_order_lines_variant_pair_check check ((variant_attr is null) = (variant_value is null));
grant insert (variant_attr, variant_value, pack_size), update (variant_attr, variant_value, pack_size)
  on public.purchase_order_lines to authenticated;
