-- #5651 (docs/specs/97-connections.md §6.1): a request is the unit of spending. A person who wrote from two services is one lead, and each price is its own
-- channel's: it used to be added to the lead, so the second service's price lay on the first one's source.
-- * lead_provider_requests.source_id — the channel of the request; .sent_cents — the price the service named, when the office typed another one both are shown.
-- * Every lead has a request: one made by hand or by the site — provider 'manual', its number is 'lead:' and the lead's id; a webhook's without a service's
--   number — 'event:' and the event's id (a person chooses the id of his lead: without the words the two could be one number).
--   The day, the price and the channel of a request are never written over by the same number coming again: only its lead changes.
-- * lead_costs.cost_cents = the sum of the prices of the lead's requests, kept by the server (t80_request_cost). The functions write requests only. What a
--   phone writes there (an upsert, today's and older builds) is spread over the requests (t80_lead_cost_typed).
-- * The leads that were there get their requests, the ones in the Trash too; a lead whose sum is not its price stops the migration.
-- The refunds (`refunded_*`) are the next PR: app.lead_cost_spread says where they are to be counted.
-- Rule 16: columns, functions and triggers are added, every signature stays; today's app reads and writes lead_costs as before.
-- Order of locks, everywhere: the lead → lead_costs → its requests (app.lead_cost_lock), so a phone and a service at one moment wait, never deadlock.
set local lock_timeout = '5s';
-- the same order here, and nobody writes a price between the move and the triggers (the file is one transaction)
do $$ begin lock table public.leads, public.lead_costs, public.lead_provider_requests in share row exclusive mode; end $$;

-- ---- 1. The columns -----------------------------------------------------------------------------------------------------------------
alter table public.lead_provider_requests
  add column source_id uuid,                                            -- null: the lead has no source
  add column sent_cents bigint check (sent_cents >= 0),                 -- what the service named; cost_cents is what counts
  add foreign key (company_id, source_id) references public.lead_sources (company_id, id);
create index lead_provider_requests_source_idx on public.lead_provider_requests (company_id, source_id);

-- ---- 2. The one rule ----------------------------------------------------------------------------------------------------------------
-- whoever changes the prices of a lead holds its row first. No key update: a new visit or a file of the lead does not wait
create function app.lead_cost_lock(p_company uuid, p_leads uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.leads l where l.company_id = p_company and l.id = any (p_leads) order by l.id for no key update;
end;
$$;
revoke all on function app.lead_cost_lock(uuid, uuid[]) from public, anon, authenticated;

-- the request the lead began with: of its own number, else made with it. A held request taken later may be of an earlier day
create function app.lead_first_request(p_company uuid, p_lead uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select r.id from public.lead_provider_requests r join public.leads l on l.company_id = r.company_id and l.id = r.lead_id
   where r.company_id = p_company and r.lead_id = p_lead
   order by (r.provider = l.provider and r.provider_ref = l.provider_ref) is true desc, (r.provider = 'manual' and r.provider_ref = 'lead:' || l.id) desc,
            (r.intake_event_id = l.intake_event_id) is true desc, r.received_at = l.received_at desc, r.received_at, r.id
   limit 1;
$$;
revoke all on function app.lead_first_request(uuid, uuid) from public, anon, authenticated;

-- the lead's price is now p_want → its requests. More: it is the price of the last one that has none (so the service's own price, told later, is not added to it),
-- else the last one's. Less: from the last one, and what it cannot give — from the ones before. One statement:
-- the trigger below then sees the whole sum at once. With refunds (the next PR): «what it cannot give» is below its refund, and a sum below all of them is refused
create function app.lead_cost_spread(p_company uuid, p_lead uuid, p_want bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_first uuid := app.lead_first_request(p_company, p_lead); v_diff bigint;
begin
  select p_want - coalesce(sum(r.cost_cents), 0) into v_diff from public.lead_provider_requests r where r.company_id = p_company and r.lead_id = p_lead;
  if v_diff = 0 then return; end if;
  if v_first is null then                                     -- its requests went to another lead with their numbers, or it never had one
    insert into public.lead_provider_requests (company_id, lead_id, provider, provider_ref, source_id, cost_cents, received_at)
    select l.company_id, l.id, 'manual', 'lead:' || l.id, l.source_id, p_want, l.received_at from public.leads l where l.company_id = p_company and l.id = p_lead;
    return;
  end if;
  update public.lead_provider_requests r set cost_cents = x.now
    from (select q.id, case when v_diff > 0 then case when q.up = 1 then q.cost + v_diff else q.cost end
                            else q.cost - least(q.cost, greatest(0, -v_diff - q.before)) end as now
            from (select c.id, c.cost, row_number() over (order by c.empty desc, c.received_at desc, c.id = v_first, c.id desc) as up,
                         coalesce(sum(c.cost) over (order by c.received_at desc, c.id = v_first, c.id desc rows between unbounded preceding and 1 preceding), 0)::bigint as before
                    from (select id, coalesce(cost_cents, 0) as cost, cost_cents is null as empty, received_at from public.lead_provider_requests where company_id = p_company and lead_id = p_lead) c) q) x
   -- more: the sum is the price of every request that had none, so a price the service names later is not added (0, not empty)
   where r.id = x.id and (coalesce(r.cost_cents, 0) <> x.now or (v_diff > 0 and r.cost_cents is null));
end;
$$;
revoke all on function app.lead_cost_spread(uuid, uuid, bigint) from public, anon, authenticated;

-- ---- 3. The leads that were there ------------------------------------------------------------------------------------------------------
-- The price of a lead stays what it was. One exception: a request that was this lead's is another lead's now (this one was in the Trash when the service sent it
-- again): that payment is counted there and not a second time here — as it is from now on whenever a number moves
do $$
declare rec record; v_first uuid; v_n int; v_moved int;
begin
  create temp table request_cost_move on commit drop as
    select l.company_id, l.id as lead_id, case when k.deleted_at is null then coalesce(k.cost_cents, 0) else 0 end as was,
           (select coalesce(sum(q.cost_cents), 0)::bigint from public.lead_provider_requests q where q.company_id = l.company_id and q.lead_id = l.id) as own, null::bigint as away
      from public.leads l left join public.lead_costs k on k.lead_id = l.id;
  create unique index on request_cost_move (lead_id);

  -- the channel: the way in it came by (its event's; its details know it too), else the lead's. The lead's own request — the lead's first: a person may have put it right
  update public.lead_provider_requests q
     set sent_cents = q.cost_cents, source_id = case when x.own then coalesce(x.lead_source, x.way_in) else coalesce(x.way_in, x.lead_source) end
    from (select r.id, l.source_id as lead_source, (r.provider = l.provider and r.provider_ref = l.provider_ref) is true as own, coalesce(
                   (select p.source_id from public.intake_events e join public.intake_endpoints p on p.company_id = e.company_id and p.id = e.endpoint_id
                     where e.company_id = r.company_id and e.id = r.intake_event_id),
                   (select p.source_id from public.lead_request_details d join public.intake_endpoints p on p.company_id = d.company_id and p.id = d.endpoint_id
                     where d.company_id = r.company_id and d.provider = r.provider and d.provider_ref = r.provider_ref limit 1)) as way_in
            from public.lead_provider_requests r join public.leads l on l.company_id = r.company_id and l.id = r.lead_id) x
   where x.id = q.id;

  -- a service's lead without its request (the Trash was passed over in 20261226720000): with its own number, or its repeat would be paid twice. Two leads of
  -- one number, both in the Trash: the newest one's
  insert into public.lead_provider_requests (company_id, lead_id, provider, provider_ref, source_id, cost_cents, intake_event_id, received_at)
  select distinct on (l.company_id, l.provider, l.provider_ref) l.company_id, l.id, l.provider, l.provider_ref, l.source_id,
         nullif(greatest(0, m.was - (select coalesce(sum(q.cost_cents), 0) from public.lead_provider_requests q where q.company_id = l.company_id and q.lead_id = l.id)), 0), l.intake_event_id, l.received_at
    from public.leads l join request_cost_move m on m.lead_id = l.id
   where l.provider is not null and l.provider_ref <> ''
     and not exists (select 1 from public.lead_provider_requests q where q.company_id = l.company_id and q.provider = l.provider and q.provider_ref = l.provider_ref)
   order by l.company_id, l.provider, l.provider_ref, l.deleted_at is not null, l.received_at desc, l.id desc;

  -- the requests that were a lead's and are another's now: of its own number, or of an event of its journal. What the lead's own requests cost is never taken: the
  -- office may have put the sum right already, or the price was told only when the request was the other lead's
  update request_cost_move m set away = least(x.away, m.was - least(m.was, m.own))
    from (select lead_id, sum(cost_cents) as away
            from (select l.id as lead_id, q.id, coalesce(q.cost_cents, 0) as cost_cents from public.leads l
                    join public.lead_provider_requests q on q.company_id = l.company_id and q.provider = l.provider and q.provider_ref = l.provider_ref and q.lead_id <> l.id
                  union
                  select e.lead_id, q.id, coalesce(q.cost_cents, 0) from public.intake_events e
                    join public.lead_provider_requests q on q.company_id = e.company_id and q.provider = lower(app.intake_text(e.payload, 'provider', 30))
                     and q.provider_ref = app.intake_text(e.payload, 'provider_ref', 120) and q.lead_id <> e.lead_id
                   where e.lead_id is not null and e.payload is not null) u
           group by lead_id) x
   where x.lead_id = m.lead_id;

  -- the leads made by hand and by the site, and a webhook's without a number (by its event: the next one of the same channel is another payment)
  insert into public.lead_provider_requests (company_id, lead_id, provider, provider_ref, source_id, intake_event_id, received_at)
  select l.company_id, l.id, case when p.kind = 'webhook' then coalesce(l.provider, 'manual') else 'manual' end,
         case when p.kind = 'webhook' then 'event:' || e.id else 'lead:' || l.id end, l.source_id, e.id, l.received_at
    from public.leads l
    left join public.intake_events e on e.company_id = l.company_id and e.id = l.intake_event_id
    left join public.intake_endpoints p on p.company_id = e.company_id and p.id = e.endpoint_id
   where l.provider is null or coalesce(l.provider_ref, '') = '';

  -- the price of a lead and its requests: more — the rest is the price of one that has none (the first one, when it is so), else the first one's; less — from the last one back
  for rec in
    select m.company_id, m.lead_id, greatest(0, m.was - coalesce(m.away, 0)) as want, s.total from request_cost_move m
      cross join lateral (select coalesce(sum(q.cost_cents), 0)::bigint as total from public.lead_provider_requests q where q.company_id = m.company_id and q.lead_id = m.lead_id) s
     where greatest(0, m.was - coalesce(m.away, 0)) <> s.total
  loop
    v_first := app.lead_first_request(rec.company_id, rec.lead_id);
    if rec.want > rec.total then
      v_first := (select q.id from public.lead_provider_requests q where q.company_id = rec.company_id and q.lead_id = rec.lead_id
                   order by q.cost_cents is null desc, q.id = v_first desc, q.received_at desc, q.id desc limit 1);
    end if;
    if rec.want > rec.total and v_first is not null then
      update public.lead_provider_requests set cost_cents = coalesce(cost_cents, 0) + case when id = v_first then rec.want - rec.total else 0 end
       where company_id = rec.company_id and lead_id = rec.lead_id and (id = v_first or cost_cents is null);
    else
      perform app.lead_cost_spread(rec.company_id, rec.lead_id, rec.want);
    end if;
  end loop;

  -- paid for once and counted at the other lead; a price that was taken away is no price
  update public.lead_costs k set cost_cents = greatest(0, m.was - coalesce(m.away, 0)), refunded_cents = least(k.refunded_cents, greatest(0, m.was - coalesce(m.away, 0)))
    from request_cost_move m
   where k.lead_id = m.lead_id and (m.away is not null or k.deleted_at is not null) and k.cost_cents <> greatest(0, m.was - coalesce(m.away, 0));
  get diagnostics v_moved = row_count;

  -- lead by lead: the requests = the price there is now = the price there was, less what is counted at another lead
  -- The answer of this file is printed in a public log: how many, never which and how much
  select count(*) into v_n
    from request_cost_move m
    left join public.lead_costs k on k.lead_id = m.lead_id
    cross join lateral (select coalesce(sum(q.cost_cents), 0)::bigint as total, count(*) as requests from public.lead_provider_requests q where q.company_id = m.company_id and q.lead_id = m.lead_id) s
   where s.total <> coalesce(k.cost_cents, 0) or s.total <> greatest(0, m.was - coalesce(m.away, 0)) or (s.requests = 0 and m.away is null);
  if v_n > 0 then
    raise exception 'request cost: % leads do not add up, nothing is changed', v_n using hint = 'the leads whose price is not the sum of their requests: select l.id, k.cost_cents, sum(r.cost_cents) '
      'from public.leads l left join public.lead_costs k on k.lead_id = l.id left join public.lead_provider_requests r on r.lead_id = l.id group by 1, 2 having coalesce(k.cost_cents, 0) <> coalesce(sum(r.cost_cents), 0)';
  end if;
  raise notice 'request cost: % leads add up, % of them counted at another lead or taken away', (select count(*) from request_cost_move), v_moved;
end $$;

-- ---- 4. Kept from now on -----------------------------------------------------------------------------------------------------------------
-- a price of a request changed → the lead's sum. The row is written only when it is another sum, so the trigger of lead_costs below has nothing to spread
create function app.lead_cost_recount(p_company uuid, p_lead uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_sum bigint; v_sent boolean;
begin
  perform app.lead_cost_lock(p_company, array[p_lead]);
  select coalesce(sum(r.cost_cents), 0), coalesce(bool_or(r.sent_cents is not null and r.cost_cents > 0), false) into v_sum, v_sent
    from public.lead_provider_requests r where r.company_id = p_company and r.lead_id = p_lead;
  update public.lead_costs k set cost_cents = v_sum, refunded_cents = least(k.refunded_cents, v_sum), deleted_at = null
   where k.lead_id = p_lead and k.company_id = p_company and k.cost_cents <> v_sum;
  if v_sum > 0 then
    insert into public.lead_costs (lead_id, company_id, cost_cents, origin) values (p_lead, p_company, v_sum, case when v_sent then 'provider' else 'manual' end)
    on conflict (lead_id) do nothing;
  end if;
end;
$$;
revoke all on function app.lead_cost_recount(uuid, uuid) from public, anon, authenticated;

create function app.tg_request_cost()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform app.lead_cost_recount(old.company_id, old.lead_id);
  elsif tg_op = 'INSERT' then
    if new.cost_cents > 0 then perform app.lead_cost_recount(new.company_id, new.lead_id); end if;
  elsif new.lead_id <> old.lead_id then
    perform app.lead_cost_recount(old.company_id, old.lead_id);
    perform app.lead_cost_recount(new.company_id, new.lead_id);
  elsif new.cost_cents is distinct from old.cost_cents then
    perform app.lead_cost_recount(new.company_id, new.lead_id);
  end if;
  return null;
end;
$$;
revoke all on function app.tg_request_cost() from public, anon, authenticated;
create trigger t80_request_cost after insert or update of cost_cents, lead_id or delete on public.lead_provider_requests
  for each row execute function app.tg_request_cost();

-- who changed a price, a channel, a lead of a request: the owner and the admin read it, as the invoices' journal
create trigger t90_audit after update of cost_cents, source_id, lead_id, received_at or delete on public.lead_provider_requests
  for each row execute function app.tg_audit();

-- a phone writes the lead's price (apps/mobile/src/cloud/ops.ts: lead.add, lead.cost — an upsert of lead_id, company_id, cost_cents). Before: the lead is locked
-- first (an upsert's row is taken after this); after: the access rules have passed it, the difference goes to the requests. The recount writes the sum itself
create function app.tg_lead_cost_typed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_when = 'BEFORE' then
    if tg_op = 'UPDATE' and new.lead_id <> old.lead_id then
      raise exception 'a price does not move to another lead' using errcode = '42501';
    end if;
    perform app.lead_cost_lock(new.company_id, array[new.lead_id]);
    if new.deleted_at is not null then new.cost_cents := 0; end if;
    return new;
  end if;
  perform app.lead_cost_spread(new.company_id, new.lead_id, new.cost_cents);
  return null;
end;
$$;
revoke all on function app.tg_lead_cost_typed() from public, anon, authenticated;
create trigger t05_lead_cost_lock before insert or update on public.lead_costs for each row execute function app.tg_lead_cost_typed();
create trigger t80_lead_cost_typed after insert or update on public.lead_costs for each row execute function app.tg_lead_cost_typed();

-- a lead made by hand has its request at once, without a price (the intake writes its own: app.intake_make_lead); its source put right → the first request's channel
create function app.tg_lead_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lead_provider_requests (company_id, lead_id, provider, provider_ref, source_id, received_at)
    values (new.company_id, new.id, 'manual', 'lead:' || new.id, new.source_id, new.received_at)
    on conflict (company_id, provider, provider_ref) do nothing;
  else
    update public.lead_provider_requests set source_id = new.source_id
     where id = app.lead_first_request(new.company_id, new.id) and source_id is distinct from new.source_id;
  end if;
  return null;
end;
$$;
revoke all on function app.tg_lead_request() from public, anon, authenticated;
create trigger t88_lead_request after insert on public.leads for each row when (new.intake_event_id is null) execute function app.tg_lead_request();
create trigger t88_lead_request_source after update of source_id on public.leads
  for each row when (new.source_id is distinct from old.source_id) execute function app.tg_lead_request();

-- ---- 5. The intake writes requests ---------------------------------------------------------------------------------------------------------
-- a request and its lead (the signature of 20261226720000). Its day is when it came, not when a person took it; its channel — the way in
create or replace function app.intake_add_request(p_company uuid, p_lead uuid, p_provider text, p_ref text, p_cost bigint, p_event uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.lead_provider_requests; m public.lead_provider_requests; v_at timestamptz; v_source uuid;
begin
  select e.received_at, p.source_id into v_at, v_source
    from public.intake_events e join public.intake_endpoints p on p.company_id = e.company_id and p.id = e.endpoint_id where e.company_id = p_company and e.id = p_event;
  select * into r from public.lead_provider_requests where company_id = p_company and provider = p_provider and provider_ref = p_ref;
  perform app.lead_cost_lock(p_company, array[p_lead, r.lead_id]);
  select * into r from public.lead_provider_requests where company_id = p_company and provider = p_provider and provider_ref = p_ref;
  if r.id is not null and r.lead_id = p_lead then return; end if;      -- what it lacked: app.intake_fill_request
  -- the person was written down by hand from the same channel before the service's request came: that is this very payment
  select * into m from public.lead_provider_requests
   where company_id = p_company and lead_id = p_lead and provider = 'manual' and provider_ref = 'lead:' || p_lead and source_id = coalesce(r.source_id, v_source);
  if r.id is not null then
    -- the number came again, its lead is in the Trash: only the lead changes, the day and the price never; both sums are counted again. An empty price is filled once.
    -- The office's own price is the stronger one: whoever holds the link cannot put another in its place; sent_cents keeps what the service said
    if m.id is not null then delete from public.lead_provider_requests where id = m.id; end if;
    update public.lead_provider_requests
       set lead_id = p_lead, cost_cents = coalesce(m.cost_cents, cost_cents, p_cost), sent_cents = coalesce(sent_cents, p_cost) where id = r.id;
  elsif m.id is not null then
    -- the number is given to it, no second price: an empty one is filled, the office's own stays and sent_cents keeps what the service said
    update public.lead_provider_requests
       set provider = p_provider, provider_ref = p_ref, cost_cents = coalesce(cost_cents, p_cost), sent_cents = p_cost, intake_event_id = coalesce(intake_event_id, p_event)
     where id = m.id;
  else
    insert into public.lead_provider_requests (company_id, lead_id, provider, provider_ref, source_id, cost_cents, sent_cents, intake_event_id, received_at)
    values (p_company, p_lead, p_provider, p_ref, v_source, p_cost, p_cost, p_event, coalesce(v_at, now()));
  end if;
end;
$$;
revoke all on function app.intake_add_request(uuid, uuid, text, text, bigint, uuid) from public, anon, authenticated;

-- the same request again with what it lacked (the body of 20261226720000): an empty phone and an empty price are filled in, once; what is there is not touched.
-- #5651: the price is the request's, the lead's sum follows; a price the office typed meanwhile is on the request already, so nothing is added to it
create or replace function app.intake_fill_request(p_company uuid, p_lead uuid, p_provider text, p_ref text, p_phone text, p_cost bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.leads; v_person uuid;
begin
  if p_cost is not null then
    perform app.lead_cost_lock(p_company, array[p_lead]);
    update public.lead_provider_requests set cost_cents = coalesce(cost_cents, p_cost), sent_cents = coalesce(sent_cents, p_cost)
     where company_id = p_company and lead_id = p_lead and provider = p_provider and provider_ref = p_ref and (cost_cents is null or sent_cents is null);
  end if;
  if p_phone is null then return; end if;
  update public.leads set phone = p_phone where id = p_lead and company_id = p_company and coalesce(btrim(phone), '') = '' returning * into l;
  if l.id is null or l.customer_id is not null then return; end if;  -- a client's own people are not touched
  select c.id into v_person from public.contacts c where c.company_id = p_company and c.lead_id = p_lead and c.customer_id is null and c.is_primary and c.deleted_at is null;
  if v_person is null then
    perform app.add_lead_main_person(l);
  elsif not exists (select 1 from public.contact_phones p where p.contact_id = v_person and p.deleted_at is null) then
    update public.contacts set phone = p_phone where id = v_person;
    insert into public.contact_phones (company_id, contact_id, number, label, is_primary, position) values (p_company, v_person, p_phone, 'mobile', true, 0);
  end if;
end;
$$;
revoke all on function app.intake_fill_request(uuid, uuid, text, text, text, bigint) from public, anon, authenticated;

-- ---- 6. The lead of a request (the body of 20261226800000) ----------------------------------------------------------------------------------
create or replace function app.intake_make_lead(p_ep public.intake_endpoints, p_event uuid, p_payload jsonb, p_consent boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := app.intake_text(p_payload, 'phone', 40);
  v_email text := lower(app.intake_text(p_payload, 'email', 254));
  v_lang text := lower(app.intake_text(p_payload, 'language', 5));
  v_cost bigint;
  v_open uuid; v_lead uuid; v_parse text := 'ok';
  v_provider text := lower(app.intake_text(p_payload, 'provider', 30));
  v_ref text;                                                 -- the service's number of this request (#5588)
  v_by text; v_num text;                                      -- #5651: whose request it is and its number, the event's own when the service gave none
  -- #5290: a repeat request — where and what this time
  v_street text := app.intake_text(p_payload, 'address', 200);
  v_ask jsonb; v_other boolean := false; v_fresh boolean := false; v_today int;
begin
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := null; end if;
  if app.phone_key(v_phone) is null then v_phone := null; end if;
  if v_provider is not null and v_provider !~ '^[a-z][a-z0-9_]{0,29}$' then v_provider := null; v_parse := 'needs_review'; end if;
  if v_provider = 'manual' then v_provider := null; end if;   -- #5651: our own word for a request without a service's number
  if v_provider is not null then v_ref := app.intake_text(p_payload, 'provider_ref', 120); end if;
  if v_phone is null and v_email is null then
    -- #5588: a service's numbered request is a paid lead and can be answered there: taken, to be checked by a person. Nobody to compare it
    -- with (below: app.intake_open_lead and app.intake_customer look at the phone and the email only) — never joined by the name
    if p_ep.kind <> 'webhook' or v_ref is null then
      return jsonb_build_object('status', 'invalid', 'reason', 'no_contact');
    end if;
    v_parse := 'needs_review';
  end if;
  -- #5062: a request without a language has none — the company's is not the client's choice (the documents go in it anyway)
  if v_lang not in ('en', 'es', 'ru') then v_lang := null; end if;
  -- a price from the provider: whole cents, $0..$500; anything else → no price, the lead marked for review
  if p_payload ? 'cost_cents' then
    begin
      v_cost := (p_payload ->> 'cost_cents')::bigint;
    exception when others then v_cost := null;
    end;
    if v_cost is null or v_cost < 0 or v_cost > 50000 or (p_payload ->> 'cost_cents') !~ '^\d+$' then
      v_cost := null; v_parse := 'needs_review';
    end if;
  end if;

  v_by := coalesce(v_provider, 'manual');
  v_num := coalesce(v_ref, 'event:' || p_event);

  -- the service's request already came (a replay with another event key): its lead, nothing new — the price was counted then. It may be
  -- the second request of a person's open lead (#5588): the lead's own number is another one
  if v_ref is not null then
    select l.id into v_open from public.lead_provider_requests r join public.leads l on l.id = r.lead_id and l.company_id = r.company_id
     where r.company_id = p_ep.company_id and r.provider = v_provider and r.provider_ref = v_ref and l.deleted_at is null;
    if v_open is null then
      select l.id into v_open from public.leads l
       where l.company_id = p_ep.company_id and l.provider = v_provider and l.provider_ref = v_ref and l.deleted_at is null;
    end if;
    if v_open is not null then
      -- #5651: the number may still be on a lead in the Trash (this one has it as its own): it comes here, its price and day as they were
      perform app.intake_add_request(p_ep.company_id, v_open, v_provider, v_ref, v_cost, p_event);
      perform app.intake_fill_request(p_ep.company_id, v_open, v_provider, v_ref, v_phone, v_cost);
      return jsonb_build_object('status', 'merged', 'lead_id', v_open, 'reason', 'provider_ref');
    end if;
  end if;

  -- the same person's open lead: a feed event, nothing else changes on it — anyone may type a phone. The event keeps where and what they
  -- ask this time (#5290) and says when the address is another one. ≤ 3 a day; up to 10 while each brings an address not heard yet
  v_open := app.intake_open_lead(p_ep.company_id, v_phone, v_email, app.intake_text(p_payload, 'name', 120));
  if v_open is not null then
    -- #5588: the second request is paid for too, past the day's events as well. #5651: it is a request of its own channel, day and price. Without a service's
    -- number (Zapier, a site) it is one when it names a price or comes from a channel this lead did not have
    if v_ref is not null or (p_ep.kind = 'webhook' and v_cost > 0)
       or not exists (select 1 from public.lead_provider_requests r where r.company_id = p_ep.company_id and r.lead_id = v_open and r.source_id = p_ep.source_id) then
      -- more than 10 requests of one person in a day: a person looks before their prices count (taken by hand — no limit)
      if (select count(*) from public.lead_provider_requests r where r.company_id = p_ep.company_id and r.lead_id = v_open and r.provider_ref <> 'lead:' || v_open
            and r.received_at > now() - interval '1 day') < 10
         or exists (select 1 from public.intake_events e where e.id = p_event and e.status = 'held') then
        perform app.intake_add_request(p_ep.company_id, v_open, v_by, v_num, case when p_ep.kind = 'webhook' then v_cost end, p_event);
      elsif v_ref is not null or (p_ep.kind = 'webhook' and v_cost > 0) then
        return jsonb_build_object('status', 'held', 'reason', 'lead_limit');
      end if;
    end if;
    if v_parse = 'needs_review' and p_ep.kind = 'webhook' then  -- its price was not read: to be checked on the lead
      update public.leads set parse_status = 'needs_review' where id = v_open and parse_status is distinct from 'needs_review';
    end if;
    v_ask := jsonb_strip_nulls(jsonb_build_object(
      'address', v_street, 'city', app.intake_text(p_payload, 'city', 80), 'state', upper(app.intake_text(p_payload, 'state', 2)),
      'zip', app.intake_text(p_payload, 'zip', 10),
      'service', coalesce(app.intake_text(p_payload, 'service', 120), (select s.name from public.service_categories s
         where s.company_id = p_ep.company_id and s.archived_at is null and s.id::text = app.intake_text(p_payload, 'category_id', 36)))));
    if v_street is not null then
      -- the lead's own place: its property's, else as first typed. None known — not «another», but still not heard before
      select l_street is not null and not v_same, not v_same
        into v_other, v_fresh
        from (select nullif(app.address_words(coalesce(p.address_line1, l.address_line1)), '') as l_street,
                     app.same_place(coalesce(p.address_line1, l.address_line1),
                                    case when p.id is null then l.address_city else p.address_city end,
                                    case when p.id is null then l.address_zip else p.address_zip end,
                                    v_street, v_ask ->> 'city', v_ask ->> 'zip') as v_same
                from public.leads l left join public.properties p on p.id = l.property_id and p.company_id = l.company_id
               where l.id = v_open) x;
    end if;
    select count(*), v_fresh and not coalesce(bool_or(app.same_place(a.meta ->> 'address', a.meta ->> 'city', a.meta ->> 'zip',
                                                                     v_street, v_ask ->> 'city', v_ask ->> 'zip')), false)
      into v_today, v_fresh
      from public.activities a where a.company_id = p_ep.company_id and a.subject_type = 'lead'
       and a.subject_id = v_open and a.kind = 'intake' and a.at > now() - interval '1 day';
    if v_today < 3 or (v_fresh and v_today < 10) then
      insert into public.activities (company_id, subject_type, subject_id, kind, direction, body, meta, actor_id)
      values (p_ep.company_id, 'lead', v_open, 'intake', 'in', app.intake_text(p_payload, 'message', 2000),
              jsonb_build_object('event', p_event::text, 'unconfirmed', '1', 'endpoint', p_ep.kind) || v_ask
                || case when v_other then '{"other_address":"1"}'::jsonb else '{}'::jsonb end, null);
      return jsonb_build_object('status', 'merged', 'lead_id', v_open);
    end if;
    return jsonb_build_object('status', 'merged', 'lead_id', v_open, 'reason', 'repeat_cap');
  end if;

  insert into public.leads (company_id, source_id, service_category_id, customer_id, contact_name, phone, email,
                            address_line1, address_city, address_state, address_zip, service_requested, message, language,
                            utm, assigned_to, provider, provider_ref, parse_status, intake_event_id, cost_origin)
  values (p_ep.company_id, p_ep.source_id,
          coalesce(p_ep.service_category_id, (select s.id from public.service_categories s
             where s.company_id = p_ep.company_id and s.archived_at is null
               and s.id::text = app.intake_text(p_payload, 'category_id', 36)),
             -- #5633: a service names its own kind of work — the company's, when it is surely that one
             case when v_provider is not null then app.intake_category(p_ep.company_id, app.intake_text(p_payload, 'service', 120)) end),
          app.intake_customer(p_ep.company_id, v_phone, v_email),
          app.intake_text(p_payload, 'name', 120), v_phone, v_email,
          app.intake_text(p_payload, 'address', 200), app.intake_text(p_payload, 'city', 80),
          upper(app.intake_text(p_payload, 'state', 2)), app.intake_text(p_payload, 'zip', 10),
          app.intake_text(p_payload, 'service', 120), app.intake_text(p_payload, 'message', 2000), v_lang,
          case when jsonb_typeof(p_payload -> 'utm') = 'object' then
            (select jsonb_object_agg(k, left(v, 200)) from jsonb_each_text(p_payload -> 'utm') u(k, v)
              where k in ('utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid', 'landing_page', 'referrer'))
          end,
          app.intake_assignee(p_ep.company_id), v_provider,
          v_ref,
          v_parse, p_event, case when v_cost is not null then 'provider' end)
  returning id into v_lead;
  -- #5651: every lead has its first request, with a price or without one; public.lead_costs follows it by itself. A site's — by the lead's own number
  if p_ep.kind = 'form' then v_by := 'manual'; v_num := 'lead:' || v_lead; end if;
  perform app.intake_add_request(p_ep.company_id, v_lead, v_by, v_num, v_cost, p_event);
  -- the person agreed to texts in the form (the box is shown only when the company turned it on)
  if p_consent then
    update public.contacts set sms_consent_status = 'opted_in'
     where company_id = p_ep.company_id and lead_id = v_lead and is_primary and deleted_at is null;
  end if;
  return jsonb_build_object('status', 'accepted', 'lead_id', v_lead);
end;
$$;
revoke all on function app.intake_make_lead(public.intake_endpoints, uuid, jsonb, boolean) from public, anon, authenticated;

-- ---- 7. «manual» is our own word --------------------------------------------------------------------------------------------------------------
-- a service that calls itself so gave no name and no number: the same key with other fields is refused, as any request without a number
create function app.intake_own_word(p_payload jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_payload) = 'object' and lower(app.intake_text(p_payload, 'provider', 30)) = 'manual' then p_payload - 'provider' - 'provider_ref' else p_payload end;
$$;
revoke all on function app.intake_own_word(jsonb) from public, anon, authenticated;

-- the pipeline (the body of 20261226720000 and the first line)
create or replace function app.intake_lead(p_kind text, p_token_hash text, p_event_key text, p_payload_hash text,
                                           p_ip_hash text, p_payload jsonb, p_checks jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ep public.intake_endpoints;
  v_old public.intake_events;
  v_id uuid;
  v_status text; v_reason text; v_res jsonb; v_lead uuid;
  v_consent boolean;
  v_old_link boolean := false;
  v_bot text := coalesce(p_checks ->> 'bot', '');
  v_net text := p_checks ->> 'net';
  v_key text := p_event_key;
  v_unread text := p_checks ->> 'unread';
  v_reuse boolean := false; v_by_hand boolean := false;
begin
  p_payload := app.intake_own_word(p_payload);                -- #5651
  select e.* into ep from public.intake_endpoints e join public.companies c on c.id = e.company_id
   where e.token_hash = p_token_hash and e.kind = p_kind and e.enabled and e.deleted_at is null and c.closed_at is null;
  if ep.id is null and p_kind = 'form' then
    -- a form link changed ≤ 30 days ago: its requests are held for a person to look at, never dropped silently.
    select e.* into ep from public.intake_endpoints e join public.companies c on c.id = e.company_id
     where e.prev_token_hash = p_token_hash and e.kind = p_kind and e.prev_rotated_at > now() - interval '30 days' and e.enabled
       and e.deleted_at is null and c.closed_at is null;
    v_old_link := ep.id is not null;
  elsif ep.id is null and p_kind = 'webhook' then
    -- the link before «a new link», while nothing has come by the new one (app.intake_hook_endpoint): a lead like any other
    select e.* into ep from public.intake_endpoints e where e.id = app.intake_hook_endpoint(p_token_hash);
  end if;
  if ep.id is null then
    return jsonb_build_object('status', 'unknown');
  end if;
  if v_net is not null and v_net !~ '^[0-9a-f]{64}$' then v_net := null; end if;
  if p_event_key is null or p_payload_hash is null or p_payload_hash !~ '^[0-9a-f]{64}$' or char_length(p_event_key) not between 1 and 200 then
    return jsonb_build_object('status', 'invalid', 'reason', 'bad_key');
  end if;
  -- one request of a company at a time: the limits count what the previous one wrote
  perform pg_advisory_xact_lock(hashtextextended('intake:' || ep.company_id::text, 0));

  -- #5588: a webhook's event that was not taken (the day's limit, nothing to make a lead of) and comes again is looked at afresh
  if p_kind = 'webhook' then
    delete from public.intake_events where endpoint_id = ep.id and event_key = v_key and (status = 'invalid' or reason = 'flood');
  end if;
  -- #5588: a right key and a body nothing could be made of (an event or a shape the function does not know, too long, not JSON): a line in the
  -- journal without a word of it — a paid lead may have been there. 100 lines a day at most, and they do not count for the limit of leads
  if p_kind = 'webhook' and v_unread in ('unknown_event', 'too_big', 'not_json') then
    if (select count(*) from public.intake_events x where x.endpoint_id = ep.id and x.reason in ('unknown_event', 'too_big', 'not_json')
         and x.received_at > now() - interval '1 day') < 100 then
      insert into public.intake_events (company_id, endpoint_id, event_key, payload_hash, status, reason)
      values (ep.company_id, ep.id, v_key, p_payload_hash, 'invalid', v_unread) on conflict (endpoint_id, event_key) do nothing;
    end if;
    return jsonb_build_object('status', 'invalid', 'reason', v_unread);
  end if;
  select * into v_old from public.intake_events where endpoint_id = ep.id and event_key = v_key;
  if v_old.id is not null and v_old.payload_hash <> p_payload_hash then
    -- the same key with other fields. A service's numbered request (#5588): it goes on under a key of its own — one line in the journal, the
    -- lead is found by its number below. Without the service's number it may be another person's lead: refused, as before
    if p_kind <> 'webhook' or app.intake_text(p_payload, 'provider', 30) is null or app.intake_text(p_payload, 'provider_ref', 120) is null then
      return jsonb_build_object('status', 'invalid', 'reason', 'key_reuse');
    end if;
    v_reuse := true; v_by_hand := v_old.reason is not distinct from 'by_hand';
    v_key := 'reuse:' || app.sha256_hex(p_event_key || '|' || p_payload_hash);
    delete from public.intake_events where endpoint_id = ep.id and event_key = v_key and (status = 'invalid' or reason = 'flood');
    select * into v_old from public.intake_events where endpoint_id = ep.id and event_key = v_key;
  end if;
  if v_old.id is not null then
    return jsonb_build_object('status', v_old.status, 'event_id', v_old.id, 'repeat', true);
  end if;

  -- #3691: on the public form the consent box is always there (decision 11.11, CTIA) — the person's own tick counts whatever the
  -- endpoint's old setting; a webhook (no box of ours) still needs the company's setting
  v_consent := (p_kind = 'form' or ep.sms_consent_enabled) and coalesce(p_checks ->> 'consent', '') = 'true';
  -- refused at once only by the trap field (a person never sees it); «true» is the trap of the first function (#421)
  if v_bot in ('trap', 'true') then
    v_status := 'rejected'; v_reason := 'bot';
  elsif ep.captcha_required and coalesce(p_checks ->> 'captcha', 'none') = 'fail' then
    v_status := 'rejected'; v_reason := 'captcha';           -- a widget answered and the check failed: a bot
  elsif jsonb_typeof(coalesce(p_payload, '{}'::jsonb)) <> 'object' then
    v_status := 'invalid'; v_reason := 'not_object';
  elsif octet_length(p_payload::text) > 16384 then
    v_status := 'invalid'; v_reason := 'too_big';
  elsif (select count(*) from public.intake_events x where x.endpoint_id = ep.id and (p_kind = 'form' or coalesce(x.reason, '') not in ('flood', 'unknown_event', 'too_big', 'not_json'))
          and x.received_at > now() - interval '1 day') >= 10 * ep.daily_limit then
    v_status := 'rejected'; v_reason := 'flood';            -- past ten days' worth in a day: not even kept; a webhook is asked to send it later
  elsif v_by_hand then
    v_status := 'held'; v_reason := 'key_reuse';            -- a person refused this request once: a person looks at what it is now
  elsif v_old_link then
    v_status := 'held'; v_reason := 'old_link';
  elsif v_bot = 'time' then
    v_status := 'held'; v_reason := 'too_fast';             -- only the fill time says «bot»: a person may be wrongly judged
  elsif p_kind = 'form' and (p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$') then
    v_status := 'held'; v_reason := 'no_ip';                -- no trusted IP header: the limits cannot count it — a person decides
  elsif v_net is not null and (select count(*) from public.intake_events x where x.company_id = ep.company_id
          and x.net_hash = v_net and x.received_at > now() - interval '1 hour') >= 20 then
    v_status := 'held'; v_reason := 'net_limit';            -- one IPv6 /48 (a whole site) — a higher bar than one address
  elsif p_ip_hash is not null and (select count(*) from public.intake_events x where x.company_id = ep.company_id
          and x.ip_hash = p_ip_hash and x.received_at > now() - interval '1 hour') >= 5 then
    v_status := 'held'; v_reason := 'ip_limit';
  elsif (select count(*) from public.intake_events x where x.endpoint_id = ep.id and x.status in ('accepted', 'merged', 'held')
          and x.received_at > now() - interval '1 day') >= ep.daily_limit then
    v_status := 'held'; v_reason := 'daily_limit';
  elsif ep.captcha_required and coalesce(p_checks ->> 'captcha', 'none') <> 'ok' then
    -- last: a sharper reason (too fast, no IP, one address, the day's limit) tells the person more than «no captcha»
    v_status := 'held'; v_reason := 'no_captcha';           -- no captcha answer (the page has no widget yet, В3): a person decides
  end if;

  insert into public.intake_events (company_id, endpoint_id, event_key, payload_hash, ip_hash, net_hash, status, reason, payload,
                                    sms_consent, consent_text_version)
  values (ep.company_id, ep.id, v_key, p_payload_hash, p_ip_hash, v_net, coalesce(v_status, 'accepted'), v_reason,
          case when v_status in ('rejected', 'invalid') then null else p_payload end,
          v_consent, case when v_consent then left(p_checks ->> 'consent_version', 40) end)
  on conflict (endpoint_id, event_key) do nothing
  returning id into v_id;
  if v_id is null then  -- a parallel copy won (the lock is per company; this is belt and braces)
    select * into v_old from public.intake_events where endpoint_id = ep.id and event_key = v_key;
    return jsonb_build_object('status', v_old.status, 'event_id', v_old.id, 'repeat', true);
  end if;
  if v_status is not null then
    return jsonb_build_object('status', v_status, 'event_id', v_id, 'reason', v_reason);
  end if;

  v_res := app.intake_make_lead(ep, v_id, p_payload, v_consent);
  v_lead := (v_res ->> 'lead_id')::uuid;
  update public.intake_events
     set status = v_res ->> 'status', reason = case when v_reuse and v_res ->> 'status' = 'merged' then 'key_reuse' else v_res ->> 'reason' end, lead_id = v_lead,
         payload = case when v_res ->> 'status' = 'invalid' then null else payload end
   where id = v_id;
  return jsonb_build_object('status', v_res ->> 'status', 'event_id', v_id);
end;
$$;
revoke all on function app.intake_lead(text, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function app.intake_lead(text, text, text, text, text, jsonb, jsonb) to service_role;

-- the door (the body of 20261226800000 and the first line): what the request says is kept by the same name and number
create or replace function public.intake_submit(p_kind text, p_token_hash text, p_event_key text, p_payload_hash text,
                                               p_ip_hash text, p_payload jsonb, p_checks jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_res jsonb; v_event public.intake_events;
begin
  p_payload := app.intake_own_word(p_payload);                -- #5651
  v_res := app.intake_lead(p_kind, p_token_hash, p_event_key, p_payload_hash, p_ip_hash, p_payload, coalesce(p_checks, '{}'::jsonb) - 'details');
  if p_kind = 'webhook' and v_res ->> 'status' <> 'unknown' then
    perform app.intake_signal(p_token_hash, case when v_res ->> 'status' = 'invalid' then 'unknown' else 'lead' end);
  end if;
  if p_kind = 'webhook' and p_checks ? 'details' and v_res ->> 'status' in ('accepted', 'merged', 'held') and not coalesce((v_res ->> 'repeat')::boolean, false) then
    begin
      select * into v_event from public.intake_events where id = (v_res ->> 'event_id')::uuid;
      perform app.intake_save_details(v_event, lower(app.intake_text(p_payload, 'provider', 30)), app.intake_text(p_payload, 'provider_ref', 120), p_checks -> 'details');
      v_res := v_res || '{"details": true}'::jsonb;
    exception when others then
      raise warning 'intake: the details of a request: %', sqlstate;
      if v_event.lead_id is not null then update public.leads set parse_status = 'needs_review' where id = v_event.lead_id; end if;
    end;
  end if;
  return v_res;
end;
$$;
revoke all on function public.intake_submit(text, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.intake_submit(text, text, text, text, text, jsonb, jsonb) to service_role;

-- ---- 8. Whose request a lead began with is not a person's to write ------------------------------------------------------------------------------
-- the body of 20261220160000. app.is_staff is the salesmen too: by the number or the event of a lead one could choose which request is the first
create or replace function app.tg_lead_member_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- a server function or the service role pass (their own checks); a separate «if», so the service role never plans
  -- app.is_staff, which it may not execute (CHECKS §9 №47)
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  -- #4568: «whose turn» times of a lead are the server's — t61_lead_inbound and t90_lead_first_response move them (definers,
  -- forward only, never into the future). No person writes them, the office included: a direct update would raise or drop
  -- «Ответить» and the tab's count (the app never sends them: leadCols, lead.update — it only reads them)
  if (tg_op = 'INSERT' and (new.last_inbound_at is not null or new.last_outbound_at is not null))
     or (tg_op = 'UPDATE' and (new.last_inbound_at is distinct from old.last_inbound_at
                               or new.last_outbound_at is distinct from old.last_outbound_at)) then
    raise exception 'the lead''s reply times are written by the server' using errcode = '42501';
  end if;
  if app.is_staff(new.company_id) then
    -- #5651: the service, its number and the event of a lead are the intake's (the app never sends them: leadCols)
    if (tg_op = 'INSERT' and (new.provider is not null or new.provider_ref is not null or new.intake_event_id is not null))
       or (tg_op = 'UPDATE' and (new.provider is distinct from old.provider or new.provider_ref is distinct from old.provider_ref
                                 or new.intake_event_id is distinct from old.intake_event_id)) then
      raise exception 'the service''s number of a lead is written by the server' using errcode = '42501';
    end if;
    return new;   -- the office
  end if;

  if tg_op = 'INSERT' then
    -- a lead he brings is a plain new lead: the receipt time is the server's, nothing of the intake, the marketplace,
    -- the price, a result or a link the office makes (the app sends none of these: lead.add, leadCols)
    new.received_at := now();
    if new.status <> 'new' or new.won_via is not null or new.archived_at is not null
       or new.provider is not null or new.provider_ref is not null or new.parse_status is not null
       or new.intake_event_id is not null or new.inbound_message_id is not null or new.utm is not null
       or new.duplicate_of_lead_id is not null or new.referred_by_customer_id is not null
       or new.cost_origin is not null or new.cost_refunded_cents <> 0 or new.phone_is_relay
       or new.first_response_at is not null or new.first_response_kind is not null then
      raise exception 'only the office makes a lead like this' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.assigned_to is distinct from old.assigned_to and new.assigned_to is distinct from auth.uid() then
    raise exception 'a lead is given to someone else by the office' using errcode = '42501';
  end if;
  if new.company_id is distinct from old.company_id or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at or new.created_at_device is distinct from old.created_at_device
     or new.source_id is distinct from old.source_id or new.source_ref is distinct from old.source_ref
     or new.cost_cents is distinct from old.cost_cents or new.cost_origin is distinct from old.cost_origin
     or new.cost_refunded_cents is distinct from old.cost_refunded_cents or new.currency is distinct from old.currency
     or new.customer_id is distinct from old.customer_id or new.property_id is distinct from old.property_id
     or new.referred_by_customer_id is distinct from old.referred_by_customer_id
     or new.number is distinct from old.number or new.received_at is distinct from old.received_at
     or new.won_via is distinct from old.won_via or new.archived_at is distinct from old.archived_at
     or new.duplicate_of_lead_id is distinct from old.duplicate_of_lead_id
     or new.inbound_message_id is distinct from old.inbound_message_id
     or new.referred_from_visit_id is distinct from old.referred_from_visit_id or new.utm is distinct from old.utm
     or new.provider is distinct from old.provider or new.provider_ref is distinct from old.provider_ref
     or new.parse_status is distinct from old.parse_status or new.intake_event_id is distinct from old.intake_event_id
     or new.phone_is_relay is distinct from old.phone_is_relay
     -- the first reply is set once (the app: «is first_response_at null»), never moved
     or (old.first_response_at is not null and (new.first_response_at is distinct from old.first_response_at
                                                or new.first_response_kind is distinct from old.first_response_kind)) then
    raise exception 'only the office changes this of a lead' using errcode = '42501';
  end if;
  -- making a client and archiving are the office's (his buttons: close, reopen, snooze)
  if new.status in ('won', 'archived') and new.status is distinct from old.status then
    raise exception 'only the office makes a lead won or archived' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_lead_member_guard() from public, anon, authenticated;
