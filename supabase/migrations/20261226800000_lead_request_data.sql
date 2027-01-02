-- #5633 (docs/specs/94-service-lead-data.md, PR 1): everything a service's request says reaches the lead — the answers, the times, the photos — and its
-- phone number is known for what it is.
-- * public.lead_request_details — what the client said in a request: one row a request (a person's second request has its own), read by who sees the lead.
-- * public.lead_photos — the photos of a request waiting to be copied to us (the links live for an unknown time): the Edge Function takes them one by one
--   after it has answered. The link itself is never read by the app. A copied one is a row of public.files with files.lead_id.
-- * app.intake_originals — the body as it came, the server's spare copy: 90 days, 30 for what was not read; gone at once with its link.
-- * lead_provider_requests.relay_key — the service's own phone number for this client (Thumbtack's): contact_phones.is_relay and leads.phone_is_relay follow
--   it, whoever writes the phone. A client is not recognised by it when a request comes, an open lead — only with the same name.
-- * leads.geo_status = 'approx' — the town and the ZIP without a street.
-- The request never falls because of any of this: each part is written apart, a failure is a warning.
-- Rule 16: tables, columns, functions and triggers are added; every signature stays; the function of today works on.
set local lock_timeout = '5s';

-- ---- 1. What a request says ---------------------------------------------------------------------------------------------------------
create table public.lead_request_details (
  id              uuid primary key default public.uuid_generate_v7(),
  company_id      uuid not null references public.companies (id),
  lead_id         uuid,                                       -- null while the request is held
  endpoint_id     uuid not null,
  intake_event_id uuid not null,                              -- the event it was last read from
  provider        text check (provider ~ '^[a-z][a-z0-9_]{0,29}$'),
  provider_ref    text check (char_length(provider_ref) between 1 and 120),
  body            text check (char_length(body) <= 4000),     -- the client's own words, without the answers
  answers         jsonb not null default '[]' check (jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) <= 40),        -- [{q, a}]
  times           jsonb not null default '[]' check (jsonb_typeof(times) = 'array' and jsonb_array_length(times) <= 10),            -- [{start, end}]
  booking         jsonb check (jsonb_typeof(booking) = 'object'),                                                                    -- {start, minutes}
  travel          text[] check (cardinality(travel) <= 5),
  access_code     text check (char_length(access_code) <= 20),-- asked when the service's number is called from a phone it does not know
  asked_at        timestamptz,
  charge_state    text check (charge_state in ('Created', 'Pending', 'Charged', 'Refunded')),  -- as the service said it then; it tells of no change later
  photos          int not null default 0 check (photos >= 0), -- how many were sent; the copied ones are in lead_photos
  cut             int not null default 0 check (cut >= 0),    -- answers that did not fit
  received_at     timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, provider, provider_ref),
  check (octet_length(answers::text) + octet_length(times::text) <= 131072),
  foreign key (company_id, lead_id) references public.leads (company_id, id),
  foreign key (company_id, endpoint_id) references public.intake_endpoints (company_id, id),
  foreign key (company_id, intake_event_id) references public.intake_events (company_id, id) on delete cascade
);
create index lead_request_details_lead_idx on public.lead_request_details (company_id, lead_id);
create index lead_request_details_endpoint_idx on public.lead_request_details (company_id, endpoint_id);
create unique index lead_request_details_event_idx on public.lead_request_details (company_id, intake_event_id);

create table public.lead_photos (
  id          uuid primary key default public.uuid_generate_v7(),
  company_id  uuid not null references public.companies (id),
  details_id  uuid not null,
  n           int not null check (n between 1 and 11),
  url         text check (char_length(url) <= 2048),          -- the service's link: the server's alone, gone once copied or after 30 days
  state       text not null default 'wait' check (state in ('wait', 'stored', 'done', 'failed')),
  reason      text check (reason in ('host', 'type', 'big', 'gone', 'http', 'timeout', 'many', 'store')),
  tries       int not null default 0,
  next_at     timestamptz not null default now(),             -- while it is being copied: until when nobody else takes it
  file_id     uuid not null default public.uuid_generate_v7(),-- the id of its files row; not told before the row is there
  path        text,
  mime        text check (mime in ('image/jpeg', 'image/png', 'image/webp', 'image/heic')),
  size        bigint check (size > 0),
  created_at  timestamptz not null default now(),
  unique (details_id, n),
  unique (file_id),
  foreign key (company_id, details_id) references public.lead_request_details (company_id, id) on delete cascade
);
create index lead_photos_details_idx on public.lead_photos (company_id, details_id);
create index lead_photos_wait_idx on public.lead_photos (next_at) where state = 'wait';
create index lead_photos_day_idx on public.lead_photos (company_id, created_at);

do $$
declare t text;
begin
  foreach t in array array['lead_request_details', 'lead_photos'] loop
    execute format('create trigger t00_tariff_guard before insert or update or delete on public.%I for each row execute function app.tg_tariff_guard()', t);
    execute format('create trigger t11_company_id_immutable before update on public.%I for each row execute function app.tg_company_id_immutable()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;
revoke all on public.lead_request_details, public.lead_photos from public, anon, authenticated;
grant select on public.lead_request_details to authenticated;
grant select (id, company_id, details_id, n, state, reason, created_at) on public.lead_photos to authenticated;
-- a held request is the office's («Принять / Отклонить»), a lead's — of everyone who sees the lead
create policy lead_request_details_select on public.lead_request_details for select to authenticated
  using (case when lead_id is null then app.has_role(company_id, array['owner', 'admin', 'office']) else app.can_see_lead(lead_id) end);
create policy lead_photos_select on public.lead_photos for select to authenticated
  using (exists (select 1 from public.lead_request_details d where d.id = details_id and d.company_id = lead_photos.company_id));

-- ---- 2. The spare copy of what came ---------------------------------------------------------------------------------------------------
create table app.intake_originals (
  id          uuid primary key default public.uuid_generate_v7(),
  company_id  uuid not null references public.companies (id),
  endpoint_id uuid not null,
  kind        text not null check (kind in ('lead', 'message', 'review', 'other', 'unknown')),
  body        text not null check (octet_length(body) <= 70000),
  received_at timestamptz not null default now(),
  foreign key (company_id, endpoint_id) references public.intake_endpoints (company_id, id)
);
create index intake_originals_endpoint_idx on app.intake_originals (company_id, endpoint_id, received_at);
create trigger t11_company_id_immutable before update on app.intake_originals for each row execute function app.tg_company_id_immutable();
alter table app.intake_originals enable row level security;
alter table app.intake_originals force row level security;
revoke all on app.intake_originals from public, anon, authenticated;

-- by a right key only; 500 bodies and 10 MB a company a day — past that the lead is taken all the same, without a copy
create function public.intake_keep_original(p_token_hash text, p_kind text, p_body text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare ep public.intake_endpoints; v_n bigint; v_bytes bigint;
begin
  select * into ep from public.intake_endpoints where id = app.intake_hook_endpoint(p_token_hash);
  if ep.id is null or coalesce(p_body, '') = '' or octet_length(p_body) > 70000 then return false; end if;
  select count(*), coalesce(sum(octet_length(o.body)), 0) into v_n, v_bytes from app.intake_originals o
   where o.company_id = ep.company_id and o.received_at > now() - interval '1 day';
  if v_n >= 500 or v_bytes + octet_length(p_body) > 10485760 then return false; end if;
  insert into app.intake_originals (company_id, endpoint_id, kind, body)
  values (ep.company_id, ep.id, case when p_kind in ('lead', 'message', 'review', 'unknown') then p_kind else 'other' end, p_body);
  return true;
end;
$$;
revoke all on function public.intake_keep_original(text, text, text) from public, anon, authenticated;
grant execute on function public.intake_keep_original(text, text, text) to service_role;

-- ---- 3. A lead's photo is a file ------------------------------------------------------------------------------------------------------
alter table public.files add column lead_id uuid;
alter table public.files add constraint files_lead_fk foreign key (company_id, lead_id) references public.leads (company_id, id) not valid;

-- the server alone says whose lead a file is, at the insert and after. Nobody is its author: «Принять» is pressed by a person, and an author reads
-- his own files whatever his role becomes
create function app.tg_files_lead()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and (case when tg_op = 'INSERT' then new.lead_id is not null else new.lead_id is distinct from old.lead_id end) then
    raise exception 'a file is given to a lead by the server' using errcode = '42501';
  end if;
  if new.lead_id is not null then
    new.created_by := null;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_files_lead() from public, anon, authenticated;
create trigger t14_lead_file before insert or update on public.files for each row execute function app.tg_files_lead();

-- who reads it: the office as any file, a tech — the photos of a lead he sees (the rest word for word from 20261115120000)
drop policy if exists files_select on public.files;
create policy files_select on public.files for select to authenticated
  using (app.has_role(company_id, array['owner', 'admin', 'office'])
         or (app.is_member(company_id) and created_by = (select auth.uid()))
         or (kind <> 'receipt'
             and (app.is_staff(company_id)
                  or (app.has_role(company_id, array['tech'])
                      and visit_id is not null and app.is_visit_assignee(visit_id))
                  or (app.has_role(company_id, array['subcontractor'])
                      and kind = 'photo' and visit_id is not null and app.is_visit_assignee(visit_id))
                  or (app.has_role(company_id, array['tech'])
                      and measurement_id is not null and app.gutter_sees_measurement(measurement_id))
                  or (lead_id is not null and app.can_see_lead(lead_id)))));

-- the Storage object: by the same rule as the row
create or replace function app.can_read_file_object(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare p record;
begin
  p := app.file_object_parts(p_name);
  if p.company_id is null then return false; end if;
  if app.has_role(p.company_id, array['owner', 'admin', 'office']) then return true; end if;
  return exists (select 1 from public.files f
                  where f.id = p.file_id and f.company_id = p.company_id
                    and ((app.is_member(f.company_id) and f.created_by = auth.uid())
                         or (f.kind <> 'receipt'
                             and (app.is_staff(f.company_id)
                                  or (app.has_role(f.company_id, array['tech'])
                                      and f.visit_id is not null and app.is_visit_assignee(f.visit_id))
                                  or (app.has_role(f.company_id, array['subcontractor'])
                                      and f.kind = 'photo' and f.visit_id is not null and app.is_visit_assignee(f.visit_id))
                                  or (app.has_role(f.company_id, array['tech'])
                                      and f.measurement_id is not null and app.gutter_sees_measurement(f.measurement_id))
                                  or (f.lead_id is not null and app.can_see_lead(f.lead_id))))));
end;
$$;
revoke all on function app.can_read_file_object(text) from public, anon, authenticated;
grant execute on function app.can_read_file_object(text) to authenticated;

-- ---- 4. The service's own phone number --------------------------------------------------------------------------------------------------
alter table public.lead_provider_requests add column relay_key text check (relay_key ~ '^\d{10}$');
create index lead_provider_requests_relay_idx on public.lead_provider_requests (company_id, relay_key) where relay_key is not null;
alter table public.contact_phones add column is_relay boolean not null default false;

-- the key of a number without its extension: app.phone_key takes the last ten digits, «(747) 555-0199 ext. 1234» would be another number
create function app.plain_phone_key(p text)
returns text language sql immutable set search_path = '' as $$
  select app.phone_key(regexp_replace(p, '\s*(extension|ext|x|#)\s*[.:]?\s*\d+\s*$', '', 'i'));
$$;
revoke all on function app.plain_phone_key(text) from public, anon, authenticated;
create function app.is_relay_phone(p_company uuid, p_phone text)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.plain_phone_key(p_phone) is not null
     and exists (select 1 from public.lead_provider_requests r where r.company_id = p_company and r.relay_key = app.plain_phone_key(p_phone));
$$;
revoke all on function app.is_relay_phone(uuid, text) from public, anon, authenticated;

-- the mark is counted, never taken from who writes: saving the people of a lead makes their phones anew (save_lead_people)
create function app.tg_phone_relay()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'leads' then
    new.phone_is_relay := app.is_relay_phone(new.company_id, new.phone);
  else
    new.is_relay := app.is_relay_phone(new.company_id, new.number);
  end if;
  return new;
end;
$$;
revoke all on function app.tg_phone_relay() from public, anon, authenticated;
create trigger t14_phone_relay before insert or update on public.contact_phones for each row execute function app.tg_phone_relay();
-- after t12_lead_member_guard: a tech changes the phone of his lead, the mark follows by itself
create trigger t14_phone_relay before insert or update of phone, phone_is_relay on public.leads for each row execute function app.tg_phone_relay();

-- the number of a request is the service's own. Not when the company knew it before from elsewhere: a link that got to strangers must not turn a client's
-- phone into «Thumbtack's number»
create function app.intake_set_relay(p_company uuid, p_lead uuid, p_provider text, p_ref text, p_phone text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_key text := app.plain_phone_key(p_phone); v_own boolean;
begin
  if p_provider is distinct from 'thumbtack' or v_key is null then return; end if;
  -- the lead this very request made: its phone came with the request. Any other lead's people had their numbers before it
  select l.provider = p_provider and l.provider_ref = p_ref and l.intake_event_id is not null into v_own from public.leads l where l.company_id = p_company and l.id = p_lead;
  if not app.is_relay_phone(p_company, p_phone) and (
       exists (select 1 from public.leads l where l.company_id = p_company and (l.id <> p_lead or v_own is not true) and app.plain_phone_key(l.phone) = v_key)
    or exists (select 1 from public.contacts c where c.company_id = p_company and (c.lead_id is distinct from p_lead or v_own is not true) and app.plain_phone_key(c.phone) = v_key)
    or exists (select 1 from public.contact_phones p join public.contacts c on c.id = p.contact_id
                where p.company_id = p_company and (c.lead_id is distinct from p_lead or v_own is not true) and app.plain_phone_key(p.number) = v_key)) then
    return;
  end if;
  update public.lead_provider_requests set relay_key = v_key
   where company_id = p_company and provider = p_provider and provider_ref = p_ref and lead_id = p_lead and relay_key is null;  -- told once: the same request sent again renames nothing
  if not app.is_relay_phone(p_company, p_phone) then return; end if;
  -- the lead and its person were made a moment before the request was written
  update public.contact_phones set is_relay = true where company_id = p_company and not is_relay and app.plain_phone_key(number) = v_key;
  update public.leads set phone_is_relay = true where company_id = p_company and not phone_is_relay and app.plain_phone_key(phone) = v_key;
end;
$$;
revoke all on function app.intake_set_relay(uuid, uuid, text, text, text) from public, anon, authenticated;

-- the person's open lead. By the service's number: the lead of a request that came with it, and the same name — the main phone may be another one by now
create function app.intake_open_lead(p_company uuid, p_phone text, p_email text, p_name text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app.is_relay_phone(p_company, p_phone) then return app.intake_open_lead(p_company, p_phone, p_email); end if;
  select l.id into v_id from public.leads l
   where l.company_id = p_company and l.deleted_at is null and l.archived_at is null
     and l.status not in ('won', 'lost', 'declined', 'archived') and l.received_at > now() - interval '30 days'
     and coalesce(p_name, '') <> '' and lower(regexp_replace(btrim(l.contact_name), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g'))
     and exists (select 1 from public.lead_provider_requests r where r.company_id = p_company and r.lead_id = l.id and r.relay_key = app.plain_phone_key(p_phone))
   order by l.received_at desc limit 1;
  return coalesce(v_id, case when p_email is not null then app.intake_open_lead(p_company, null, p_email) end);
end;
$$;
revoke all on function app.intake_open_lead(uuid, text, text, text) from public, anon, authenticated;

-- a client of this company with this phone or email: never by the service's number. The same answer as 20261108210000, the company's phones and emails read
-- once, not once a person (as app.lead_existing_client, 20261225100000): the request holds the company's lock, and Thumbtack waits five seconds
create or replace function app.intake_customer(p_company uuid, p_phone text, p_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  with k as materialized (select case when not app.is_relay_phone(p_company, p_phone) then app.phone_key(p_phone) end as phone, lower(btrim(p_email)) as email),
  people as (
    select p.contact_id as id from k join public.contact_phones p on p.company_id = p_company and p.deleted_at is null and app.phone_key(p.number) = k.phone
    union select c.id from k join public.contacts c on c.company_id = p_company and c.customer_id is not null and app.phone_key(c.phone) = k.phone
    union select e.contact_id from k join public.contact_emails e on e.company_id = p_company and e.deleted_at is null and lower(trim(e.address)) = k.email
    union select c.id from k join public.contacts c on c.company_id = p_company and c.customer_id is not null and position('@' in coalesce(c.email, '')) > 1 and lower(trim(c.email)) = k.email
  )
  select c.customer_id from public.contacts c
   where c.company_id = p_company and c.customer_id is not null and c.deleted_at is null and c.id in (select id from people)
   order by c.created_at limit 1;
$$;
revoke all on function app.intake_customer(uuid, text, text) from public, anon, authenticated;

-- ---- 5. The place and the kind of work --------------------------------------------------------------------------------------------------
-- a town without a street is an approximate place; a street written by anyone ends it. Other marks are not touched
create function app.tg_lead_approx()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(btrim(new.address_line1), '') <> '' then
    if new.geo_status = 'approx' then new.geo_status := null; end if;
  elsif new.geo_status is null and (coalesce(btrim(new.address_zip), '') <> '' or coalesce(btrim(new.address_city), '') <> '') then
    new.geo_status := 'approx';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_lead_approx() from public, anon, authenticated;
create trigger t14_lead_approx before insert or update of address_line1, address_city, address_zip on public.leads
  for each row execute function app.tg_lead_approx();

-- the words of a name for comparing: small letters, no marks, no «s» at the end («Gutters» = «Gutter»)
create function app.trade_words(p text)
returns text language sql immutable set search_path = '' as $$
  select coalesce((select ' ' || string_agg(regexp_replace(w, '(.{2,})s$', '\1'), ' ' order by o) || ' '
                     from regexp_split_to_table(lower(coalesce(p, '')), '[^a-z0-9]+') with ordinality x(w, o) where w <> ''), '');
$$;
revoke all on function app.trade_words(text) from public, anon, authenticated;
-- the company's kind of work whose name stands in the service's words, when it is one and only one
create function app.intake_category(p_company uuid, p_service text)
returns uuid language sql stable security definer set search_path = '' as $$
  select case when count(*) = 1 then (array_agg(s.id))[1] end
    from public.service_categories s, lateral app.trade_words(coalesce(s.name, replace(s.seed_key, '_', ' '))) w
   where s.company_id = p_company and s.archived_at is null and w <> '' and strpos(app.trade_words(p_service), w) > 0;
$$;
revoke all on function app.intake_category(uuid, text) from public, anon, authenticated;

-- ---- 6. The lead of a request (the body of 20261226720000: the open lead is looked for with the name, the kind of work by the service's words) ----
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
  v_open := app.intake_open_lead(p_ep.company_id, v_phone, v_email, app.intake_text(p_payload, 'name', 120));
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

-- ---- 7. The details and the photos of a request --------------------------------------------------------------------------------------------
-- a moment of a service: an ISO one within ten years, else nothing
create function app.intake_moment(p text)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare v timestamptz;
begin
  if p is null or p !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d' or char_length(p) > 40 then return null; end if;
  v := p::timestamptz;
  return case when v between now() - interval '10 years' and now() + interval '10 years' then v end;
exception when others then return null;
end;
$$;
revoke all on function app.intake_moment(text) from public, anon, authenticated;

-- the copied photos become files of the lead — when there is a lead, in whatever order the two came
create function app.lead_photos_attach(p_details uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.lead_request_details; p public.lead_photos;
begin
  select * into d from public.lead_request_details where id = p_details for update;
  if d.lead_id is null then return; end if;
  for p in select * from public.lead_photos where details_id = d.id and state in ('stored', 'done') order by n for update loop
    insert into public.files (id, company_id, lead_id, kind, storage_key, mime, size, client_visible, upload_status, taken_at)
    values (p.file_id, p.company_id, d.lead_id, 'photo', p.path, p.mime, p.size, false, 'uploaded', null)
    on conflict (id) do update set lead_id = excluded.lead_id where public.files.company_id = excluded.company_id and public.files.lead_id is distinct from excluded.lead_id;
    update public.lead_photos set state = 'done', url = null, reason = null where id = p.id and state = 'stored';
  end loop;
end;
$$;
revoke all on function app.lead_photos_attach(uuid) from public, anon, authenticated;

-- a request and what it says → its row. The same request again with other answers: the row is the newest; the details never touch the lead itself
create function app.intake_save_details(p_event public.intake_events, p_provider text, p_ref text, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_answers jsonb; v_times jsonb; v_all int; v_id uuid; v_start timestamptz; v_minutes int;
begin
  if jsonb_typeof(p) is distinct from 'object' then return; end if;
  v_all := case when jsonb_typeof(p -> 'answers') = 'array' then jsonb_array_length(p -> 'answers') else 0 end;
  select coalesce(jsonb_agg(jsonb_build_object('q', left(coalesce(x ->> 'q', ''), 200), 'a', left(x ->> 'a', 500)) order by o), '[]') into v_answers
    from jsonb_array_elements(case when v_all > 0 then p -> 'answers' else '[]' end) with ordinality a(x, o)
   where o <= 40 and jsonb_typeof(x) = 'object' and coalesce(btrim(x ->> 'a'), '') <> '';
  select coalesce(jsonb_agg(jsonb_build_object('start', s, 'end', e) order by s), '[]') into v_times
    from (select app.intake_moment(x ->> 'start') s, app.intake_moment(x ->> 'end') e
            from jsonb_array_elements(case when jsonb_typeof(p -> 'times') = 'array' then p -> 'times' else '[]' end) with ordinality a(x, o) where o <= 10) t
   where s is not null and e > s;
  v_start := app.intake_moment(p -> 'booking' ->> 'start');
  v_minutes := case when p -> 'booking' ->> 'minutes' ~ '^\d{1,5}$' then (p -> 'booking' ->> 'minutes')::int end;
  -- the row of a request without a service's number is its event's; a numbered one may have come by an event before this
  select d.id into v_id from public.lead_request_details d
   where d.company_id = p_event.company_id and (d.intake_event_id = p_event.id or (d.provider = p_provider and d.provider_ref = p_ref))
   order by (d.provider_ref is not null) desc limit 1 for update;
  if v_id is null then
    insert into public.lead_request_details (company_id, lead_id, endpoint_id, intake_event_id, provider, provider_ref)
    values (p_event.company_id, p_event.lead_id, p_event.endpoint_id, p_event.id, case when p_ref is not null then p_provider end, case when p_provider is not null then p_ref end)
    returning id into v_id;
  end if;
  update public.lead_request_details
     set lead_id = coalesce(p_event.lead_id, lead_id), intake_event_id = p_event.id, endpoint_id = p_event.endpoint_id,
         body = nullif(left(p ->> 'text', 4000), ''), answers = v_answers, times = v_times,
         booking = case when v_start is not null and v_minutes between 1 and 20160 then jsonb_build_object('start', v_start, 'minutes', v_minutes) end,
         travel = (select array_agg(distinct x) from jsonb_array_elements_text(case when jsonb_typeof(p -> 'travel') = 'array' then p -> 'travel' else '[]' end) x
                    where x in ('CustomerTravelToProvider', 'ProviderTravelToCustomer', 'Remote')),
         access_code = case when p ->> 'access_code' ~ '^[0-9]{3,12}$' then p ->> 'access_code' end,
         asked_at = app.intake_moment(p ->> 'asked_at'),
         charge_state = case when p ->> 'charge' in ('Created', 'Pending', 'Charged', 'Refunded') then p ->> 'charge' end,
         photos = case when p ->> 'photos' ~ '^\d{1,4}$' then (p ->> 'photos')::int else 0 end,
         cut = case when p ->> 'cut' ~ '^\d{1,4}$' then (p ->> 'cut')::int else 0 end + greatest(0, v_all - 40)
   where id = v_id;
  begin
    perform app.lead_photos_attach(v_id);
  exception when others then
    raise warning 'intake: the photos of a request: %', sqlstate;
  end;
end;
$$;
revoke all on function app.intake_save_details(public.intake_events, text, text, jsonb) from public, anon, authenticated;

-- a held request was taken by a person, or a deleted lead's request makes a new lead: what the request said goes with it
create function app.tg_intake_event_lead()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_provider text := lower(app.intake_text(new.payload, 'provider', 30)); v_ref text := app.intake_text(new.payload, 'provider_ref', 120); v_ids uuid[]; v_id uuid;
begin
  -- each part apart: a trouble of one is not the other's, and never the request's
  begin
    update public.lead_request_details d set lead_id = new.lead_id
     where d.company_id = new.company_id and (d.intake_event_id = new.id or (d.provider = v_provider and d.provider_ref = v_ref)) and d.lead_id is distinct from new.lead_id;
  exception when others then
    raise warning 'intake: the details of a request: %', sqlstate;
    update public.leads set parse_status = 'needs_review' where id = new.lead_id;
  end;
  begin
    if v_ref is not null then perform app.intake_set_relay(new.company_id, new.lead_id, v_provider, v_ref, app.intake_text(new.payload, 'phone', 40)); end if;
  exception when others then
    raise warning 'intake: the number of a service: %', sqlstate;
  end;
  select array_agg(d.id) into v_ids from public.lead_request_details d
   where d.company_id = new.company_id and (d.intake_event_id = new.id or (d.provider = v_provider and d.provider_ref = v_ref));
  foreach v_id in array coalesce(v_ids, '{}') loop
    begin
      perform app.lead_photos_attach(v_id);
    exception when others then
      raise warning 'intake: the photos of a request: %', sqlstate;
      update public.leads set parse_status = 'needs_review' where id = new.lead_id;
    end;
  end loop;
  return null;
end;
$$;
revoke all on function app.tg_intake_event_lead() from public, anon, authenticated;
create trigger t60_event_lead after update of lead_id on public.intake_events
  for each row when (new.lead_id is not null and new.lead_id is distinct from old.lead_id) execute function app.tg_intake_event_lead();

-- the door (the body of 20261226720000 and the details): p_checks.details — outside the 16 KB of the fields, so long answers never refuse a paid lead
create or replace function public.intake_submit(p_kind text, p_token_hash text, p_event_key text, p_payload_hash text,
                                               p_ip_hash text, p_payload jsonb, p_checks jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_res jsonb; v_event public.intake_events;
begin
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

-- the links of a request's photos, by its event (never by the service's number: a stranger with the link must not add to another lead). One set a request:
-- a repeat adds nothing. 10 a request, 200 a company a day, 20 for held ones; the rest is one line «many»
create function public.intake_photos_add(p_event_id uuid, p_urls jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare d public.lead_request_details; v_room int; v_n int; v_all int;
begin
  select * into d from public.lead_request_details where intake_event_id = p_event_id;
  if d.id is null or jsonb_typeof(p_urls) is distinct from 'array' then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('intake:' || d.company_id::text, 0));
  select * into d from public.lead_request_details where id = d.id for update;
  if d.id is null or exists (select 1 from public.lead_photos where details_id = d.id) then return 0; end if;
  select least(10, greatest(0, case when d.lead_id is null then 20 - count(*) filter (where x.lead_id is null) else 200 - count(*) end)) into v_room
    from public.lead_photos p join public.lead_request_details x on x.id = p.details_id
   where p.company_id = d.company_id and p.created_at > now() - interval '1 day' and p.n <= 10;
  v_all := jsonb_array_length(p_urls);
  insert into public.lead_photos (company_id, details_id, n, url)
  select d.company_id, d.id, o, u from jsonb_array_elements_text(p_urls) with ordinality a(u, o)
   where o <= v_room and char_length(u) between 1 and 2048;
  get diagnostics v_n = row_count;
  if v_all > v_n then
    insert into public.lead_photos (company_id, details_id, n, state, reason) values (d.company_id, d.id, 11, 'failed', 'many');
  end if;
  return v_n;
end;
$$;
revoke all on function public.intake_photos_add(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.intake_photos_add(uuid, jsonb) to service_role;

-- one photo to copy, of this request first; for two minutes nobody else takes it. A company's 500 MB a day are over — its photo is «many»
create function public.intake_photo_claim(p_event_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.lead_photos;
begin
  for i in 1..20 loop
    select x.* into p from public.lead_photos x join public.lead_request_details d on d.id = x.details_id
     where x.state = 'wait' and x.next_at <= now() and x.url is not null
     order by (d.intake_event_id = p_event_id) desc nulls last, x.next_at, x.n limit 1 for update of x skip locked;
    if p.id is null then return null; end if;
    if p.tries >= 5 then
      update public.lead_photos set state = 'failed', reason = coalesce(reason, 'timeout') where id = p.id;
      perform app.photo_path_erase(p.path);
    elsif (select coalesce(sum(s.size), 0) from public.lead_photos s where s.company_id = p.company_id and s.created_at > now() - interval '1 day') >= 524288000 then
      update public.lead_photos set state = 'failed', reason = 'many' where id = p.id;
      perform app.photo_path_erase(p.path);
    else
      update public.lead_photos set tries = tries + 1, next_at = now() + interval '2 minutes' where id = p.id returning * into p;
      return jsonb_build_object('id', p.id, 'try', p.tries, 'url', p.url, 'company', p.company_id, 'file', p.file_id);
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function public.intake_photo_claim(uuid) from public, anon, authenticated;
grant execute on function public.intake_photo_claim(uuid) to service_role;

-- an object nobody needs: the eraser takes it (app.storage_erase_queue)
create function app.photo_path_erase(p_path text)
returns void language sql security definer set search_path = '' as $$
  insert into app.storage_erase_queue (bucket, path) select 'files', p_path where p_path is not null
  on conflict (bucket, path) do update set done_at = null, tries = 0;
$$;
revoke all on function app.photo_path_erase(text) from public, anon, authenticated;

-- before the upload: where it will lie (a stop between the upload and the next call leaves a trace). false — this try is not the last one any more
create function public.intake_photo_path(p_id uuid, p_try int, p_mime text, p_size bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare p public.lead_photos; v_path text;
begin
  select * into p from public.lead_photos where id = p_id and tries = p_try and state = 'wait' for update;
  if p.id is null or p_size not between 1 and 10485760 then return null; end if;
  v_path := p.company_id::text || '/' || p.file_id::text || case p_mime when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' when 'image/heic' then '.heic' end;
  if v_path is null then return null; end if;
  if p.path is distinct from v_path then perform app.photo_path_erase(p.path); end if;
  -- an earlier try may have sent this very name to the eraser: it is wanted again
  delete from app.storage_erase_queue where bucket = 'files' and path = v_path;
  update public.lead_photos set path = v_path, mime = p_mime, size = p_size where id = p.id;
  return v_path;
end;
$$;
revoke all on function public.intake_photo_path(uuid, int, text, bigint) from public, anon, authenticated;
grant execute on function public.intake_photo_path(uuid, int, text, bigint) to service_role;

-- it lies there. false — nobody needs it (the row is gone, or given up): the function takes the object away. null — another try is at it, and the object
-- under that name may be that try's: left alone
create function public.intake_photo_stored(p_id uuid, p_try int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_details uuid;
begin
  select p.details_id into v_details from public.lead_photos p where p.id = p_id;
  if v_details is null then return false; end if;
  -- the request first, then its photos — the order of app.lead_photos_attach
  perform 1 from public.lead_request_details where id = v_details for update;
  update public.lead_photos set state = 'stored', reason = null, url = null where id = p_id and tries = p_try and state = 'wait' and path is not null;
  if not found then return (select case when state in ('stored', 'done') then true when state = 'wait' then null else false end from public.lead_photos where id = p_id); end if;
  perform app.lead_photos_attach(v_details);
  return true;
end;
$$;
revoke all on function public.intake_photo_stored(uuid, int) from public, anon, authenticated;
grant execute on function public.intake_photo_stored(uuid, int) to service_role;

-- not copied: again in 1, 10, 60 minutes, 6 hours, or for good
create function public.intake_photo_failed(p_id uuid, p_try int, p_reason text, p_again boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.lead_photos;
begin
  select * into p from public.lead_photos where id = p_id and tries = p_try and state = 'wait' for update;
  if p.id is null then return; end if;
  if p_again and p.tries < 5 then
    update public.lead_photos set reason = p_reason, next_at = now() + (array['1 minute', '10 minutes', '1 hour', '6 hours'])[greatest(1, p.tries)]::interval where id = p.id;
  else
    update public.lead_photos set state = 'failed', reason = p_reason, size = null where id = p.id;
    perform app.photo_path_erase(p.path);
  end if;
end;
$$;
revoke all on function public.intake_photo_failed(uuid, int, text, boolean) from public, anon, authenticated;
grant execute on function public.intake_photo_failed(uuid, int, text, boolean) to service_role;

-- ---- 8. Keeping and forgetting ------------------------------------------------------------------------------------------------------------
-- a link taken away: what came by it and is not the lead's own goes the same day (Thumbtack's API terms give 5 business days). A switched-off link may be
-- switched on again: nothing goes. A held request keeps its fields, words and photos for 4 days more — a person may still take it
create function app.intake_forget(p_endpoint uuid)
returns void language sql security definer set search_path = '' as $$
  select app.photo_path_erase(p.path) from public.lead_photos p join public.lead_request_details d on d.id = p.details_id
   where d.endpoint_id = p_endpoint and p.state = 'wait' and p.path is not null;
  delete from app.intake_originals where endpoint_id = p_endpoint;
  update public.lead_request_details set access_code = null where endpoint_id = p_endpoint and access_code is not null;
  update public.lead_photos p set url = null, state = case when p.state = 'wait' then 'failed' else p.state end, reason = case when p.state = 'wait' then 'gone' else p.reason end
    from public.lead_request_details d where d.id = p.details_id and d.endpoint_id = p_endpoint and p.url is not null;
  update public.intake_events set payload = null where endpoint_id = p_endpoint and payload is not null
    and (status <> 'held' or received_at < now() - interval '4 days');
  select app.photo_path_erase(p.path) from public.lead_photos p join public.lead_request_details d on d.id = p.details_id
   where d.endpoint_id = p_endpoint and d.lead_id is null and d.received_at < now() - interval '4 days' and p.path is not null;
  delete from public.lead_request_details where endpoint_id = p_endpoint and lead_id is null and received_at < now() - interval '4 days';
$$;
revoke all on function app.intake_forget(uuid) from public, anon, authenticated;
create function app.tg_endpoint_forget()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app.intake_forget(new.id);
  return null;
end;
$$;
revoke all on function app.tg_endpoint_forget() from public, anon, authenticated;
create trigger t60_forget after update of deleted_at on public.intake_endpoints
  for each row when (new.deleted_at is not null and old.deleted_at is null) execute function app.tg_endpoint_forget();

create function app.purge_request_data()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  delete from app.intake_originals where received_at < now() - case when kind = 'unknown' then interval '30 days' else interval '90 days' end;
  for r in select e.id from public.intake_endpoints e join public.companies c on c.id = e.company_id where e.deleted_at is not null or c.closed_at is not null loop
    perform app.intake_forget(r.id);
  end loop;
  perform app.photo_path_erase(p.path) from public.lead_photos p where p.state = 'wait' and p.path is not null and p.created_at < now() - interval '30 days';
  update public.lead_photos set url = null, state = case when state = 'wait' then 'failed' else state end, reason = case when state = 'wait' then 'gone' else reason end
   where url is not null and created_at < now() - interval '30 days';
  -- a request nobody took: its photos and words go
  for r in select p.path from public.lead_photos p join public.lead_request_details d on d.id = p.details_id
            where d.lead_id is null and d.received_at < now() - interval '30 days' and p.path is not null loop
    perform app.photo_path_erase(r.path);
  end loop;
  delete from public.lead_request_details where lead_id is null and received_at < now() - interval '30 days';
end;
$$;
revoke all on function app.purge_request_data() from public, anon, authenticated;

-- the body of 20261226720000 and the line above
create or replace function app.purge_intake_events()
returns void language sql security definer set search_path = '' as $$
  select app.purge_request_data();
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

-- ---- 9. What is left to copy: a call every 5 minutes, only when something waits ---------------------------------------------------------------
-- two secrets of the vault: lead_photos_url (the function's address) and lead_photos_key (the same as the function's LEAD_PHOTOS_KEY). Without them — no call
create function app.lead_photos_kick_ok(p_url text, p_key text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_url ~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/lead-intake/photos$' and p_key ~ '^[A-Za-z0-9_-]{32,200}$', false);
$$;
revoke all on function app.lead_photos_kick_ok(text, text) from public, anon, authenticated;
create function app.lead_photos_kick()
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_url text; v_key text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null
     or not exists (select 1 from public.lead_photos where state = 'wait' and next_at <= now()) then
    return false;
  end if;
  execute $q$select (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'lead_photos_url' order by s.created_at desc limit 1),
                    (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'lead_photos_key' order by s.created_at desc limit 1)$q$
     into v_url, v_key;
  if not app.lead_photos_kick_ok(v_url, v_key) then return false; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
    using v_url, '{}'::jsonb, jsonb_build_object('Content-Type', 'application/json', 'x-photos-key', v_key);
  return true;
exception when others then
  raise warning 'lead photos kick failed: %', sqlstate;
  return false;
end;
$$;
revoke all on function app.lead_photos_kick() from public, anon, authenticated;
do $$
begin
  if to_regnamespace('cron') is not null then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = $1' using 'lead-photos';
    execute $q$select cron.schedule('lead-photos', '*/5 * * * *', 'set statement_timeout = ''20s''; select app.lead_photos_kick()')$q$;
  end if;
end;
$$;
