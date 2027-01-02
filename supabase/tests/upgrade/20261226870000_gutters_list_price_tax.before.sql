-- Before 20261226870000 (#5482): (T847): Gutters items made from the supplier's price list with no tax, beside costs typed by hand.
insert into public.companies (id, name) values ('ca548200-0000-4000-8000-000000000001', 'Upgrade List Tax Co');
insert into public.suppliers (id, company_id, name, purchase_tax_bps) values
  ('05482000-0000-4000-8000-0000000000a1', 'ca548200-0000-4000-8000-000000000001', 'UPG5482 taxed', 1025),
  ('05482000-0000-4000-8000-0000000000a2', 'ca548200-0000-4000-8000-000000000001', 'UPG5482 no rate', null),
  ('05482000-0000-4000-8000-0000000000a3', 'ca548200-0000-4000-8000-000000000001', 'UPG5482 zero', 0);
create function pg_temp.i(n int) returns uuid language sql as $$ select ('05482000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into public.catalog_items (id, company_id, kind, name, unit, unit_price_cents, is_placeholder_price, attributes)
select pg_temp.i(n), 'ca548200-0000-4000-8000-000000000001', 'material', 'UPG5482-' || n, unit, 1, ph, a::jsonb
  from (values
    (1,  'ea', false, '{"part":"outlet","shape":"rect","size":"2x3","color":"white"}'),                                  -- the list's $2.12, 15 %
    (2,  'ft', false, '{"part":"downspout","shape":"rect","size":"2x3","material":"aluminum"}'),                         -- no kind: a plain one, $3.45
    (3,  'ea', false, '{"part":"outlet","shape":"rect","size":"3x4"}'),                                                  -- typed by hand: $3.00, not the list's $3.30
    (4,  'ea', false, '{"part":"elbow","shape":"rect","size":"2x3"}'),                                                   -- the list's $3.00, a tax was there and a person took it off
    (5,  'ea', true,  '{"part":"elbow","shape":"rect","size":"3x4"}'),                                                   -- a sample
    (6,  'ea', false, '{"part":"wedge","size":"5"}'),                                                                    -- at a supplier with no rate
    (7,  'ea', false, '{"part":"wedge","size":"6"}'),                                                                    -- at a supplier with 0 %
    (8,  'ea', false, '{"part":"outlet","shape":"round","size":"2-3/8"}'),                                               -- cut by a picked supplier: $1.89 → $1.71 + 10.25 %
    (9,  'ea', false, '{"part":"outlet","shape":"round","size":"2-3/4"}'),                                               -- $1.50 typed by hand at that supplier
    (10, 'ft', false, '{"part":"gutter","profile":"k","size":"5","material":"aluminum","gauge":".027","color":"white","priceGroup":"upg5482a"}'),
    (11, 'ft', false, '{"part":"gutter","profile":"k","size":"5","material":"aluminum","gauge":".027","color":"brown","priceGroup":"upg5482a"}'),
    (12, 'ft', false, '{"part":"gutter","profile":"k","size":"6","material":"aluminum","gauge":".027","color":"white","priceGroup":"upg5482b"}'),
    (13, 'ft', false, '{"part":"gutter","profile":"k","size":"6","material":"aluminum","gauge":".027","color":"brown","priceGroup":"upg5482b"}'), -- its own $2.50
    (14, 'ea', false, '{}'),                                                                                             -- another trade's $2.12
    (15, 'ea', false, '{"part":"offset","shape":"rect","size":"2x3","lengthIn":"2"}'),                                   -- $5.25, a day later $4.76 typed by hand: as the app would cut it
    (16, 'ea', false, '{"part":"offset","shape":"rect","size":"2x3","lengthIn":"4"}'),                                   -- the list's $6.20, the client price typed: its own markup
    (17, 'ea', false, '{"part":"sealant"}'),                                                                             -- the list's $11.00 over another number: button or hand — not known
    (18, 'ft', false, '{"part":"gutter","profile":"k","size":"5","material":"aluminum","gauge":".032","color":"white","priceGroup":"upg5482c"}'),
    (19, 'ft', false, '{"part":"gutter","profile":"k","size":"5","material":"aluminum","gauge":".032","color":"brown","priceGroup":"upg5482c"}'), -- both at a supplier, both cut by the app
    (20, 'ea', false, '{"part":"outlet","shape":"rect","size":"2x3","color":"white","priceGroup":"upg5482d"}'),
    (21, 'ea', false, '{"part":"outlet","shape":"rect","size":"2x3","color":"brown","priceGroup":"upg5482d"}'),           -- $1.92 typed for both colours a day later
    (22, 'ea', false, '{"part":"rivet","rivet":"42"}'),                                                                  -- $0.08, $0.06 typed at once: the app would put $0.07
    (23, 'ea', false, '{"part":"strip_miter","profile":"k","size":"5"}'),                                                -- no tax set, then 0 % by hand
    (24, 'ea', false, '{"part":"splash_block"}'),                                                                        -- the client's price by hand, no markup
    (25, 'ea', false, '{"part":"touch_up_paint"}'),                                                                      -- there before the history
    (26, 'ea', false, '{"part":"elbow","shape":"round","size":"3","color":"white","priceGroup":"upg5482e"}'),
    (27, 'ea', false, '{"part":"elbow","shape":"round","size":"3","color":"brown","priceGroup":"upg5482e"}')) x(n, unit, ph, a); -- brown at a supplier with 0 %
alter table public.catalog_item_costs disable trigger t98_group_cost;
insert into public.catalog_item_costs (item_id, company_id, unit_cost_cents, vendor_tax_bps, markup_bps, markup_from_company)
select pg_temp.i(n), 'ca548200-0000-4000-8000-000000000001', c, tax, mk, mk = 1500
  from (values (1, 212, 0, 1500), (2, 345, 0, 0), (3, 300, 0, 0), (4, 300, 800, 0), (5, 693, 0, 0), (6, 120, null, 0), (7, 140, 0, 0), (8, 189, 0, 0), (9, 150, 0, 0),
               (10, 168, 0, 1500), (11, 168, 0, 1500), (12, 218, 0, 0), (13, 250, 0, 0), (14, 212, 0, 0),
               (15, 525, 0, 0), (16, 620, 0, 4000), (17, 900, 0, 0), (18, 198, 0, 1500), (19, 198, 0, 1500), (20, 212, 0, 1500), (21, 212, 0, 1500), (22, 8, 0, 0), (23, 458, null, 0), (24, 2700, 0, 0),
               (25, 1354, 0, 0), (26, 362, 0, 1500), (27, 362, 0, 1500)) x(n, c, tax, mk)
on conflict (item_id) do update set unit_cost_cents = excluded.unit_cost_cents, vendor_tax_bps = excluded.vendor_tax_bps, markup_bps = excluded.markup_bps, markup_from_company = excluded.markup_from_company;
alter table public.catalog_item_costs enable trigger t98_group_cost;
update public.catalog_item_costs set vendor_tax_bps = 0 where item_id = pg_temp.i(4);
update public.catalog_items set supplier_id = '05482000-0000-4000-8000-0000000000a2' where id = pg_temp.i(6);
update public.catalog_items set supplier_id = '05482000-0000-4000-8000-0000000000a3' where id in (pg_temp.i(7), pg_temp.i(27));
-- as the phone does it: the supplier, then the cost cut to keep the sum (8); the person's own number there (9)
update public.catalog_items set supplier_id = '05482000-0000-4000-8000-0000000000a1' where id in (pg_temp.i(8), pg_temp.i(9), pg_temp.i(15), pg_temp.i(18), pg_temp.i(19), pg_temp.i(20), pg_temp.i(21), pg_temp.i(22));
update public.catalog_item_costs set unit_cost_cents = 171 where item_id = pg_temp.i(8);
-- two colours of one price: the first one's write goes to the second by itself
update public.catalog_item_costs set unit_cost_cents = 180 where item_id = pg_temp.i(18);
update public.catalog_cost_history set at = at - interval '1 day' where item_id = pg_temp.i(15);
update public.catalog_item_costs set unit_cost_cents = 476 where item_id = pg_temp.i(15);
update public.catalog_item_costs set unit_cost_cents = 1100 where item_id = pg_temp.i(17);
update public.catalog_cost_history set at = at - interval '1 day' where item_id in (pg_temp.i(20), pg_temp.i(21));
-- a price typed for a group is «module» in the history of each colour (catalog_set_group_price)
select set_config('app.cost_source', 'module', false);
update public.catalog_item_costs set unit_cost_cents = 192 where item_id = pg_temp.i(20);
select set_config('app.cost_source', '', false);
update public.catalog_item_costs set unit_cost_cents = 6 where item_id = pg_temp.i(22);
update public.catalog_item_costs set vendor_tax_bps = 0 where item_id = pg_temp.i(23);
alter table public.catalog_items disable trigger user;
update public.catalog_items set unit_price_cents = 9900 where id = pg_temp.i(24);
alter table public.catalog_items enable trigger user;
update public.catalog_cost_history set source = 'initial' where item_id = pg_temp.i(25);
delete from public.catalog_price_recalc where company_id = 'ca548200-0000-4000-8000-000000000001'; -- what making these rows left
create table public.upg5482_before as
select i.id, i.unit_price_cents, c.unit_cost_millicents, c.vendor_tax_bps, c.markup_bps from public.catalog_items i join public.catalog_item_costs c on c.item_id = i.id
 where i.company_id = 'ca548200-0000-4000-8000-000000000001';
-- what the leader runs on the live database first: it reads only, and says what the migration then does
\ir check_20261226870000_count.sql
