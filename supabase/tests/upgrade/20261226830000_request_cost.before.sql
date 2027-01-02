-- #5651 on a database that already has leads with prices (rule 15; spec 97 §6.1, С15). Leads b1…bf, c1…c5; prices are made up
insert into public.companies (id, name) values ('c8400000-0000-4000-8000-000000000001', 'T840 upgrade co');
insert into public.lead_sources (id, company_id, name, kind) values
  ('c8400000-0000-4000-8000-0000000000a0', 'c8400000-0000-4000-8000-000000000001', 'up Site', 'own'),
  ('c8400000-0000-4000-8000-0000000000a1', 'c8400000-0000-4000-8000-000000000001', 'up TT', 'marketplace'),
  ('c8400000-0000-4000-8000-0000000000a2', 'c8400000-0000-4000-8000-000000000001', 'up Angi', 'marketplace');
insert into public.intake_endpoints (id, company_id, kind, token_hash, token_hint, source_id) values
  ('c8400000-0000-4000-8000-0000000000e1', 'c8400000-0000-4000-8000-000000000001', 'webhook', repeat('b', 64), 'bbbb', 'c8400000-0000-4000-8000-0000000000a1'),
  ('c8400000-0000-4000-8000-0000000000e2', 'c8400000-0000-4000-8000-000000000001', 'webhook', repeat('c', 64), 'cccc', 'c8400000-0000-4000-8000-0000000000a2');
create function pg_temp.up(p_x text) returns uuid language sql as $$ select ('c8400000-0000-4000-8000-0000000000' || p_x)::uuid $$;
insert into public.leads (id, company_id, source_id, contact_name, phone, provider, provider_ref, received_at, deleted_at)
select pg_temp.up(x), pg_temp.up('01'), pg_temp.up(s), 'Up ' || x, '+132355584' || lpad(row_number() over ()::text, 2, '0'), case when ref is not null then 'thumbtack' end, ref, '2026-12-20 20:00+00', case when trash then now() end
  from (values ('b1', 'a1', 'up-1', false),   -- Thumbtack $30, then Angi $35
               ('b2', 'a0', null, false),     -- the site $25, then Thumbtack $30
               ('b3', 'a1', 'up-3', false),   -- $30 and $35, the office put $20
               ('b4', 'a1', 'up-4', true),    -- in the Trash, $30, its request was passed over
               ('b5', 'a1', 'up-1', true),    -- in the Trash, its number is b1's now: $30 was paid once
               ('b6', 'a0', null, false),     -- by hand, no price
               ('b7', null, null, true),      -- by hand, no source, $12, in the Trash
               ('b8', 'a1', 'up-8', false),   -- $30, the office put $45
               ('b9', 'a2', null, false),     -- Zapier without a number, $10
               ('ba', 'a1', 'up-a', true),    -- two of one number, both in the Trash, $18 each
               ('bb', 'a1', 'up-a', true),
               ('bc', 'a0', 'up-c', true),    -- the source put right; $30 and $35, in the Trash; the second one's number came again and is bd's
               ('bd', 'a2', 'up-d', false),
               ('be', 'a1', 'up-e', false),   -- no price came, the office put $15
               ('bf', 'a0', null, false),     -- a price that was taken away
               ('c1', 'a1', 'up-f', false),   -- $30 and $35; in the Trash the second one's number became c4's; restored, the office put $30
               ('c2', 'a1', 'up-h', true),    -- no price and Angi $20; in the Trash its number came again with $30: it is c5's
               ('c3', 'a1', 'up-j', false),   -- $30 and two without a price, the office put $65
               ('c4', 'a2', 'up-g', false), ('c5', 'a1', 'up-h', false)
       ) v(x, s, ref, trash);
update public.leads set received_at = '2026-12-25 20:00+00' where id = pg_temp.up('bb');
insert into public.intake_events (id, company_id, endpoint_id, event_key, payload_hash, status, lead_id, payload) values
  (pg_temp.up('f1'), pg_temp.up('01'), pg_temp.up('e2'), 'up:1', repeat('1', 64), 'merged', pg_temp.up('b1'), '{"provider":"angi","provider_ref":"up-1a"}'),
  (pg_temp.up('f9'), pg_temp.up('01'), pg_temp.up('e2'), 'up:9', repeat('9', 64), 'accepted', pg_temp.up('b9'), '{}'),
  (pg_temp.up('fc'), pg_temp.up('01'), pg_temp.up('e1'), 'up:c', repeat('3', 64), 'accepted', pg_temp.up('bc'), '{"provider":"thumbtack","provider_ref":"up-c"}'),
  (pg_temp.up('fd'), pg_temp.up('01'), pg_temp.up('e1'), 'up:d', repeat('4', 64), 'merged', pg_temp.up('bc'), '{"provider":"Thumbtack","provider_ref":"up-d"}'),
  (pg_temp.up('fe'), pg_temp.up('01'), pg_temp.up('e1'), 'up:g', repeat('5', 64), 'merged', pg_temp.up('c1'), '{"provider":"thumbtack","provider_ref":"up-g"}');
update public.leads set intake_event_id = pg_temp.up('f9') where id = pg_temp.up('b9');
insert into public.lead_provider_requests (company_id, lead_id, provider, provider_ref, cost_cents, intake_event_id, received_at)
select pg_temp.up('01'), pg_temp.up(x), p, ref, c, case when e is not null then pg_temp.up(e) end, d::timestamptz
  from (values ('b1', 'thumbtack', 'up-1', 3000, null, '2026-12-20 20:00+00'), ('b1', 'angi', 'up-1a', 3500, 'f1', '2027-01-02 20:00+00'),
               ('b2', 'thumbtack', 'up-2', 3000, null, '2026-12-28 20:00+00'),
               ('b3', 'thumbtack', 'up-3', 3000, null, '2026-12-20 20:00+00'), ('b3', 'angi', 'up-3a', 3500, null, '2026-12-28 20:00+00'),
               ('b8', 'thumbtack', 'up-8', 3000, null, '2026-12-20 20:00+00'), ('bc', 'thumbtack', 'up-c', 3000, 'fc', '2026-12-20 20:00+00'),
               ('bd', 'thumbtack', 'up-d', 3500, null, '2026-12-28 20:00+00'), ('be', 'thumbtack', 'up-e', null, null, '2026-12-20 20:00+00'),
               ('c1', 'thumbtack', 'up-f', 3000, null, '2026-12-20 20:00+00'), ('c4', 'thumbtack', 'up-g', 3500, null, '2026-12-28 20:00+00'),
               ('c2', 'angi', 'up-i', 2000, null, '2026-12-21 20:00+00'), ('c5', 'thumbtack', 'up-h', 3000, null, '2026-12-28 20:00+00'),
               ('c3', 'thumbtack', 'up-j', 3000, null, '2026-12-20 20:00+00'), ('c3', 'angi', 'up-k', null, null, '2026-12-28 20:00+00'), ('c3', 'angi', 'up-l', null, null, '2026-12-22 20:00+00')) v(x, p, ref, c, e, d);
insert into public.lead_costs (lead_id, company_id, cost_cents, origin, deleted_at)
select pg_temp.up(x), pg_temp.up('01'), c, 'provider', case when x = 'bf' then now() end
  from (values ('b1', 6500), ('b2', 5500), ('b3', 2000), ('b4', 3000), ('b5', 3000), ('b7', 1200), ('b8', 4500), ('b9', 1000), ('ba', 1800), ('bb', 1800), ('bc', 6500), ('bd', 3500), ('be', 1500), ('bf', 4000),
               ('c1', 3000), ('c2', 2000), ('c3', 6500), ('c4', 3500), ('c5', 3000)) v(x, c);
