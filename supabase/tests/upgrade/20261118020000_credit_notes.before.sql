-- #3867 (С19.i) on a database with data: a job of its own lines, its final $1,000.00 sent and paid; a change order of −$200.00
-- saved by an old build and waiting in its queue (before this migration the approval was change_order_below_billed)
insert into public.companies (id, name) values ('c8670000-0000-4000-8000-0000000000c1', 'T3867 upgrade co');
insert into auth.users (id, email) values ('c8670000-0000-4000-8000-0000000000a1', 'up3867@t.test');
insert into public.memberships (company_id, user_id, role, status) values
  ('c8670000-0000-4000-8000-0000000000c1', 'c8670000-0000-4000-8000-0000000000a1', 'owner', 'active');
insert into public.customers (id, company_id, display_name) values ('c8670000-0000-4000-8000-0000000000c2', 'c8670000-0000-4000-8000-0000000000c1', 'T3867 Client');
insert into public.properties (id, company_id, customer_id, address_line1, address_city) values
  ('c8670000-0000-4000-8000-0000000000c3', 'c8670000-0000-4000-8000-0000000000c1', 'c8670000-0000-4000-8000-0000000000c2', '3867 Main St', 'Pasadena');
insert into public.jobs (id, company_id, title, customer_id, property_id, status, contract_total_cents) values
  ('c8670000-0000-4000-8000-0000000000c4', 'c8670000-0000-4000-8000-0000000000c1', 'T3867 job', 'c8670000-0000-4000-8000-0000000000c2',
   'c8670000-0000-4000-8000-0000000000c3', 'scheduled', 100000);
insert into public.invoices (id, company_id, customer_id, job_id, kind, status, subtotal_cents, total_cents, sent_at) values
  ('c8670000-0000-4000-8000-0000000000c5', 'c8670000-0000-4000-8000-0000000000c1', 'c8670000-0000-4000-8000-0000000000c2',
   'c8670000-0000-4000-8000-0000000000c4', 'final', 'sent', 100000, 100000, now());
insert into public.payments (company_id, invoice_id, customer_id, method, amount_cents, status, idempotency_key) values
  ('c8670000-0000-4000-8000-0000000000c1', 'c8670000-0000-4000-8000-0000000000c5', 'c8670000-0000-4000-8000-0000000000c2',
   'cash', 100000, 'succeeded', 'up3867-cash');
select set_config('request.jwt.claim.sub', 'c8670000-0000-4000-8000-0000000000a1', false);
set role authenticated;
select public.change_order_save('c8670000-0000-4000-8000-0000000000c6', 'c8670000-0000-4000-8000-0000000000c4',
                                jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('id', 'a', 'name', 'Downspout', 'quantity', 1, 'unitPriceCents', -20000))),
                                'Took off a line', -20000);
reset role;
reset request.jwt.claim.sub;
