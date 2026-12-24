-- Before 20261226190000 (#5275): templates saved the way the phone does it (the cost inside the document, the trigger moves it aside) from an
-- estimate with made-up costs; the items as 20261226180000 left them — a sample without a cost.
insert into public.companies (id, name) values ('ca527500-0000-4000-8000-000000000001', 'Upgrade Template Costs Co'), ('ca527500-0000-4000-8000-000000000002', 'Upgrade Template Costs Two');
create function pg_temp.i(n int) returns uuid language sql as $$ select ('05275000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into public.catalog_items (id, company_id, kind, name, unit, unit_price_cents, is_placeholder_price, attributes)
select pg_temp.i(n), 'ca527500-0000-4000-8000-000000000001', kind, 'UPG5275-' || n, unit, 1902, ph, a::jsonb
  from (values
    (1, 'material', 'ea', true,  '{"part":"end_cap","size":"7"}'),   -- a sample, no supplier tax
    (2, 'material', 'ea', true,  '{"part":"end_cap","size":"8"}'),   -- a sample with the supplier's tax
    (3, 'material', 'ea', false, '{"part":"end_cap","size":"9"}'),   -- a person's item, no cost
    (4, 'material', 'ea', true,  '{"part":"end_cap","size":"10"}'),  -- a sample with a cost that is not the module's
    (5, 'material', 'ea', true,  '{}'),                              -- a sample of another trade
    (6, 'service',  'ea', true,  '{"part":"end_cap","size":"11"}'),  -- not a material
    (7, 'material', 'ft', true,  '{"part":"downspout","size":"3x4"}'),
    (9, 'material', 'ea', true,  '{"part":"hanger","hanger":"x"}'),   -- «inside the foot»: the sample is $0
    (10, 'material', 'ea', true, '{"part":"anchor","anchor":"y"}'),
    (11, 'material', 'ea', true, '{"part":"miter","corner":"z"}')) x(n, kind, unit, ph, a);
insert into public.catalog_items (id, company_id, kind, name, unit, unit_price_cents, is_placeholder_price, attributes)
values (pg_temp.i(8), 'ca527500-0000-4000-8000-000000000002', 'material', 'UPG5275-8', 'ea', 1902, true, '{"part":"end_cap","size":"7"}');
insert into public.catalog_item_costs (item_id, company_id, unit_cost_cents, vendor_tax_bps, markup_bps)
select pg_temp.i(n), 'ca527500-0000-4000-8000-000000000001', c, tax, 0 from (values (1, null, 0), (2, null, 1025), (3, null, 0), (4, 1361, 0), (9, null, 0), (10, null, 0), (11, null, 0)) x(n, c, tax)
on conflict (item_id) do update set unit_cost_cents = excluded.unit_cost_cents, vendor_tax_bps = excluded.vendor_tax_bps, markup_bps = 0;

create temporary table upg_l as select * from (values
  (1, 1, 'material', 1500),   -- the sample $15: goes
  (2, 2, 'material', 1654),   -- $15 and the tax: goes
  (3, 2, 'material', 1500),   -- $15 from before the tax was set: goes
  (4, 1, 'material', 0),      -- $0 is not the sample of an end cap: typed, stays
  (5, 1, 'material', 1450),   -- typed: stays
  (6, 3, 'material', 1500),   -- the item is a person's: stays
  (7, 4, 'material', 1500),   -- the item has a real cost: stays
  (8, 5, 'material', 1500),   -- another trade: stays
  (9, 6, 'service',  1500),   -- a service: stays
  (10, 7, 'material', 1500),  -- $15 is not a sample of a foot: stays
  (11, 7, 'material', 900),   -- the sample $9 a foot: goes
  (12, 8, 'material', 1500),  -- the item of another company: stays
  (13, null, 'material', 1500), -- no item: stays
  (14, 1, 'labor', 1500),     -- a line put into labor: stays
  (15, 9, 'material', 0),     -- the hanger's $0: goes
  (16, 10, 'material', 25),   -- the anchor's $0.25: goes
  (17, 1, 'material', 800),   -- a sample of another part: typed, stays
  (18, 11, 'material', 1500)) x(n, it, g, c); -- the item is deleted since: goes
insert into public.estimate_templates (id, company_id, name, doc)
select pg_temp.i(100), 'ca527500-0000-4000-8000-000000000001', 'UPG5275', jsonb_build_object(
  'options', (select jsonb_agg(jsonb_build_object('id', 'o' || o, 'name', 'Option ' || o, 'lines',
    (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', 'l' || n, 'name', 'line ' || n, 'group', g, 'quantity', '2', 'unit', 'ea',
       'unitPriceCents', 1902, 'unitCostCents', c, 'catalogItemId', case when it is not null then pg_temp.i(it) end)) order by n) from upg_l where (n <= 9) = (o = 1))) order by o) from generate_series(1, 2) o),
  'settings', '{"tax":{"enabled":false,"rateBps":0,"groups":{}},"deposit":{"kind":"none"}}'::jsonb);
update public.catalog_items set deleted_at = now() where id = pg_temp.i(11);
-- an archived template is cleaned too: it can be brought back
insert into public.estimate_templates (id, company_id, name, doc, archived_at)
select pg_temp.i(101), company_id, 'UPG5275 archived', jsonb_set(doc, '{options}', jsonb_build_array(jsonb_build_object('id', 'o1', 'name', 'A', 'lines', jsonb_build_array((doc #> '{options,0,lines,0}') || '{"unitCostCents":1500}')))), now()
  from public.estimate_templates where id = pg_temp.i(100);
do $$ begin
  if (select count(*) from public.estimate_template_line_costs where company_id = 'ca527500-0000-4000-8000-000000000001') <> 19 then
    raise exception 'FAILED #5275: the test data did not reach the side table'; end if;
end $$;
create table public.upg5275_before as select id, doc, row_version from public.estimate_templates where company_id = 'ca527500-0000-4000-8000-000000000001';
