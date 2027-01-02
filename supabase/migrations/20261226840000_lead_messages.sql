-- #5594 (docs/specs/94-service-lead-data.md §4.4, PR 4 part 1): a service's message (Thumbtack's MessageCreatedV4) is never lost. By a request we have —
-- the feed of its lead; by one we do not have — a new lead: a contractor answers in Thumbtack a client whose request came before the link, or never came.
-- * public.lead_messages — one row a message (the service's number of it is unique in a company). Read by who sees the lead, written by the server alone.
-- * public.intake_message — the door of the Edge Function: the key, the company's lock of the intake, the message and its lead in one transaction.
--   The lead is made by app.intake_lead itself (the day's limit, «held», the journal, the notice of a new lead), once a request: the event's key is
--   «m:<the request's number>».
-- * the request itself comes later (NegotiationCreatedV4): app.intake_make_lead finds the lead by its number and fills the phone and the price, as before;
--   the trigger t61_event_messages fills the rest of a lead born of a message and gives the waiting messages to their lead.
-- * a reply of the company within two minutes of the request may be Thumbtack's automatic one: it is written in the feed (meta.auto), the lead stays «new».
-- * app.lead_messages_replay — the copies of messages kept before this (app.intake_originals) by the same code; app.purge_lead_messages — what nobody took.
-- Rule 16: a table, functions and triggers are added; one body is replaced with the same signature. The function and the app of today work on.
set local lock_timeout = '5s';

-- ---- 1. The messages --------------------------------------------------------------------------------------------------------------------------
create table public.lead_messages (
  id           uuid primary key default public.uuid_generate_v7(),
  company_id   uuid not null references public.companies (id),
  lead_id      uuid,                                          -- null while the request is held, or was refused by hand
  endpoint_id  uuid not null,
  provider     text not null check (provider ~ '^[a-z][a-z0-9_]{0,29}$'),
  provider_ref text not null check (char_length(provider_ref) between 1 and 120),   -- the service's number of the request
  message_ref  text not null check (char_length(message_ref) between 1 and 120),    -- …and of the message
  from_client  boolean not null,
  client_name  text check (char_length(client_name) <= 120),  -- as the service named the client in it
  body         text check (char_length(body) <= 4000),        -- null: a photo without words
  origin       text check (char_length(origin) <= 30),        -- where it was written: SMS, THUMBTACK_MESSENGER
  sent_at      timestamptz not null,
  received_at  timestamptz not null default now(),
  unique (company_id, provider, message_ref),
  foreign key (company_id, lead_id) references public.leads (company_id, id),
  foreign key (company_id, endpoint_id) references public.intake_endpoints (company_id, id)
);
create index lead_messages_lead_idx on public.lead_messages (company_id, lead_id, sent_at);
create index lead_messages_request_idx on public.lead_messages (company_id, provider, provider_ref);
create index lead_messages_endpoint_idx on public.lead_messages (company_id, endpoint_id);
create index lead_messages_day_idx on public.lead_messages (company_id, received_at);
create trigger t00_tariff_guard before insert or update or delete on public.lead_messages for each row execute function app.tg_tariff_guard();
create trigger t11_company_id_immutable before update on public.lead_messages for each row execute function app.tg_company_id_immutable();
alter table public.lead_messages enable row level security;
alter table public.lead_messages force row level security;
revoke all on public.lead_messages from public, anon, authenticated;
grant select on public.lead_messages to authenticated;
-- as public.lead_request_details: what waits is the office's, a lead's — of everyone who sees the lead
create policy lead_messages_select on public.lead_messages for select to authenticated
  using (case when lead_id is null then app.has_role(company_id, array['owner', 'admin', 'office']) else app.can_see_lead(lead_id) end);

-- ---- 2. An automatic reply is not our answer (the body of 20261104130000 and the first line) ------------------------------------------------------
create or replace function app.tg_lead_first_response()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_missed boolean := new.kind = 'call' and coalesce(new.meta ->> 'outcome', 'answered') in ('no_answer', 'voicemail');
begin
  if new.kind = 'marketplace' and new.actor_id is null and new.meta ->> 'auto' = '1' then  -- the server's own mark, not a phone's
    return null; end if;
  if new.subject_type = 'lead' and new.kind in ('call', 'sms', 'email', 'marketplace', 'reply') and coalesce(new.direction, 'out') = 'out' then
    if v_missed then
      update public.leads
         set call_attempts = call_attempts + 1,
             last_outbound_at = greatest(coalesce(last_outbound_at, new.at), new.at)
       where id = new.subject_id and company_id = new.company_id;
    else
      update public.leads
         set -- a service's message has its own time, maybe before the lead itself: the first answer is not earlier than the request
             first_response_at = coalesce(first_response_at, case when new.actor_id is null and new.meta ? 'message' then greatest(new.at, received_at) else new.at end),
             first_response_kind = coalesce(first_response_kind, case when new.kind = 'reply' then 'manual' else new.kind end),
             last_outbound_at = greatest(coalesce(last_outbound_at, new.at), new.at),
             call_attempts = 0,
             status = case when status = 'new' then 'contacted' else status end
       where id = new.subject_id and company_id = new.company_id;
    end if;
  end if;
  return null;
end;
$$;
revoke all on function app.tg_lead_first_response() from public, anon, authenticated;

-- ---- 3. A message in its lead ------------------------------------------------------------------------------------------------------------------
-- the feed and «whose turn». A closed lead is not opened, one in the Trash does not come back: nothing here writes the status or deleted_at.
-- The time is when it was sent: whose turn it is depends on the order
create function app.lead_message_land(p_message uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.lead_messages; l public.leads; v_asked timestamptz;
begin
  select * into m from public.lead_messages where id = p_message;
  select * into l from public.leads where id = m.lead_id and company_id = m.company_id;
  if l.id is null then return; end if;
  -- when the request became a lead a person could see; before that and two minutes after it nobody had read it
  select greatest(l.received_at, (select r.received_at from public.lead_provider_requests r where r.company_id = m.company_id and r.provider = m.provider and r.provider_ref = m.provider_ref)) into v_asked;
  insert into public.activities (company_id, subject_type, subject_id, kind, direction, body, meta, at, actor_id)
  values (m.company_id, 'lead', l.id, 'marketplace', case when m.from_client then 'in' else 'out' end, m.body,
          jsonb_build_object('message', m.id::text) || case when not m.from_client and m.sent_at < v_asked + interval '2 minutes' then '{"auto":"1"}'::jsonb else '{}'::jsonb end,
          m.sent_at, null);
  if m.from_client then
    update public.leads set last_inbound_at = m.sent_at where id = l.id and (last_inbound_at is null or last_inbound_at < m.sent_at);
  end if;
end;
$$;
revoke all on function app.lead_message_land(uuid) from public, anon, authenticated;

-- the words of a lead made of a message: it says so itself. In the language of the owner's app (doc_language is the clients')
create function app.message_lead_text(p_company uuid, p_from_client boolean, p_body text)
returns text language sql stable security definer set search_path = '' as $$
  select left(case (select u.locale from public.memberships m join public.users u on u.id = m.user_id where m.company_id = p_company and m.role = 'owner' and m.status = 'active' and m.deleted_at is null
                     order by m.created_at, m.id limit 1)
      when 'ru' then 'Лид создан из сообщения в Thumbtack: самой заявки у нас нет. ' || case when p_from_client then 'Написал клиент' else 'Написала компания' end
      when 'es' then 'Creado a partir de un mensaje de Thumbtack: no tenemos la solicitud. ' || case when p_from_client then 'Escribió el cliente' else 'Escribió la empresa' end
      else 'Created from a Thumbtack message: we do not have the request itself. ' || case when p_from_client then 'The client wrote' else 'The company wrote' end
    end || coalesce(': ' || p_body, '.'), 2000);
$$;
revoke all on function app.message_lead_text(uuid, boolean, text) from public, anon, authenticated;

-- one message of a service, in Thumbtack's own names of the fields ({negotiationID, messageID, from, text, sentAt, messageOrigin, customer: {displayName}}):
-- the live event and a kept copy are read by this code alone. The caller has checked the key
create function app.intake_message(p_ep public.intake_endpoints, p_data jsonb, p_received timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c_provider constant text := 'thumbtack';
  v_ref text; v_num text; v_name text; v_from text := p_data ->> 'from';
  v_body text; v_lead uuid; v_id uuid; v_res jsonb; v_event public.intake_events;
begin
  -- a number would have lost its last digits: text only
  if jsonb_typeof(p_data -> 'negotiationID') = 'string' then v_ref := app.intake_text(p_data, 'negotiationID', 120); end if;
  if jsonb_typeof(p_data -> 'messageID') = 'string' then v_num := app.intake_text(p_data, 'messageID', 120); end if;
  if v_ref is null or v_num is null or v_from is null or v_from not in ('Customer', 'Business') then
    return jsonb_build_object('status', 'invalid', 'reason', 'unknown_event');
  end if;
  v_body := app.intake_text(p_data, 'text', 4000);
  if jsonb_typeof(p_data -> 'customer') = 'object' then v_name := app.intake_text(p_data -> 'customer', 'displayName', 120); end if;

  -- the lock of app.intake_lead: a request and its message at one moment go one after the other
  perform pg_advisory_xact_lock(hashtextextended('intake:' || p_ep.company_id::text, 0));
  select x.lead_id into v_lead from public.lead_messages x where x.company_id = p_ep.company_id and x.provider = c_provider and x.message_ref = v_num;
  if found then return jsonb_build_object('status', 'merged', 'repeat', true); end if;
  if (select count(*) from public.lead_messages x where x.company_id = p_ep.company_id and x.received_at > now() - interval '1 day') >= 1000 then
    return jsonb_build_object('status', 'rejected', 'reason', 'flood');
  end if;
  -- one conversation does not take the whole day of the others
  if (select count(*) from public.lead_messages x where x.company_id = p_ep.company_id and x.provider = c_provider and x.provider_ref = v_ref and x.received_at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('status', 'rejected', 'reason', 'flood');
  end if;

  -- the lead of the request, one in the Trash too: the message is its, a deleted lead is not made again by a message
  select r.lead_id into v_lead from public.lead_provider_requests r where r.company_id = p_ep.company_id and r.provider = c_provider and r.provider_ref = v_ref;
  if v_lead is null then
    select l.id into v_lead from public.leads l where l.company_id = p_ep.company_id and l.provider = c_provider and l.provider_ref = v_ref
     order by l.deleted_at nulls first limit 1;
  end if;
  if v_lead is null then
    -- the request is held, or a person refused it: the message waits, no lead behind their back
    select * into v_event from public.intake_events e
     where e.company_id = p_ep.company_id and ((e.event_key in ('e:tt:' || v_ref, 'm:' || v_ref) and (e.status = 'held' or e.reason = 'by_hand'))
        or (e.status = 'held' and e.payload ->> 'provider' = c_provider and e.payload ->> 'provider_ref' = v_ref))
     limit 1;
    if v_event.id is null then
      v_res := app.intake_lead('webhook', p_ep.token_hash, 'm:' || v_ref, app.sha256_hex('m:' || v_ref), null,
        jsonb_strip_nulls(jsonb_build_object('name', v_name, 'provider', c_provider, 'provider_ref', v_ref,
                                             'message', app.message_lead_text(p_ep.company_id, v_from = 'Customer', v_body))),
        '{"bot": "false", "captcha": "none", "consent": "false"}');
      if v_res ->> 'status' not in ('accepted', 'merged', 'held') then return v_res; end if;
      select e.lead_id into v_lead from public.intake_events e where e.id = (v_res ->> 'event_id')::uuid;
    end if;
    if v_lead is null and (select count(*) from public.lead_messages x where x.company_id = p_ep.company_id and x.lead_id is null and x.received_at > now() - interval '1 day') >= 100 then
      return jsonb_build_object('status', 'rejected', 'reason', 'flood');
    end if;
  end if;

  insert into public.lead_messages (company_id, lead_id, endpoint_id, provider, provider_ref, message_ref, from_client, client_name, body, origin, sent_at, received_at)
  values (p_ep.company_id, v_lead, p_ep.id, c_provider, v_ref, v_num, v_from = 'Customer', v_name, v_body, app.intake_text(p_data, 'messageOrigin', 30),
          least(coalesce(app.intake_moment(p_data ->> 'sentAt'), p_received), now()), p_received)
  returning id into v_id;
  if v_lead is not null then
    -- the company wrote first and nobody named the client: the client's own message does
    if v_name is not null then
      update public.leads set contact_name = v_name where id = v_lead and deleted_at is null and customer_id is null and coalesce(btrim(contact_name), '') = '';
    end if;
    perform app.lead_message_land(v_id);
  end if;
  return jsonb_build_object('status', coalesce(v_res ->> 'status', case when v_lead is null then 'held' else 'merged' end));
end;
$$;
revoke all on function app.intake_message(public.intake_endpoints, jsonb, timestamptz) from public, anon, authenticated;

-- the door (service_role only): a wrong key — «unknown», nothing is written
create function public.intake_message(p_token_hash text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ep public.intake_endpoints; v_res jsonb;
begin
  select * into ep from public.intake_endpoints where id = app.intake_hook_endpoint(p_token_hash);
  if ep.id is null then return jsonb_build_object('status', 'unknown'); end if;
  v_res := app.intake_message(ep, p_data, now());
  perform app.intake_signal(p_token_hash, 'message');         -- after the company's lock, as public.intake_submit: the other way round they could wait for each other
  return v_res;
end;
$$;
revoke all on function public.intake_message(text, jsonb) from public, anon, authenticated;
grant execute on function public.intake_message(text, jsonb) to service_role;

-- ---- 4. A request has its lead -------------------------------------------------------------------------------------------------------------------
create function app.tg_event_messages()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_provider text := lower(app.intake_text(new.payload, 'provider', 30)); v_ref text := app.intake_text(new.payload, 'provider_ref', 120);
  l public.leads; b public.intake_events; v_id uuid;
begin
  if v_provider is null or v_ref is null then return null; end if;
  begin
    -- a lead born of a message and now the request itself: the empty fields are filled; the name and the words — while they are still the message's
    select * into l from public.leads where id = new.lead_id and company_id = new.company_id for no key update;  -- who adds a visit or an estimate of the lead does not wait
    select * into b from public.intake_events where id = l.intake_event_id and company_id = l.company_id;
    if b.event_key like 'm:%' and b.id <> new.id and new.event_key not like 'm:%' and l.provider = v_provider and l.provider_ref = v_ref then
      update public.leads set
        contact_name = case when customer_id is null and app.intake_text(new.payload, 'name', 120) is not null
                             and (coalesce(btrim(contact_name), '') = '' or contact_name = app.intake_text(b.payload, 'name', 120)
                                  or exists (select 1 from public.lead_messages m where m.company_id = l.company_id and m.lead_id = l.id and m.client_name = contact_name)) then app.intake_text(new.payload, 'name', 120) else contact_name end,
        message = case when app.intake_text(new.payload, 'message', 2000) is not null
                        and (coalesce(btrim(message), '') = '' or message = app.intake_text(b.payload, 'message', 2000)) then app.intake_text(new.payload, 'message', 2000) else message end,
        service_requested = coalesce(nullif(btrim(service_requested), ''), app.intake_text(new.payload, 'service', 120)),
        service_category_id = coalesce(service_category_id, app.intake_category(company_id, app.intake_text(new.payload, 'service', 120))),
        parse_status = case when parse_status = 'needs_review' and app.phone_key(phone) is not null
                             and (not new.payload ? 'cost_cents' or (new.payload ->> 'cost_cents' ~ '^\d{1,5}$' and (new.payload ->> 'cost_cents')::int <= 50000)) then 'ok' else parse_status end
       where id = l.id;
      -- the place as a whole: a town of ours and a street of theirs would be a third address
      update public.leads set address_line1 = app.intake_text(new.payload, 'address', 200), address_city = app.intake_text(new.payload, 'city', 80),
             address_state = upper(app.intake_text(new.payload, 'state', 2)), address_zip = app.intake_text(new.payload, 'zip', 10)
       where id = l.id and property_id is null and customer_id is null and coalesce(btrim(address_line1), '') = '' and coalesce(btrim(address_city), '') = '' and coalesce(btrim(address_zip), '') = ''
         and coalesce(app.intake_text(new.payload, 'address', 200), app.intake_text(new.payload, 'city', 80), app.intake_text(new.payload, 'zip', 10)) is not null;
    end if;
  exception when deadlock_detected or lock_not_available or serialization_failure then raise;  -- the whole request again (503), not half of it
  when others then
    raise warning 'intake: a lead of a message: %', sqlstate;
    update public.leads set parse_status = 'needs_review' where id = new.lead_id;
  end;
  begin
    for v_id in select m.id from public.lead_messages m where m.company_id = new.company_id and m.provider = v_provider and m.provider_ref = v_ref
                   and m.lead_id is distinct from new.lead_id order by m.sent_at, m.id for update loop
      update public.lead_messages set lead_id = new.lead_id where id = v_id;
      perform app.lead_message_land(v_id);
    end loop;
    -- the message of this request was held, the request itself is taken: nothing is left to decide
    update public.intake_events set status = 'merged', reason = 'provider_ref', lead_id = new.lead_id
     where company_id = new.company_id and id <> new.id and event_key = 'm:' || v_ref and status = 'held';
  exception when deadlock_detected or lock_not_available or serialization_failure then raise;
  when others then
    raise warning 'intake: the messages of a request: %', sqlstate;
    update public.leads set parse_status = 'needs_review' where id = new.lead_id;
  end;
  return null;
end;
$$;
revoke all on function app.tg_event_messages() from public, anon, authenticated;
-- after t60_event_lead: the service's own number is known by then
create trigger t61_event_messages after update of lead_id on public.intake_events
  for each row when (new.lead_id is not null and new.lead_id is distinct from old.lead_id) execute function app.tg_event_messages();

-- «Accept / Reject» (the body of 20261108210000, the locks in the order of the intake)
create or replace function public.intake_event_decide(p_event_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ev public.intake_events; ep public.intake_endpoints; v_res jsonb;
begin
  -- #5594: the company's lock first, then the row: the request itself may be closing this very line (app.tg_event_messages)
  select * into ev from public.intake_events where id = p_event_id;
  if ev.id is not null and app.has_role(ev.company_id, array['owner', 'admin', 'office']) then
    perform pg_advisory_xact_lock(hashtextextended('intake:' || ev.company_id::text, 0));
  end if;
  select * into ev from public.intake_events where id = p_event_id for update;
  if ev.id is null or not app.has_role(ev.company_id, array['owner', 'admin', 'office']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.companies c where c.id = ev.company_id and c.closed_at is not null) then
    raise exception 'company closed' using errcode = '42501';
  end if;
  if ev.status <> 'held' then
    return jsonb_build_object('status', ev.status, 'lead_id', ev.lead_id);
  end if;
  if not p_accept then
    update public.intake_events set status = 'rejected', reason = 'by_hand', decided_by = auth.uid(), decided_at = now(), payload = null
     where id = ev.id;
    return jsonb_build_object('status', 'rejected');
  end if;
  select * into ep from public.intake_endpoints where id = ev.endpoint_id;
  v_res := app.intake_make_lead(ep, ev.id, ev.payload, ev.sms_consent);
  update public.intake_events
     set status = v_res ->> 'status', reason = v_res ->> 'reason', lead_id = (v_res ->> 'lead_id')::uuid,
         decided_by = auth.uid(), decided_at = now()
   where id = ev.id;
  return v_res;
end;
$$;
revoke all on function public.intake_event_decide(uuid, boolean) from public, anon;
grant execute on function public.intake_event_decide(uuid, boolean) to authenticated;

-- ---- 5. The copies kept before, and what nobody took -----------------------------------------------------------------------------------------------
-- what came before this, and between this migration and the new function, is not lost. A copy read already is passed by before the company's lock: the
-- locks are held to the end of the pass, so it takes 200 new ones at most, the rest — the next night
create function app.lead_messages_replay(p_since interval)
returns int language plpgsql security definer set search_path = '' as $$
declare r record; ep public.intake_endpoints; v jsonb; v_n int := 0;
begin
  for r in select o.id, o.company_id, o.endpoint_id, o.body, o.received_at from app.intake_originals o
            where o.kind = 'message' and o.received_at > now() - p_since order by o.received_at, o.id loop
    begin
      v := r.body::jsonb;
      continue when v #>> '{event,eventType}' !~ '^Message(Created|Sent)V\d{1,2}$' or jsonb_typeof(v -> 'data') is distinct from 'object';
      continue when exists (select 1 from public.lead_messages m where m.company_id = r.company_id and m.provider = 'thumbtack' and m.message_ref = app.intake_text(v -> 'data', 'messageID', 120));
      select e.* into ep from public.intake_endpoints e join public.companies c on c.id = e.company_id
       where e.id = r.endpoint_id and e.enabled and e.deleted_at is null and c.closed_at is null;
      continue when ep.id is null;
      v := app.intake_message(ep, v -> 'data', r.received_at);
      if v ->> 'status' in ('accepted', 'merged', 'held') and not v ? 'repeat' then v_n := v_n + 1; end if;
    exception when others then
      raise warning 'intake: a kept message was not read: %', sqlstate;
    end;
    exit when v_n >= 200;
  end loop;
  return v_n;
end;
$$;
revoke all on function app.lead_messages_replay(interval) from public, anon, authenticated;

-- a message whose request has a lead by now and is not in it (a trouble of the trigger was passed over): given to it
create function app.lead_messages_adopt()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; v_n int := 0;
begin
  for r in select m.id, q.lead_id from public.lead_messages m join public.lead_provider_requests q on q.company_id = m.company_id and q.provider = m.provider and q.provider_ref = m.provider_ref
            where m.lead_id is null order by m.sent_at, m.id limit 500 for update of m skip locked loop
    begin
      update public.lead_messages set lead_id = r.lead_id where id = r.id;
      perform app.lead_message_land(r.id);
      v_n := v_n + 1;
    exception when others then
      raise warning 'intake: a message was not given to its lead: %', sqlstate;  -- the others, and the terms after them, go on
    end;
  end loop;
  return v_n;
end;
$$;
revoke all on function app.lead_messages_adopt() from public, anon, authenticated;

-- a job of its own: whatever becomes of the copies, the terms are kept
create function app.purge_lead_messages()
returns void language sql security definer set search_path = '' as $$
  -- no lead in 30 days; of a link taken away or a closed company — in 4 (as the held requests, app.intake_forget)
  delete from public.lead_messages m using public.intake_endpoints e, public.companies c
   where m.lead_id is null and e.id = m.endpoint_id and c.id = m.company_id
     and m.received_at < now() - case when e.deleted_at is not null or c.closed_at is not null then interval '4 days' else interval '30 days' end;
$$;
revoke all on function app.purge_lead_messages() from public, anon, authenticated;
do $$
begin
  if to_regnamespace('cron') is not null then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = any ($1)' using array['lead-messages-purge', 'lead-messages-copies'];
    execute $q$select cron.schedule('lead-messages-purge', '51 4 * * *', 'select app.lead_messages_adopt(); select app.purge_lead_messages()')$q$;
    execute $q$select cron.schedule('lead-messages-copies', '56 4 * * *', 'set statement_timeout = ''60s''; select app.lead_messages_replay(interval ''14 days'')')$q$;
  end if;
end;
$$;

select app.lead_messages_replay(interval '14 days');
