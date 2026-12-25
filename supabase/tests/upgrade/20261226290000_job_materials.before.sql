-- Before #5318: a company with a draft order and its line (no variant, no pack kept).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000005318', 'Upgrade Job Materials Co');
insert into public.purchase_orders (id, company_id) values ('5acc0000-0000-4000-8000-000000005318', 'cacc0000-0000-4000-8000-000000005318');
insert into public.purchase_order_lines (id, company_id, po_id, name, qty, unit)
values ('5acc0000-0000-4000-8000-000000005319', 'cacc0000-0000-4000-8000-000000005318', '5acc0000-0000-4000-8000-000000005318', 'Old line (test)', 2, 'box');
