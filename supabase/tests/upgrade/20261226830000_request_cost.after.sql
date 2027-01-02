-- С15: each lead's requests by day — channel, number, price, what the service said — and its own price, which is what it was; then the services and the phones go on
do $$
declare r record; v text; co constant uuid := 'c8400000-0000-4000-8000-000000000001';
begin
  for r in select * from (values
      ('b1', 'up TT up-1 3000/3000, up Angi up-1a 3500/3500 = 6500'), ('b2', 'up Site own 2500/-, up Site up-2 3000/3000 = 5500'), ('b3', 'up TT up-3 2000/3000, up TT up-3a 0/3500 = 2000'),
      ('b4', 'up TT up-4 3000/- = 3000'), ('b5', 'none = 0'), ('b6', 'up Site own -/- = -'), ('b7', '- own 1200/- = 1200'), ('b8', 'up TT up-8 4500/3000 = 4500'), ('b9', 'up Angi event 1000/- = 1000'),
      ('ba', 'none = 0'), ('bb', 'up TT up-a 1800/- = 1800'), ('bc', 'up Site up-c 3000/3000 = 3000'), ('bd', 'up Angi up-d 3500/3500 = 3500'), ('be', 'up TT up-e 1500/- = 1500'), ('bf', 'up Site own -/- = 0'),
      ('c1', 'up TT up-f 3000/3000 = 3000'), ('c2', 'up TT up-i 2000/2000 = 2000'), ('c3', 'up TT up-j 3000/3000, up TT up-l 0/-, up TT up-k 3500/- = 6500'), ('c4', 'up Angi up-g 3500/3500 = 3500'), ('c5', 'up TT up-h 3000/3000 = 3000')) w(x, want) loop
    select case when count(q.id) = 0 then 'none' else string_agg(format('%s %s %s/%s', coalesce(s.name, '-'), case q.provider_ref when 'lead:' || l.id then 'own' when 'event:' || l.intake_event_id then 'event' else q.provider_ref end,
             coalesce(q.cost_cents::text, '-'), coalesce(q.sent_cents::text, '-')), ', ' order by q.received_at) end || ' = ' || coalesce((select k.cost_cents::text from public.lead_costs k where k.lead_id = l.id), '-') into v
      from public.leads l left join public.lead_provider_requests q on q.lead_id = l.id left join public.lead_sources s on s.id = q.source_id
     where l.id = ('c8400000-0000-4000-8000-0000000000' || r.x)::uuid group by l.id;
    if v is distinct from r.want then raise exception 'T840 upgrade: lead % is «%», not «%»', r.x, v, r.want; end if;
  end loop;
  if exists (select 1 from public.lead_provider_requests q join public.leads l on l.id = q.lead_id where q.company_id = co and q.provider = 'manual' and q.received_at <> l.received_at) then
    raise exception 'T840 upgrade: a request by hand is of its lead''s day';
  end if;
  -- С15: the lead in the Trash comes again with its number — not paid twice
  v := public.intake_submit('webhook', repeat('b', 64), 'up:again', repeat('a', 64), null, '{"phone":"+13235558499","provider":"thumbtack","provider_ref":"up-4","cost_cents":"3000"}', '{}') ->> 'status';
  if v <> 'accepted' or (select sum(cost_cents) from public.lead_provider_requests where company_id = co and provider_ref = 'up-4') <> 3000
     or (select cost_cents from public.lead_costs where lead_id = 'c8400000-0000-4000-8000-0000000000b4') <> 0 then
    raise exception 'T840 upgrade: the number of a lead in the Trash again: %', v;
  end if;
  -- the price the service tells late is in the office's sum already
  perform public.intake_submit('webhook', repeat('c', 64), 'up:late', repeat('b', 64), null, '{"phone":"+13235558498","provider":"angi","provider_ref":"up-k","cost_cents":"3500"}', '{}');
  perform public.intake_submit('webhook', repeat('c', 64), 'up:late2', repeat('d', 64), null, '{"phone":"+13235558498","provider":"angi","provider_ref":"up-l","cost_cents":"2000"}', '{}');
  if (select cost_cents from public.lead_costs where lead_id = 'c8400000-0000-4000-8000-0000000000c3') <> 6500 then
    raise exception 'T840 upgrade: a price told late is not added to the office''s sum';
  end if;
  -- an older build writes the price of a lead, as before
  insert into public.lead_costs (lead_id, company_id, cost_cents) values ('c8400000-0000-4000-8000-0000000000b2', co, 5000) on conflict (lead_id) do update set cost_cents = excluded.cost_cents;
  if (select string_agg(cost_cents::text, ' ' order by received_at) from public.lead_provider_requests where lead_id = 'c8400000-0000-4000-8000-0000000000b2') <> '2500 2500' then
    raise exception 'T840 upgrade: an older build''s price is spread over the requests';
  end if;
end $$;
do $$
declare r record;
begin
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'c8400000-0000-4000-8000-000000000001');
  end loop;
  delete from public.companies where id = 'c8400000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end $$;
\echo 'upgrade 20261226830000_request_cost ok'
