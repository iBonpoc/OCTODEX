-- #5482 (founder 26.12: «стандартный налог должен стоять во всем приложении 10,25… моя закупочная цена — это себестоимость плюс налог
-- поставщика»): the Gutters materials already made from the supplier's price list (docs/inputs/vgs-pricing-2026-05-18.md, without the tax) get the
-- tax the app gives new ones. The list below is the app's own (apps/mobile: modules/gutters/founderPrices.ts) as of today and never changes with it.
--  А («tax»). The cost is the list's and there is no tax: the builds before wrote 0. It gets its supplier's rate, else 10.25 %.
--  Б («cost»). The app cut the cost when a supplier was picked ($2.12 → $1.92 + 10.25 %: withItemSupplier → atTax since #5181, or «Да» of the
--     question of #1835): the list's cost comes back, the tax stays the supplier's.
-- Only what a person's hand did not touch, PROVED by catalog_cost_history: no cost and no tax but these was ever there, and the markup is the
-- company's or none, and the client's price is the one counted from them (a typed one is kept as the item's own markup, or differs). Where it cannot be told — «skip: …», nothing changes, and
-- supabase/checks/20261226870000_count.sql lists it. That file has the very text of the select here (apps/mobile/test/listPriceTax5482.test.ts).
-- The values before are kept in app.list_price_tax_was; the way back — supabase/checks/20261226870000_rollback.sql.
-- The client's price in the price list follows by t32, as after any change of a cost. No estimate is written here: sent and signed ones are
-- snapshots; a draft is counted again by the app, which says so (#5461); its hand prices stay. Supplier orders: А does not change them (their lines are
-- without the tax); a draft order takes the cost of Б as after any change of a cost.
-- Rule 16: one new table nobody outside the server reads; an older phone reads a cost and a tax as always.
-- rule16: small (tens of items per company; the locks — as in 20261226180000: both tables at once or not at all, so a cost typed at the same
-- moment is seen or waits; not taken in 10 s — the migration fails whole and is run again)
do $$
declare
  v_tax int;
  v_cost int;
begin
  perform set_config('lock_timeout', '5s', true);
  for n in 1..50 loop
    begin
      lock table public.catalog_items, public.catalog_item_costs in share row exclusive mode nowait;
      exit;
    exception when lock_not_available then -- what was taken of the two is given back
      if n = 50 then raise; end if;
      perform pg_sleep(0.2);
    end;
  end loop;

  -- here, after the lock: its key to catalog_items takes the same one
  create table app.list_price_tax_was (
    item_id          uuid primary key references public.catalog_items (id) on delete cascade,
    company_id       uuid not null,
    verdict          text not null,     -- 'tax' | 'cost'
    old_cost         bigint,            -- thousandths of a cent, as catalog_item_costs.unit_cost_millicents
    old_tax_bps      int,
    old_price_cents  bigint,
    new_cost         bigint not null,
    new_tax_bps      int not null,
    at               timestamptz not null default now()
  );
  revoke all on app.list_price_tax_was from public, anon, authenticated, service_role;
  alter table app.list_price_tax_was enable row level security;
  alter table app.list_price_tax_was force row level security;
  create trigger t11_company_id_immutable before update on app.list_price_tax_was for each row execute function app.tg_company_id_immutable();

  insert into app.list_price_tax_was (item_id, company_id, verdict, old_cost, old_tax_bps, old_price_cents, new_cost, new_tax_bps)
  -- plan: begin
  with list_price(n, unit, attrs, cents) as (values
    -- number (the first that fits is the item's), unit, the part's properties, cents a unit without the tax
    (1, 'ft', '{"part":"gutter","profile":"k","size":"5","material":"aluminum","gauge":".027"}'::jsonb, 168),
    (2, 'ft', '{"part":"gutter","profile":"k","size":"5","material":"aluminum","gauge":".032"}'::jsonb, 198),
    (3, 'ft', '{"part":"gutter","profile":"k","size":"6","material":"aluminum","gauge":".027"}'::jsonb, 218),
    (4, 'ft', '{"part":"gutter","profile":"k","size":"6","material":"aluminum","gauge":".032"}'::jsonb, 256),
    (5, 'ft', '{"part":"downspout","shape":"rect","size":"2x3","material":"aluminum","dsStyle":"corrugated"}'::jsonb, 277),
    (6, 'ft', '{"part":"downspout","shape":"rect","size":"2x3","material":"aluminum","dsStyle":"plain"}'::jsonb, 345),
    (7, 'ft', '{"part":"downspout","shape":"rect","size":"3x4","material":"aluminum","dsStyle":"corrugated"}'::jsonb, 495),
    (8, 'ft', '{"part":"downspout","shape":"rect","size":"3x4","material":"aluminum","dsStyle":"plain"}'::jsonb, 578),
    (9, 'ft', '{"part":"downspout","shape":"round","size":"3","material":"aluminum"}'::jsonb, 303),
    (10, 'ea', '{"part":"elbow","shape":"rect","size":"2x3"}'::jsonb, 300),
    (11, 'ea', '{"part":"elbow","shape":"rect","size":"3x4"}'::jsonb, 693),
    (12, 'ea', '{"part":"elbow","shape":"round","size":"3"}'::jsonb, 362),
    (13, 'ea', '{"part":"offset","shape":"rect","size":"2x3","lengthIn":"1"}'::jsonb, 488),
    (14, 'ea', '{"part":"offset","shape":"rect","size":"2x3","lengthIn":"2"}'::jsonb, 525),
    (15, 'ea', '{"part":"offset","shape":"rect","size":"2x3","lengthIn":"4"}'::jsonb, 620),
    (16, 'ea', '{"part":"offset","shape":"round","size":"3","lengthIn":"1"}'::jsonb, 747),
    (17, 'ea', '{"part":"offset","shape":"round","size":"3","lengthIn":"2"}'::jsonb, 813),
    (18, 'ea', '{"part":"offset","shape":"round","size":"3","lengthIn":"4"}'::jsonb, 945),
    (19, 'ea', '{"part":"ds_strap"}'::jsonb, 190),
    (20, 'ea', '{"part":"end_cap","profile":"k","size":"5"}'::jsonb, 114),
    (21, 'ea', '{"part":"end_cap","profile":"k","size":"6"}'::jsonb, 275),
    (22, 'ea', '{"part":"end_cap","profile":"half_round","size":"6"}'::jsonb, 516),
    (23, 'ea', '{"part":"end_cap","profile":"fascia","size":"5"}'::jsonb, 378),
    (24, 'ea', '{"part":"end_cap","profile":"fascia","size":"6"}'::jsonb, 483),
    (25, 'ea', '{"part":"miter","profile":"k","size":"5","corner":"bay"}'::jsonb, 618),
    (26, 'ea', '{"part":"miter","profile":"k","size":"5"}'::jsonb, 796),
    (27, 'ea', '{"part":"miter","profile":"k","size":"6","corner":"bay"}'::jsonb, 1362),
    (28, 'ea', '{"part":"miter","profile":"k","size":"6"}'::jsonb, 2037),
    (29, 'ea', '{"part":"miter","profile":"half_round","size":"6","corner":"bay"}'::jsonb, 2576),
    (30, 'ea', '{"part":"strip_miter","profile":"k","size":"5"}'::jsonb, 458),
    (31, 'ea', '{"part":"strip_miter","profile":"k","size":"6"}'::jsonb, 1305),
    (32, 'ea', '{"part":"strip_miter","profile":"half_round","size":"6"}'::jsonb, 1305),
    (33, 'ea', '{"part":"outlet","shape":"rect","size":"2x3"}'::jsonb, 212),
    (34, 'ea', '{"part":"outlet","shape":"rect","size":"3x4"}'::jsonb, 330),
    (35, 'ea', '{"part":"outlet","profile":"half_round","shape":"round","size":"3"}'::jsonb, 1127),
    (36, 'ea', '{"part":"outlet","shape":"round","size":"2-3/8"}'::jsonb, 189),
    (37, 'ea', '{"part":"outlet","shape":"round","size":"2-3/4"}'::jsonb, 189),
    (38, 'ea', '{"part":"wedge","size":"5"}'::jsonb, 120),
    (39, 'ea', '{"part":"wedge","size":"6"}'::jsonb, 140),
    (40, 'ea', '{"part":"leader_head","shape":"rect","size":"2x3"}'::jsonb, 4095),
    (41, 'ea', '{"part":"leader_head","shape":"rect","size":"3x4"}'::jsonb, 4410),
    (42, 'ea', '{"part":"leader_head","shape":"round","size":"3"}'::jsonb, 4830),
    (43, 'ea', '{"part":"splash_block"}'::jsonb, 2700),
    (44, 'ea', '{"part":"hanger","hanger":"hidden","size":"5"}'::jsonb, 71),
    (45, 'ea', '{"part":"hanger","hanger":"hidden","size":"6"}'::jsonb, 104),
    (46, 'ea', '{"part":"hanger","hanger":"hidden_speed","size":"5"}'::jsonb, 71),
    (47, 'ea', '{"part":"hanger","hanger":"hidden_speed","size":"6"}'::jsonb, 104),
    (48, 'ea', '{"part":"hanger","hanger":"hidden_speed_clip","size":"6"}'::jsonb, 105),
    (49, 'ea', '{"part":"hanger","hanger":"hidden_noscrew","size":"5"}'::jsonb, 48),
    (50, 'ea', '{"part":"hanger","hanger":"hidden_clip","size":"5"}'::jsonb, 52),
    (51, 'ea', '{"part":"hanger","hanger":"hidden_clip","size":"6"}'::jsonb, 66),
    (52, 'ea', '{"part":"hanger","hanger":"hidden_boss","size":"5"}'::jsonb, 71),
    (53, 'ea', '{"part":"hanger","hanger":"hidden_hd","size":"5"}'::jsonb, 105),
    (54, 'ea', '{"part":"hanger","hanger":"hidden_hd","size":"6"}'::jsonb, 141),
    (55, 'ea', '{"part":"hanger","hanger":"tbar_strap"}'::jsonb, 95),
    (56, 'ft', '{"part":"guard_run","guard":"micromesh","size":"5"}'::jsonb, 364),
    (57, 'ft', '{"part":"guard_run","guard":"micromesh","size":"6"}'::jsonb, 396),
    (58, 'ea', '{"part":"rivet","rivet":"42"}'::jsonb, 8),
    (59, 'ea', '{"part":"screw","screw":"8x0.5"}'::jsonb, 7),
    (60, 'ea', '{"part":"screw","screw":"10x1.5"}'::jsonb, 33),
    (61, 'ea', '{"part":"sealant"}'::jsonb, 1100),
    (62, 'ea', '{"part":"touch_up_paint"}'::jsonb, 1354)
  ),
  -- the company's items at a price list part, with their cost, tax and whose markup it is
  listed as (
    select i.id as item_id, i.company_id, i.name || case when i.deleted_at is null then '' else ' (trash)' end as name, i.unit, i.unit_price_cents as price, app.price_group(i.attributes) as grp, r.cents::bigint * 1000 as list,
           c.unit_cost_millicents as cost, coalesce(c.vendor_tax_bps, 0) as tax, c.vendor_tax_bps as tax_as_is, s.purchase_tax_bps as rate,
           c.markup_from_company or coalesce(c.markup_bps, 0) = 0 as markup_ours, coalesce(c.markup_bps, 0) as markup,
           i.unit_price_cents = app.item_price_millicents(c.unit_cost_millicents, c.vendor_tax_bps, c.markup_bps) as price_counted
      from public.catalog_items i
      join public.catalog_item_costs c on c.item_id = i.id and c.company_id = i.company_id
      left join public.suppliers s on s.id = i.supplier_id and s.company_id = i.company_id and s.deleted_at is null
      join lateral (
        select p.cents from list_price p
         where p.unit = lower(btrim(i.unit))
           -- a downspout with no kind is a plain one, as the app reads it (asPlainDs)
           and (i.attributes || case when i.attributes ->> 'part' = 'downspout' and coalesce(i.attributes ->> 'shape', '') <> '' and coalesce(i.attributes ->> 'dsStyle', '') = ''
                                     then '{"dsStyle":"plain"}'::jsonb else '{}'::jsonb end) @> p.attrs
         order by p.n limit 1) r on true
     where i.kind = 'material' and not i.is_placeholder_price and c.unit_cost_millicents is not null),
  history as (
    select h.item_id, h.company_id, h.unit_cost_millicents as cost, h.vendor_tax_bps as tax_as_is, coalesce(h.vendor_tax_bps, 0) as tax, h.source, h.at, l.grp
      from public.catalog_cost_history h join listed l on l.item_id = h.item_id and l.company_id = h.company_id),
  -- the numbers the app puts instead of the list's cost at a tax: the cost less the tax (costWithoutTax), or the one of it and its two neighbours that keeps
  -- the client's price best (atTax: the first of equal ones)
  cut as (
    select h.item_id, h.company_id, h.grp, h.cost, h.tax, h.source, h.at
      from history h join listed l on l.item_id = h.item_id
      cross join lateral (select round(l.list / 1000.0 / (1 + h.tax::numeric / 10000), 0)::bigint as net) x
      cross join lateral (select y.c from unnest(array[x.net, x.net + 1, x.net - 1]) with ordinality y(c, o) where y.c > 0
                           order by abs(app.item_price_millicents(y.c * 1000, h.tax, l.markup) - app.item_price_millicents(l.list, 0, l.markup)), y.o limit 1) best
     where h.tax > 0 and h.cost <> l.list and h.cost in (x.net * 1000, best.c * 1000)),
  -- …written by the app: within two minutes of the supplier's tax put on the list's cost of the same item
  cut_by_app as (
    select k.* from cut k join listed l on l.item_id = k.item_id
     where exists (select 1 from history t where t.item_id = k.item_id and t.cost = l.list and t.tax = k.tax and t.at between k.at - interval '2 minutes' and k.at)),
  -- what the history proves. А: no number but the list's, without a tax, was ever there. Б: the list's, then the supplier's tax, then the app's cut — of this
  -- item, or come from another colour of its part in the very same write («module» alone proves nothing: a price typed for a group is «module» too)
  proved as (
    select l.*,
           l.cost = l.list and l.tax = 0 as at_list,
           l.cost <> l.list and l.tax > 0 and exists (select 1 from cut k where k.item_id = l.item_id and k.cost = l.cost) as looks_cut,
           -- «initial»: there before the history (10.11.2026), so before the app had the list (11.12.2026)
           exists (select 1 from history h where h.item_id = l.item_id and h.source = 'initial') as from_before,
           exists (select 1 from history h where h.item_id = l.item_id)
             and not exists (select 1 from history h where h.item_id = l.item_id and (h.cost, h.tax) is distinct from (l.list, 0))
             -- «not set» turned into 0 %: a person said there is no tax
             and not (l.tax_as_is is not distinct from 0 and exists (select 1 from history h where h.item_id = l.item_id and h.tax_as_is is null)) as only_list,
           exists (select 1 from history h where h.item_id = l.item_id and (h.cost, h.tax) = (l.list, 0))
             and not exists (select 1 from history h where h.item_id = l.item_id and h.cost is distinct from l.list and (h.cost is distinct from l.cost or h.tax = 0))
             and (exists (select 1 from cut_by_app k where k.item_id = l.item_id and k.cost = l.cost)
                  or exists (select 1 from cut k join cut_by_app o on o.company_id = k.company_id and o.grp = k.grp and o.item_id <> k.item_id and o.cost = k.cost and o.at = k.at and o.source = 'manual'
                              where k.item_id = l.item_id and k.cost = l.cost and k.source = 'module')) as only_cut
      from listed l),
  judged as (
    select p.*,
           case when p.at_list and coalesce(p.rate, 1025) = 0 then 'same'        -- its supplier takes no tax: 0 % is right
                when not (p.at_list or p.looks_cut) then 'other'                 -- another cost, or the list's with a tax already
                when not p.markup_ours then 'skip: own markup or client price'
                when not p.price_counted then 'skip: the client price is not counted from the cost'
                when p.from_before then 'skip: older than the price list in the app'
                when p.at_list and p.only_list then 'tax'
                when p.at_list then 'skip: another cost or tax was there before'
                when p.only_cut then 'cost'
                else 'skip: cannot tell who cut the cost' end as verdict
      from proved p),
  -- one cost for all the colours of a part: a group is fixed whole or not at all
  plan as (
    select j.item_id, j.company_id, j.name, j.unit, j.price, j.markup, j.cost as old_cost, j.tax_as_is as old_tax, j.list as new_cost,
           case when j.verdict = 'tax' then coalesce(j.rate, 1025) else coalesce(j.rate, j.tax) end as new_tax,
           case when j.verdict in ('tax', 'cost') and j.grp is not null and exists (
                  select 1 from public.catalog_items i left join public.catalog_item_costs c on c.item_id = i.id and c.company_id = i.company_id
                    left join judged x on x.item_id = i.id
                   where i.company_id = j.company_id and app.price_group(i.attributes) = j.grp and i.deleted_at is null
                     and coalesce(x.verdict, '') not in ('tax', 'cost', 'same')
                     and not (c.unit_cost_millicents is not distinct from j.list and coalesce(c.vendor_tax_bps, 0) > 0))
                then 'skip: another colour has its own cost' else j.verdict end as verdict
      from judged j)
  -- plan: end
  select item_id, company_id, verdict, old_cost, old_tax, price, new_cost, new_tax from plan where verdict in ('tax', 'cost');

  -- without the two t98: every colour is in the table itself, each with its own supplier's tax and its own price by t32 — nothing to spread
  alter table public.catalog_item_costs disable trigger t98_group_cost;
  alter table public.catalog_items disable trigger t98_group_price;
  perform set_config('app.cost_source', 'supplier_tax', true);
  update public.catalog_item_costs c set unit_cost_millicents = w.new_cost, vendor_tax_bps = w.new_tax_bps
    from app.list_price_tax_was w where w.item_id = c.item_id and w.company_id = c.company_id;
  perform set_config('app.cost_source', '', true);
  alter table public.catalog_item_costs enable trigger t98_group_cost;
  alter table public.catalog_items enable trigger t98_group_price;

  select count(*) filter (where verdict = 'tax'), count(*) filter (where verdict = 'cost') into v_tax, v_cost from app.list_price_tax_was;
  raise notice 'the list''s prices: % items got the tax, % got the list''s cost back', v_tax, v_cost;
end;
$$;
