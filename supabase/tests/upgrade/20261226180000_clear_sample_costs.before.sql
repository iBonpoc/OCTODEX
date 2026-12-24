-- Before 20261226180000 (#5146): sample items of the Gutters module with a made-up cost beside real ones, and estimates on them.
insert into public.companies (id, name) values ('ca518000-0000-4000-8000-000000000001', 'Upgrade Sample Costs Co');
insert into public.customers (id, company_id, display_name) values ('c5180000-0000-4000-8000-0000000000c1', 'ca518000-0000-4000-8000-000000000001', 'Upgrade client');
insert into public.properties (id, company_id, customer_id, address_line1, address_city) values ('c5180000-0000-4000-8000-0000000000d1', 'ca518000-0000-4000-8000-000000000001', 'c5180000-0000-4000-8000-0000000000c1', '1 Test St', 'Pasadena');
create function pg_temp.i(n int) returns uuid language sql as $$ select ('05180000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into public.catalog_items (id, company_id, kind, name, unit, unit_price_cents, is_placeholder_price, attributes)
select pg_temp.i(n), 'ca518000-0000-4000-8000-000000000001', kind, 'UPG5146-' || n, unit, 1, ph, a::jsonb
  from (values
    (1, 'material', 'ea', true,  '{"part":"end_cap","size":"7"}'),     -- the sample $15, the company's markup
    (2, 'material', 'ea', true,  '{"part":"hanger","hanger":"x"}'),    -- the sample $0
    (3, 'material', 'ea', false, '{"part":"end_cap","size":"8"}'),     -- a person's own $15: not a sample any more
    (4, 'material', 'ea', true,  '{"part":"end_cap","size":"9"}'),     -- a sample with a cost that is not the module's
    (5, 'material', 'ea', true,  '{}'),                                -- a sample of another trade
    (6, 'material', 'ft', true,  '{"part":"downspout","color":"white","priceGroup":"upg5146"}'),
    (7, 'material', 'ft', true,  '{"part":"downspout","color":"brown","priceGroup":"upg5146"}')) x(n, kind, unit, ph, a);
-- an old group whose items have costs of their own (before the group's one price): only past the triggers
alter table public.catalog_item_costs disable trigger t98_group_cost;
insert into public.catalog_item_costs (item_id, company_id, unit_cost_cents, vendor_tax_bps, markup_bps, markup_from_company)
select pg_temp.i(n), 'ca518000-0000-4000-8000-000000000001', c, tax, mk, co
  from (values (1, 1500, 1025, 0, true), (2, 0, 0, 0, false), (3, 1500, 0, 0, false), (4, 1361, 0, 0, false), (5, 1500, 0, 0, false),
               (6, 900, 0, 1000, false), (7, 777, 0, 2000, false)) x(n, c, tax, mk, co)
on conflict (item_id) do update set unit_cost_cents = excluded.unit_cost_cents, vendor_tax_bps = excluded.vendor_tax_bps,
  markup_bps = excluded.markup_bps, markup_from_company = excluded.markup_from_company;
alter table public.catalog_item_costs enable trigger t98_group_cost;

-- 1 a draft; 2 sent; 3 a draft whose version is locked
insert into public.estimates (id, company_id, customer_id, property_id, title, status)
select pg_temp.i(100 + n), 'ca518000-0000-4000-8000-000000000001', 'c5180000-0000-4000-8000-0000000000c1', 'c5180000-0000-4000-8000-0000000000d1', 'UPG5146', s
  from (values (1, 'draft'), (2, 'sent'), (3, 'draft')) x(n, s);
insert into public.estimate_versions (id, company_id, estimate_id, version_no)
select pg_temp.i(200 + n), 'ca518000-0000-4000-8000-000000000001', pg_temp.i(100 + n), 1 from generate_series(1, 3) n;
insert into public.estimate_options (id, company_id, version_id, name)
select pg_temp.i(300 + n), 'ca518000-0000-4000-8000-000000000001', pg_temp.i(200 + n), 'A' from generate_series(1, 3) n;
-- the lines as the app writes them: catalog_item_id is always null, the item is in the document
create temporary table upg_lines as select * from (values (1, 1, 1), (2, 1, 2), (3, 1, 1), (4, 1, 3), (5, 1, 4), (6, 2, 1), (7, 3, 1)) x(n, o, it);
insert into public.estimate_line_items (id, company_id, option_id, position, line_group, catalog_item_id, name, quantity, unit, unit_price_cents)
select pg_temp.i(400 + n), 'ca518000-0000-4000-8000-000000000001', pg_temp.i(300 + o), n, 'material', null, 'line ' || n, 2, 'ea', 1902 from upg_lines;
update public.estimate_versions v set calc_inputs = jsonb_build_object('options', jsonb_build_array(jsonb_build_object('id', pg_temp.i(300 + x.o), 'lines', x.ls)))
  from (select o, jsonb_agg(jsonb_build_object('id', pg_temp.i(400 + n), 'catalogItemId', pg_temp.i(it))) ls from upg_lines group by o) x where v.id = pg_temp.i(200 + x.o);
-- a draft with a document of a wrong shape: the migration passes it by
insert into public.estimates (id, company_id, customer_id, property_id, title, status) values
  (pg_temp.i(109), 'ca518000-0000-4000-8000-000000000001', 'c5180000-0000-4000-8000-0000000000c1', 'c5180000-0000-4000-8000-0000000000d1', 'UPG5146', 'draft');
insert into public.estimate_versions (id, company_id, estimate_id, version_no, calc_inputs) values
  (pg_temp.i(209), 'ca518000-0000-4000-8000-000000000001', pg_temp.i(109), 1, '{"options": {"lines": "x"}}');
insert into public.estimate_line_costs (line_item_id, company_id, unit_cost_cents)
select pg_temp.i(400 + n), 'ca518000-0000-4000-8000-000000000001', c
  -- 1654 = $15 and the supplier's 10.25 %; line 3 has a cost a person typed
  from (values (1, 1654), (2, 0), (3, 500), (4, 1500), (5, 1361), (6, 1654), (7, 1654)) x(n, c);
update public.estimate_versions set locked_at = now() where id in (pg_temp.i(202), pg_temp.i(203));
create table public.upg5146_before as
select i.id, i.unit_price_cents, c.unit_cost_cents, c.vendor_tax_bps, c.markup_bps, c.markup_from_company
  from public.catalog_items i join public.catalog_item_costs c on c.item_id = i.id where i.company_id = 'ca518000-0000-4000-8000-000000000001';
