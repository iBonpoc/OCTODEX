-- Before 20261226310000: invoices credited alone, credited and paid in part, closed by a credit, paid in part, void, credited with the money given back.
set session_replication_role = replica;
insert into public.companies (id, name) values ('ca531000-0000-4000-8000-000000000001', 'Upgrade Credit Word Co');
insert into public.customers (id, company_id, display_name) values ('c5310000-0000-4000-8000-0000000000c1', 'ca531000-0000-4000-8000-000000000001', 'Upgrade client');
insert into public.invoices (id, company_id, number, customer_id, kind, status, title, subtotal_cents, total_cents, paid_cents, credited_cents, payment_status, sent_at, updated_at, row_version, voided_at, void_reason) values
  ('c5310000-0000-4000-8000-0000000000b1', 'ca531000-0000-4000-8000-000000000001', 'UPG800-b1', 'c5310000-0000-4000-8000-0000000000c1', 'standalone', 'sent', 'UPG800', 80000, 80000, 50000, 50000, 'partially_paid', '2026-12-01', '2026-12-02', 7, null, null),
  ('c5310000-0000-4000-8000-0000000000b2', 'ca531000-0000-4000-8000-000000000001', 'UPG800-b2', 'c5310000-0000-4000-8000-0000000000c1', 'standalone', 'sent', 'UPG800', 80000, 80000, 60000, 50000, 'partially_paid', '2026-12-01', '2026-12-02', 7, null, null),
  ('c5310000-0000-4000-8000-0000000000b3', 'ca531000-0000-4000-8000-000000000001', 'UPG800-b3', 'c5310000-0000-4000-8000-0000000000c1', 'standalone', 'sent', 'UPG800', 50000, 50000, 50000, 50000, 'paid', '2026-12-01', '2026-12-02', 7, null, null),
  ('c5310000-0000-4000-8000-0000000000b4', 'ca531000-0000-4000-8000-000000000001', 'UPG800-b4', 'c5310000-0000-4000-8000-0000000000c1', 'standalone', 'sent', 'UPG800', 80000, 80000, 10000, 0, 'partially_paid', '2026-12-01', '2026-12-02', 7, null, null),
  ('c5310000-0000-4000-8000-0000000000b5', 'ca531000-0000-4000-8000-000000000001', 'UPG800-b5', 'c5310000-0000-4000-8000-0000000000c1', 'standalone', 'void', 'UPG800', 80000, 80000, 50000, 50000, 'partially_paid', '2026-12-01', '2026-12-02', 7, '2026-12-02', 'x'),
  ('c5310000-0000-4000-8000-0000000000b6', 'ca531000-0000-4000-8000-000000000001', 'UPG800-b6', 'c5310000-0000-4000-8000-0000000000c1', 'standalone', 'sent', 'UPG800', 80000, 80000, 50000, 50000, 'partially_paid', '2026-12-01', '2026-12-02', 7, null, null);
insert into public.payments (id, company_id, invoice_id, customer_id, method, amount_cents, refunded_cents, status, idempotency_key) values
  ('c5310000-0000-4000-8000-0000000000d6', 'ca531000-0000-4000-8000-000000000001', 'c5310000-0000-4000-8000-0000000000b6', 'c5310000-0000-4000-8000-0000000000c1', 'cash', 10000, 10000, 'refunded', 'upg800-p6');
set session_replication_role = default;
