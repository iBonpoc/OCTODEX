-- #5482: what migration 20261226870000 would change, READ ONLY — run BEFORE it (supabase SQL editor). One row per company and verdict: how many items,
-- how many unsent drafts have them in their lines, and the items' names. «tax» and «cost» change; «skip: …» — could not be told from a person's
-- hand, stays as it is; «same», «other» — nothing to do. The select is the migration's own, word for word.
begin transaction read only;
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
    select i.id as item_id, i.company_id, i.name, i.unit, i.unit_price_cents as price, app.price_group(i.attributes) as grp, r.cents::bigint * 1000 as list,
           c.unit_cost_millicents as cost, coalesce(c.vendor_tax_bps, 0) as tax, c.vendor_tax_bps as tax_as_is, s.purchase_tax_bps as rate,
           c.markup_from_company or coalesce(c.markup_bps, 0) = 0 as markup_ours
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
    select h.item_id, h.company_id, h.unit_cost_millicents as cost, coalesce(h.vendor_tax_bps, 0) as tax, h.source, h.at
      from public.catalog_cost_history h join listed l on l.item_id = h.item_id and l.company_id = h.company_id),
  -- what the history proves. А: no number but the list's, without a tax, was ever there. Б: the list's, then the supplier's tax, then within two minutes
  -- the cost less that tax (or the same number come from another colour of the part) — and no other number ever
  proved as (
    select l.*,
           l.cost = l.list and l.tax = 0 as at_list,
           l.cost <> l.list and l.tax > 0 and exists (select 1 from history h where h.item_id = l.item_id and h.cost = l.cost and h.tax > 0
                                                         and abs(h.cost - l.list / (1 + h.tax::numeric / 10000)) <= 1500) as looks_cut,
           exists (select 1 from history h where h.item_id = l.item_id)
             and not exists (select 1 from history h where h.item_id = l.item_id and (h.cost, h.tax) is distinct from (l.list, 0)) as only_list,
           exists (select 1 from history h where h.item_id = l.item_id and (h.cost, h.tax) = (l.list, 0))
             and not exists (select 1 from history h where h.item_id = l.item_id and h.cost is distinct from l.list and (h.cost is distinct from l.cost or h.tax = 0))
             and exists (select 1 from history h where h.item_id = l.item_id and h.cost = l.cost
                            and (h.source = 'module' or exists (select 1 from history t where t.item_id = h.item_id and t.cost = l.list and t.tax = h.tax and t.at between h.at - interval '2 minutes' and h.at))) as only_cut
      from listed l),
  judged as (
    select p.*,
           case when p.at_list and coalesce(p.rate, 1025) = 0 then 'same'        -- its supplier takes no tax: 0 % is right
                when not (p.at_list or p.looks_cut) then 'other'                 -- another cost, or the list's with a tax already
                when not p.markup_ours then 'skip: own markup or client price'
                when p.at_list and p.only_list then 'tax'
                when p.at_list then 'skip: another cost or tax was there before'
                when p.only_cut then 'cost'
                else 'skip: cannot tell who cut the cost' end as verdict
      from proved p),
  -- one cost for all the colours of a part: a group is fixed whole or not at all
  plan as (
    select j.item_id, j.company_id, j.name, j.unit, j.price, j.cost as old_cost, j.tax_as_is as old_tax, j.list as new_cost,
           case when j.verdict = 'tax' then coalesce(j.rate, 1025) else j.tax end as new_tax,
           case when j.verdict in ('tax', 'cost') and j.grp is not null and exists (
                  select 1 from public.catalog_items i left join public.catalog_item_costs c on c.item_id = i.id and c.company_id = i.company_id
                    left join judged x on x.item_id = i.id
                   where i.company_id = j.company_id and app.price_group(i.attributes) = j.grp and i.deleted_at is null
                     and coalesce(x.verdict, '') not in ('tax', 'cost', 'same')
                     and not (c.unit_cost_millicents is not distinct from j.list and coalesce(c.vendor_tax_bps, 0) > 0))
                then 'skip: another colour has its own cost' else j.verdict end as verdict
      from judged j)
-- plan: end
, lines as (
  select distinct v.estimate_id, d ->> 'catalogItemId' as item_id
    from public.estimates e join public.estimate_versions v on v.id = e.current_version_id,
         lateral jsonb_path_query(v.calc_inputs, 'lax $.options[*].lines[*]') d
   where e.status = 'draft' and e.deleted_at is null and v.sent_at is null and v.locked_at is null)
select p.company_id, p.verdict, count(distinct p.item_id) as items, count(distinct l.estimate_id) as drafts,
       string_agg(distinct format('%s: cost %s + %s%% -> %s + %s%%', p.name, round(p.old_cost / 100000.0, 2), round(coalesce(p.old_tax, 0) / 100.0, 2),
                                  case when p.verdict in ('tax', 'cost') then round(p.new_cost / 100000.0, 2) else round(p.old_cost / 100000.0, 2) end,
                                  case when p.verdict in ('tax', 'cost') then round(p.new_tax / 100.0, 2) else round(coalesce(p.old_tax, 0) / 100.0, 2) end), E'\n') as what
  from plan p left join lines l on l.item_id = p.item_id::text
 group by p.company_id, p.verdict order by p.company_id, p.verdict;
rollback;
