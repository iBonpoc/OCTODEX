-- #5588, #5582: a service's webhook (Thumbtack) — nothing of it is lost, and the company sees that the link works.
-- * public.intake_signals — when something last came by a webhook's link, a row per kind (lead, message, review, other; unknown — nothing could be
--   made of it), nothing of what came, and whether it came by the old link. Owner, admin, office. Written at most once in 5 seconds per kind: many messages at one moment do not wait for one row.
-- * «A new link» of a webhook may keep the old one working until the first request by the new one, 30 days at most:
--   intake_endpoint_rotate(id, p_stop_old => false), intake_endpoints.prev_valid_until. The one-argument function (today's app) stops it at once, as
--   before. Keys changed before this migration stay dead: their prev_valid_until is null.
-- * public.lead_provider_requests — the service's request → its lead, many to one, each with its own price. The second request of a person with an open
--   lead adds its price to lead_costs (the one place the lead's cost is read from).
-- * app.intake_lead / app.intake_make_lead: a numbered request without a phone and an email is taken («needs_review»); the same number with other fields
--   is written in the journal, not refused (an empty phone and price are filled in); what could not be read at all leaves a line there too; a webhook's event over the limit says «flood», and is looked at afresh when it comes again.
-- Rule 16: tables, one column, functions are added; every signature stays, so the function of today and the app of today work on.

-- ---- 1. Two tables and a column -------------------------------------------------------------------------------------------------
alter table public.intake_endpoints add column if not exists prev_valid_until timestamptz;
-- the table's rights as they were (20261117730000) and the new column: the app says «the old link works until the new one is used»
revoke all on public.intake_endpoints from public, anon, authenticated;
grant select (id, company_id, kind, public_token, token_hint, source_id, service_category_id, enabled, captcha_required,
              sms_consent_enabled, daily_limit, rotated_at, created_at, updated_at, deleted_at, prev_valid_until)
  on public.intake_endpoints to authenticated;

create table public.intake_signals (
  endpoint_id uuid not null,
  company_id  uuid not null references public.companies (id),
  kind        text not null check (kind in ('lead', 'message', 'review', 'other', 'unknown')),
  at          timestamptz not null default now(),
  by_old_link boolean not null default false,              -- it came by the link before the present one (intake_endpoint_rotate)
  primary key (endpoint_id, kind),
  foreign key (company_id, endpoint_id) references public.intake_endpoints (company_id, id)
);
create index intake_signals_endpoint_idx on public.intake_signals (company_id, endpoint_id);

create table public.lead_provider_requests (
  id              uuid primary key default public.uuid_generate_v7(),
  company_id      uuid not null references public.companies (id),
  lead_id         uuid not null,
  provider        text not null check (provider ~ '^[a-z][a-z0-9_]{0,29}$'),
  provider_ref    text not null check (char_length(provider_ref) between 1 and 120),
  cost_cents      bigint check (cost_cents >= 0),              -- null: the service named no price, or one not read
  intake_event_id uuid,
  received_at     timestamptz not null default now(),
  unique (company_id, provider, provider_ref),
  foreign key (company_id, lead_id) references public.leads (company_id, id)
);
create index lead_provider_requests_lead_idx on public.lead_provider_requests (company_id, lead_id);

-- the same rules for both: the office reads, only the server's functions write
do $$
declare t text;
begin
  foreach t in array array['intake_signals', 'lead_provider_requests'] loop
    execute format('create trigger t00_tariff_guard before insert or update or delete on public.%I for each row execute function app.tg_tariff_guard()', t);
    execute format('create trigger t11_company_id_immutable before update on public.%I for each row execute function app.tg_company_id_immutable()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;
revoke all on public.intake_signals, public.lead_provider_requests from public, anon, authenticated;
grant select on public.intake_signals, public.lead_provider_requests to authenticated;
create policy intake_signals_select on public.intake_signals for select to authenticated
  using (app.has_role(company_id, array['owner', 'admin', 'office']));
create policy lead_provider_requests_select on public.lead_provider_requests for select to authenticated
  using (app.has_role(company_id, array['owner', 'admin', 'office']));

-- the requests that already have a lead (one each until now)
insert into public.lead_provider_requests (company_id, lead_id, provider, provider_ref, cost_cents, intake_event_id, received_at)
select l.company_id, l.id, l.provider, l.provider_ref, k.cost_cents, l.intake_event_id, l.received_at
  from public.leads l left join public.lead_costs k on k.lead_id = l.id and k.origin = 'provider' and k.deleted_at is null
 where l.provider is not null and l.provider_ref <> '' and l.deleted_at is null;

-- ---- 2. Helpers -----------------------------------------------------------------------------------------------------------------
-- the webhook a key opens now: its link, or the one before it while that is kept (see intake_endpoint_rotate)
create function app.intake_hook_endpoint(p_token_hash text)
returns uuid language sql stable security definer set search_path = '' as $$
  select e.id from public.intake_endpoints e join public.companies c on c.id = e.company_id
   where e.kind = 'webhook' and e.enabled and e.deleted_at is null and c.closed_at is null
     and (e.token_hash = p_token_hash or (e.prev_token_hash = p_token_hash and e.prev_valid_until > now()))
   limit 1;
$$;
revoke all on function app.intake_hook_endpoint(text) from public, anon, authenticated;

-- something came by this key. Wrong key — false, nothing is written. The first request by a new link ends the old one
create function app.intake_signal(p_token_hash text, p_kind text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := app.intake_hook_endpoint(p_token_hash);
  v_kind text := case when p_kind in ('lead', 'message', 'review', 'unknown') then p_kind else 'other' end;
  v_old boolean;
begin
  if v_id is null then return false; end if;
  select e.token_hash <> p_token_hash into v_old from public.intake_endpoints e where e.id = v_id;
  update public.intake_endpoints set prev_token_hash = null, prev_valid_until = null
   where id = v_id and token_hash = p_token_hash and prev_valid_until is not null;
  insert into public.intake_signals as s (endpoint_id, company_id, kind, by_old_link)
  select e.id, e.company_id, v_kind, v_old from public.intake_endpoints e
   where e.id = v_id
     -- marked a moment ago (and by this link, not by one before it): the row is not touched, nobody waits for it
     and not exists (select 1 from public.intake_signals x where x.endpoint_id = v_id and x.kind = v_kind and x.by_old_link = v_old
                       and x.at > now() - interval '5 seconds' and x.at > coalesce(e.rotated_at, '-infinity'))
  on conflict (endpoint_id, kind) do update set at = excluded.at, by_old_link = excluded.by_old_link where excluded.at >= s.at;
  return true;
end;
$$;
revoke all on function app.intake_signal(text, text) from public, anon, authenticated;

-- a service's request and its lead. Its lead was deleted and the request came again → it is the new lead's
create function app.intake_add_request(p_company uuid, p_lead uuid, p_provider text, p_ref text, p_cost bigint, p_event uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.lead_provider_requests (company_id, lead_id, provider, provider_ref, cost_cents, intake_event_id)
  values (p_company, p_lead, p_provider, p_ref, p_cost, p_event)
  on conflict (company_id, provider, provider_ref) do update
    set lead_id = excluded.lead_id, cost_cents = excluded.cost_cents, intake_event_id = excluded.intake_event_id, received_at = excluded.received_at;
$$;
revoke all on function app.intake_add_request(uuid, uuid, text, text, bigint, uuid) from public, anon, authenticated;

-- the same request again with what it lacked (#5588): an empty phone and an empty price are filled in, what is there is not touched. The price joins the
-- lead's spending once, and only while that is the sum of its requests (the office typed another one — its word stays)
create function app.intake_fill_request(p_company uuid, p_lead uuid, p_provider text, p_ref text, p_phone text, p_cost bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.leads; v_sum bigint; v_person uuid;
begin
  if p_cost is not null then
    select coalesce(sum(r.cost_cents), 0) into v_sum from public.lead_provider_requests r where r.company_id = p_company and r.lead_id = p_lead;
    update public.lead_provider_requests set cost_cents = p_cost
     where company_id = p_company and provider = p_provider and provider_ref = p_ref and cost_cents is null;
    if found and p_cost > 0 and coalesce((select k.cost_cents from public.lead_costs k where k.lead_id = p_lead), 0) = v_sum then
      insert into public.lead_costs as k (lead_id, company_id, cost_cents, origin) values (p_lead, p_company, p_cost, 'provider')
      on conflict (lead_id) do update set cost_cents = k.cost_cents + excluded.cost_cents;
    end if;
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

-- ---- 3. The pipeline (the body of 20261117880000) ---------------------------------------------------------------------------------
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

-- ---- 4. The lead of a request (the body of 20261226200000) ------------------------------------------------------------------------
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
  -- #5290: a repeat request — where and what this time
  v_street text := app.intake_text(p_payload, 'address', 200);
  v_ask jsonb; v_other boolean := false; v_fresh boolean := false; v_today int;
begin
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := null; end if;
  if app.phone_key(v_phone) is null then v_phone := null; end if;
  if v_provider is not null and v_provider !~ '^[a-z][a-z0-9_]{0,29}$' then v_provider := null; v_parse := 'needs_review'; end if;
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
      perform app.intake_fill_request(p_ep.company_id, v_open, v_provider, v_ref, v_phone, v_cost);
      return jsonb_build_object('status', 'merged', 'lead_id', v_open, 'reason', 'provider_ref');
    end if;
  end if;

  -- the same person's open lead: a feed event, nothing else changes on it — anyone may type a phone. The event keeps where and what they
  -- ask this time (#5290) and says when the address is another one. ≤ 3 a day; up to 10 while each brings an address not heard yet
  v_open := app.intake_open_lead(p_ep.company_id, v_phone, v_email);
  if v_open is not null then
    -- #5588: the second request is paid for too: its number and price stay, the lead's spending grows by it (also past the day's events)
    if v_ref is not null then
      -- more than 10 requests of one person in a day: a person looks before their prices count (taken by hand — no limit)
      if (select count(*) from public.lead_provider_requests r where r.company_id = p_ep.company_id and r.lead_id = v_open and r.received_at > now() - interval '1 day') >= 10
         and not exists (select 1 from public.intake_events e where e.id = p_event and e.status = 'held') then
        return jsonb_build_object('status', 'held', 'reason', 'lead_limit');
      end if;
      perform app.intake_add_request(p_ep.company_id, v_open, v_provider, v_ref, v_cost, p_event);
      if v_cost > 0 then
        insert into public.lead_costs as k (lead_id, company_id, cost_cents, origin) values (v_open, p_ep.company_id, v_cost, 'provider')
        on conflict (lead_id) do update set cost_cents = k.cost_cents + excluded.cost_cents;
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
               and s.id::text = app.intake_text(p_payload, 'category_id', 36))),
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
  if v_ref is not null then
    perform app.intake_add_request(p_ep.company_id, v_lead, v_provider, v_ref, v_cost, p_event);
  end if;
  if v_cost is not null and v_cost > 0 then
    insert into public.lead_costs (lead_id, company_id, cost_cents, origin) values (v_lead, p_ep.company_id, v_cost, 'provider');
  end if;
  -- the person agreed to texts in the form (the box is shown only when the company turned it on)
  if p_consent then
    update public.contacts set sms_consent_status = 'opted_in'
     where company_id = p_ep.company_id and lead_id = v_lead and is_primary and deleted_at is null;
  end if;
  return jsonb_build_object('status', 'accepted', 'lead_id', v_lead);
end;
$$;
revoke all on function app.intake_make_lead(public.intake_endpoints, uuid, jsonb, boolean) from public, anon, authenticated;

-- ---- 5. The doors of the Edge Function (service_role only) ------------------------------------------------------------------------
-- a webhook's request marks its link in the same transaction: a right key and nothing to make a lead of is «unknown»
create or replace function public.intake_submit(p_kind text, p_token_hash text, p_event_key text, p_payload_hash text,
                                               p_ip_hash text, p_payload jsonb, p_checks jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_res jsonb;
begin
  v_res := app.intake_lead(p_kind, p_token_hash, p_event_key, p_payload_hash, p_ip_hash, p_payload, coalesce(p_checks, '{}'::jsonb));
  if p_kind = 'webhook' and v_res ->> 'status' <> 'unknown' then
    perform app.intake_signal(p_token_hash, case when v_res ->> 'status' = 'invalid' then 'unknown' else 'lead' end);
  end if;
  return v_res;
end;
$$;
revoke all on function public.intake_submit(text, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.intake_submit(text, text, text, text, text, jsonb, jsonb) to service_role;

-- a message, a review, a test: the key is checked and the link marked, nothing else is kept
create function public.intake_signal(p_token_hash text, p_kind text)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('status', case when app.intake_signal(p_token_hash, p_kind) then 'ok' else 'unknown' end);
$$;
revoke all on function public.intake_signal(text, text) from public, anon, authenticated;
grant execute on function public.intake_signal(text, text) to service_role;

-- ---- 6. A new link ----------------------------------------------------------------------------------------------------------------
-- p_stop_old = true — the old link stops at once (it got to strangers). false (a webhook) — it works until the first request by the new one, 30 days at
-- most. Changed again before that: the link in the middle brought nothing, so the one that is kept stays the same, and so does its term.
-- A form: as before, whatever is asked (its old link's requests are held for a person, 30 days).
create function public.intake_endpoint_rotate(p_endpoint_id uuid, p_stop_old boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ep public.intake_endpoints; v_token text;
begin
  select * into ep from public.intake_endpoints where id = p_endpoint_id and deleted_at is null for update;
  if ep.id is null or not app.has_role(ep.company_id, array['owner', 'admin']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_token := app.intake_new_token(ep.kind);
  if ep.kind = 'form' then
    ep.prev_token_hash := ep.token_hash; ep.prev_rotated_at := now();
  elsif coalesce(p_stop_old, true) then
    ep.prev_token_hash := null; ep.prev_valid_until := null;
  elsif ep.prev_valid_until is null then  -- a term there, running or over: nothing has come by the present link, it is not the one to keep
    ep.prev_token_hash := ep.token_hash; ep.prev_valid_until := now() + interval '30 days';
  end if;
  update public.intake_endpoints
     set prev_token_hash = ep.prev_token_hash, prev_rotated_at = ep.prev_rotated_at, prev_valid_until = ep.prev_valid_until,
         token_hash = app.sha256_hex(v_token), public_token = case when ep.kind = 'form' then v_token end,
         token_hint = right(v_token, 4), rotated_at = now()
   where id = ep.id;
  return jsonb_build_object('id', ep.id, 'token', v_token);
end;
$$;
revoke all on function public.intake_endpoint_rotate(uuid, boolean) from public, anon, authenticated;
grant execute on function public.intake_endpoint_rotate(uuid, boolean) to authenticated;

-- today's app: the old key stops at once
create or replace function public.intake_endpoint_rotate(p_endpoint_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.intake_endpoint_rotate(p_endpoint_id, true);
$$;
revoke all on function public.intake_endpoint_rotate(uuid) from public, anon, authenticated;
grant execute on function public.intake_endpoint_rotate(uuid) to authenticated;

-- the switches of a way in (the body of 20261108210000)
create or replace function public.intake_endpoint_set(p_endpoint_id uuid, p_enabled boolean default null, p_source_id uuid default null,
  p_service_category_id uuid default null, p_clear_category boolean default false, p_captcha_required boolean default null,
  p_sms_consent_enabled boolean default null, p_daily_limit int default null, p_delete boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare ep public.intake_endpoints;
begin
  select * into ep from public.intake_endpoints where id = p_endpoint_id and deleted_at is null for update;
  if ep.id is null or not app.has_role(ep.company_id, array['owner', 'admin']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.intake_endpoints
     set source_id = coalesce(p_source_id, source_id),
         service_category_id = case when p_clear_category then null else coalesce(p_service_category_id, service_category_id) end,
         captcha_required = coalesce(p_captcha_required, captcha_required),
         sms_consent_enabled = coalesce(p_sms_consent_enabled, sms_consent_enabled),
         daily_limit = coalesce(p_daily_limit, daily_limit),
         deleted_at = case when p_delete then now() else deleted_at end,
         enabled = case when p_delete then false else coalesce(p_enabled, enabled) end,
         -- switched off: the link kept beside the present one ends for good, not only until it is on again
         prev_valid_until = case when (p_delete or not coalesce(p_enabled, true)) and prev_valid_until > now() then now() else prev_valid_until end
   where id = ep.id;
end;
$$;
revoke all on function public.intake_endpoint_set(uuid, boolean, uuid, uuid, boolean, boolean, boolean, int, boolean) from public, anon, authenticated;
grant execute on function public.intake_endpoint_set(uuid, boolean, uuid, uuid, boolean, boolean, boolean, int, boolean) to authenticated;

-- ---- 7. Keeping (the body of 20261108210000) -------------------------------------------------------------------------------------
create or replace function app.purge_intake_events()
returns void language sql security definer set search_path = '' as $$
  update public.intake_events set payload = null
   where payload is not null
     and ((status in ('held', 'rejected', 'invalid') and received_at < now() - interval '30 days')
       or (status in ('accepted', 'merged') and received_at < now() - interval '90 days'));
  -- a request nothing came of has no fields left and is no one's record after that: the line goes too (#5588)
  delete from public.intake_events where (status = 'invalid' or (status = 'rejected' and reason = 'flood')) and not sms_consent and received_at < now() - interval '30 days';
  -- the consent record keeps its IP hash (who agreed, from where)
  update public.intake_events set ip_hash = null where ip_hash is not null and not sms_consent and received_at < now() - interval '30 days';
$$;
revoke all on function app.purge_intake_events() from public, anon, authenticated;
