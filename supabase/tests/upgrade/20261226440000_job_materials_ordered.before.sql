-- Before #5318 PR 90-3: a decision made without the answer about the earlier orders, an order's line without the item's unit.
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000005400', 'Upgrade Job Answers Co');
insert into public.customers (id, company_id, display_name) values ('5acc0000-0000-4000-8000-000000005401', 'cacc0000-0000-4000-8000-000000005400', 'Client (test)');
insert into public.properties (id, company_id, customer_id, address_line1, address_city)
values ('5acc0000-0000-4000-8000-000000005402', 'cacc0000-0000-4000-8000-000000005400', '5acc0000-0000-4000-8000-000000005401', '1 Test St', 'Pasadena');
insert into public.jobs (id, company_id, title, customer_id, property_id, status)
values ('5acc0000-0000-4000-8000-000000005403', 'cacc0000-0000-4000-8000-000000005400', 'Job (test)', '5acc0000-0000-4000-8000-000000005401', '5acc0000-0000-4000-8000-000000005402', 'scheduled');
insert into public.catalog_items (id, company_id, kind, name, unit, unit_price_cents)
values ('5acc0000-0000-4000-8000-000000005404', 'cacc0000-0000-4000-8000-000000005400', 'material', 'Coil (test)', 'ft', 0);
insert into public.job_materials (id, company_id, job_id, item_id, own_qty, need_seen)
values ('5acc0000-0000-4000-8000-000000005405', 'cacc0000-0000-4000-8000-000000005400', '5acc0000-0000-4000-8000-000000005403', '5acc0000-0000-4000-8000-000000005404', 7, 10);
insert into public.purchase_orders (id, company_id, job_id) values ('5acc0000-0000-4000-8000-000000005406', 'cacc0000-0000-4000-8000-000000005400', '5acc0000-0000-4000-8000-000000005403');
insert into public.purchase_order_lines (id, company_id, po_id, catalog_item_id, name, qty, unit, pack_size)
values ('5acc0000-0000-4000-8000-000000005407', 'cacc0000-0000-4000-8000-000000005400', '5acc0000-0000-4000-8000-000000005406', '5acc0000-0000-4000-8000-000000005404', 'Coil (test)', 2, 'box', 50);
-- a decision taken back before the migration: its own quantity is still in the row
insert into public.catalog_items (id, company_id, kind, name, unit, unit_price_cents) values ('5acc0000-0000-4000-8000-000000005408', 'cacc0000-0000-4000-8000-000000005400', 'material', 'Gone (test)', 'ft', 0);
insert into public.job_materials (id, company_id, job_id, item_id, own_qty, need_seen, skipped, deleted_at)
values ('5acc0000-0000-4000-8000-000000005409', 'cacc0000-0000-4000-8000-000000005400', '5acc0000-0000-4000-8000-000000005403', '5acc0000-0000-4000-8000-000000005408', 7, 10, true, now());
