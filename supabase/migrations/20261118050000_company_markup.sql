-- #2437 part А (К1): the company's markup on bought materials, by default 15 %.
-- The founder, 13.12.2026: 15 % on everything bought (materials), one for every kind of work, gutters too; changed in the
-- settings and on any item's card; never on labor, services or subcontract; the client never sees our cost or markup.
--
-- * public.company_cost_settings (company_id, material_markup_bps): the company's number. Not in companies.estimate_settings:
--   every member reads that column, and a member who does not see our costs (sales, tech) could count a cost back from a
--   price and the markup. Here the same rights as catalog_item_costs: read — who sees our costs; write — owner / admin.
--   No row = 1500 (app.company_material_markup_bps): no backfill, nothing moves for a company until it changes the number.
-- * catalog_item_costs.markup_from_company boolean default false: «the markup is the company's». Not markup_bps null — null
--   already means «no markup» (app.item_price_cents coalesces it to 0). An old row and an old build: «its own markup», as
--   before (rule 16).
-- * markup_bps stays the markup IN FORCE: for a row «as the company» the server writes the company's number into it (t14).
--   So the one formula (app.item_price_millicents in t31 / t32, the drift check, the price groups) is not touched, an old
--   build reads the true markup and counts the same price, and the markup's history (t97) sees every change.
-- * t14 (before insert / update of catalog_item_costs): «as the company» → markup_bps := the company's number. A writer
--   that keeps the flag but sends another number (an old build editing the markup on the card, a price group's spread of
--   its own markup) chose its own markup: the flag goes off.
-- * t32 of company_cost_settings (after the number changes): markup_bps of every row «as the company» → the new number;
--   t32 / t31 of the catalog then count the price, t97 writes the history (source «manual»: a person changed the number,
--   catalog_price_history.by is that person). Typed lines and sent estimates keep their own prices (a line copies the
--   price when it is added; a sent version is locked) — nothing of them is counted again.
-- * public.catalog_set_markup_from_company(items, on, markup): «as the company» on or off for N materials in one step
--   (the card, and «apply 15 % to N materials without a markup» with its undo — the store). Labor and services: never.
-- Rights (rule 18): the new functions revoked from public and anon; only the RPC is granted to authenticated.
-- rule16: step 1 — a new table, a new column with a default, new triggers and functions; nothing renamed or dropped.
-- Tests: supabase/tests/core_rls.sql T650–T665; packages/estimating-engine/test/companyMarkup.test.ts.

-- ---- the company's number ---------------------------------------------------------------------------------------------
create table if not exists public.company_cost_settings (
  company_id          uuid primary key references public.companies (id),
  material_markup_bps int not null default 1500 check (material_markup_bps between 0 and 100000),
  updated_at          timestamptz not null default now(),
  updated_by          uuid default auth.uid()
);
revoke all on public.company_cost_settings from anon, authenticated;
create trigger t10_stamp before insert or update on public.company_cost_settings
  for each row execute function app.tg_item_costs_stamp();
create trigger t11_company_id_immutable before update on public.company_cost_settings
  for each row execute function app.tg_company_id_immutable();
alter table public.company_cost_settings enable row level security;
alter table public.company_cost_settings force row level security;
create policy company_cost_settings_select on public.company_cost_settings for select to authenticated
  using (app.can_view_costs(company_id));
create policy company_cost_settings_insert on public.company_cost_settings for insert to authenticated
  with check (app.can_view_costs(company_id) and app.has_role(company_id, array['owner', 'admin']));
create policy company_cost_settings_update on public.company_cost_settings for update to authenticated
  using (app.can_view_costs(company_id) and app.has_role(company_id, array['owner', 'admin']))
  with check (app.can_view_costs(company_id) and app.has_role(company_id, array['owner', 'admin']));
-- an upsert (ON CONFLICT DO UPDATE) sets every column it sends: company_id too (t11 keeps it)
grant select, insert (company_id, material_markup_bps), update (company_id, material_markup_bps)
  on public.company_cost_settings to authenticated;

-- the number in force: the row's, else 1500 (the founder's default). Called by the definer triggers and functions below.
create or replace function app.company_material_markup_bps(p_company uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select s.material_markup_bps from public.company_cost_settings s where s.company_id = p_company), 1500);
$$;
revoke all on function app.company_material_markup_bps(uuid) from public, anon, authenticated;

-- ---- the item's flag --------------------------------------------------------------------------------------------------
alter table public.catalog_item_costs add column if not exists markup_from_company boolean not null default false;
-- written only by the server's functions (catalog_set_markup_from_company); an old build's upsert never names it

-- ---- t14: a row «as the company» carries the company's number ---------------------------------------------------------
create or replace function app.tg_markup_from_company()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_co int;
begin
  if not new.markup_from_company then
    return new;
  end if;
  v_co := app.company_material_markup_bps(new.company_id);
  -- the flag kept, another number sent: the writer chose its own markup (an old build's card, a group's spread)
  if tg_op = 'UPDATE' and old.markup_from_company
     and new.markup_bps is distinct from old.markup_bps and new.markup_bps is distinct from v_co then
    new.markup_from_company := false;
    return new;
  end if;
  new.markup_bps := v_co;
  return new;
end;
$$;
revoke all on function app.tg_markup_from_company() from public, anon, authenticated;
-- t14: after t08–t13 (they fire by name): the tax and the exact cost are settled, the markup is this trigger's
create trigger t14_markup_from_company before insert or update on public.catalog_item_costs
  for each row execute function app.tg_markup_from_company();

-- ---- the number changes: every row «as the company» follows ----------------------------------------------------------
create or replace function app.tg_company_markup_follow()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.material_markup_bps is not distinct from old.material_markup_bps then
    return null;
  end if;
  -- one lock per company, shared with catalog_set_markup_from_company: a material turned «as the company» at the same time
  -- either waits for the new number or is seen by the update below — never left at the old number (security check, п.1)
  perform pg_advisory_xact_lock(hashtextextended('company_markup:' || new.company_id::text, 0));
  -- the items first, in one order (id) — as catalog_set_item_costs and the group price lock them — then their costs
  -- (t32 updates the item): a card saved at the same time waits, never deadlocks
  -- …with their whole price groups (t98 spreads the markup there): the same set catalog_set_group_price locks, so the two
  -- never hold each other's half (code review п.3)
  perform 1 from public.catalog_items i
   where i.company_id = new.company_id and i.deleted_at is null
     and (i.id in (select c.item_id from public.catalog_item_costs c
                    where c.company_id = new.company_id and c.markup_from_company and c.markup_bps is distinct from new.material_markup_bps)
          or app.price_group(i.attributes) in (select app.price_group(x.attributes) from public.catalog_items x
                                                 join public.catalog_item_costs c on c.item_id = x.id and c.company_id = x.company_id
                                                where x.company_id = new.company_id and c.markup_from_company
                                                  and c.markup_bps is distinct from new.material_markup_bps
                                                  and app.price_group(x.attributes) is not null))
   order by i.id for update of i;
  update public.catalog_item_costs c
     set markup_bps = new.material_markup_bps
   where c.company_id = new.company_id and c.markup_from_company
     and c.markup_bps is distinct from new.material_markup_bps;
  return null;
end;
$$;
revoke all on function app.tg_company_markup_follow() from public, anon, authenticated;
create trigger t32_company_markup_follow after insert or update of material_markup_bps on public.company_cost_settings
  for each row execute function app.tg_company_markup_follow();

-- ---- «as the company» on or off for N materials --------------------------------------------------------------------
-- p_on true: the company's number from now on (a material without a cost row gets one: its price follows once it has a
-- cost). p_on false: its own markup p_markup_bps (null = no markup) — the card's «own», the undo of «apply to N».
-- p_only_without_markup (with p_on): only items that still have no markup of their own (null or 0) — «apply to N» queued
-- offline never puts the company's number over a markup someone set meanwhile (code review п.1); the card's «as the
-- company» sends false. The answer: how many items changed. Only materials of one company, who sees our costs and edits
-- the price list.
create or replace function public.catalog_set_markup_from_company(p_item_ids uuid[], p_on boolean, p_markup_bps int default null,
                                                                  p_only_without_markup boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_co  uuid;
  v_n   integer := 0;
begin
  if p_item_ids is null or cardinality(p_item_ids) = 0 or cardinality(p_item_ids) > 5000 or array_position(p_item_ids, null) is not null then
    raise exception 'items: 1 to 5000 ids' using errcode = '22023';
  end if;
  if p_on is null then
    raise exception 'on: true or false' using errcode = '22023';
  end if;
  if p_markup_bps is not null and p_markup_bps not between 0 and 100000 then
    raise exception 'markup: 0 to 100000 bps' using errcode = '22023';
  end if;
  -- rights first, then locks (nothing of another company is ever locked by a refused call)
  select min(i.company_id::text)::uuid into v_co from public.catalog_items i where i.id = any(p_item_ids) and i.deleted_at is null;
  if v_co is null or not app.is_staff(v_co)
     or exists (select 1 from public.catalog_items i where i.id = any(p_item_ids) and i.deleted_at is null and i.company_id <> v_co) then
    raise exception 'catalog item not found' using errcode = 'P0002';
  end if;
  if not app.can_view_costs(v_co) then
    raise exception 'our costs are not this person''s to change' using errcode = '42501', hint = 'no_costs';
  end if;
  -- the company's markup lock first (the same as t32 of company_cost_settings takes): a change of the number at the same
  -- time waits for this call, or this call reads the new number (each statement below sees what that change committed)
  perform pg_advisory_xact_lock(hashtextextended('company_markup:' || v_co::text, 0));
  -- the items and their price groups (the markup spreads to a group, t98), in one order (id)
  perform 1 from public.catalog_items i
   where i.company_id = v_co and i.deleted_at is null
     and (i.id = any(p_item_ids)
          or app.price_group(i.attributes) in (select app.price_group(x.attributes) from public.catalog_items x
                                                where x.id = any(p_item_ids) and x.company_id = v_co and app.price_group(x.attributes) is not null))
   order by i.id for update;
  perform set_config('app.cost_source', 'manual', true);
  if p_on then
    -- markup_bps named in SET (not only t14's): t97 «update of markup_bps» writes the history of 0 → 15 % (code review п.2)
    insert into public.catalog_item_costs as c (item_id, company_id, markup_from_company, markup_bps, updated_by)
    select i.id, v_co, true, app.company_material_markup_bps(v_co), auth.uid()
      from public.catalog_items i
     where i.id = any(p_item_ids) and i.company_id = v_co and i.deleted_at is null and i.kind = 'material'
     order by i.id
    on conflict (item_id) do update
      set markup_from_company = true, markup_bps = excluded.markup_bps, updated_at = now(), updated_by = auth.uid()
      where not c.markup_from_company and (not coalesce(p_only_without_markup, false) or coalesce(c.markup_bps, 0) = 0);
  else
    update public.catalog_item_costs c
       set markup_from_company = false, markup_bps = p_markup_bps, updated_at = now(), updated_by = auth.uid()
      from public.catalog_items i
     where c.item_id = i.id and c.company_id = v_co and i.id = any(p_item_ids) and i.deleted_at is null and i.kind = 'material'
       and (c.markup_from_company or c.markup_bps is distinct from p_markup_bps);
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.catalog_set_markup_from_company(uuid[], boolean, int, boolean) from public, anon;
grant execute on function public.catalog_set_markup_from_company(uuid[], boolean, int, boolean) to authenticated;
