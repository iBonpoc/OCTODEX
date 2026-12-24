-- #5290: a second request of the same person (the form, a webhook) went to the open lead's feed with its words only: the address, the city and
-- the service typed in it were lost, and the contractor never knew. They are kept in the event's meta (address, city, state, zip, service;
-- other_address = '1' — not the lead's address); the phone shows them in the lead's feed. The lead itself does not change.
-- One function (the body of 20261222120000), no column: an older phone shows the words as before (rule 16).

-- one place typed twice: the street's words are the same, or one goes on after the other («… Apt 4», the whole address in one line — from three
-- words, «12 Oak» is not «12 Oak Grove»); the ZIP against the ZIP, else the city against the city, each only when both are there.
-- No street in either — not the same.
create function app.same_place(p_street_a text, p_city_a text, p_zip_a text, p_street_b text, p_city_b text, p_zip_b text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    a <> '' and b <> ''
    and (a = b or (starts_with(b, a || ' ') and a ~ '^\S+ \S+ \S') or (starts_with(a, b || ' ') and b ~ '^\S+ \S+ \S'))
    and case when za <> '' and zb <> '' then za = zb when ca <> '' and cb <> '' then ca = cb else true end, false)
  from (select app.address_words(p_street_a) as a, app.address_words(p_street_b) as b,
               left(btrim(coalesce(p_zip_a, '')), 5) as za, left(btrim(coalesce(p_zip_b, '')), 5) as zb,
               app.address_words(p_city_a) as ca, app.address_words(p_city_b) as cb) x;
$$;
-- called only by the definer function below
revoke all on function app.same_place(text, text, text, text, text, text) from public, anon, authenticated;

create or replace function app.intake_make_lead(p_ep public.intake_endpoints, p_event uuid, p_payload jsonb, p_consent boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := app.intake_text(p_payload, 'phone', 40);
  v_email text := lower(app.intake_text(p_payload, 'email', 254));
  v_lang text := lower(app.intake_text(p_payload, 'language', 5));
  v_cost bigint;
  v_open uuid; v_lead uuid; v_parse text := 'ok';
  v_provider text := lower(app.intake_text(p_payload, 'provider', 30));
  -- #5290: a repeat request — where and what this time
  v_street text := app.intake_text(p_payload, 'address', 200);
  v_ask jsonb; v_other boolean := false; v_fresh boolean := false; v_today int;
begin
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := null; end if;
  if app.phone_key(v_phone) is null then v_phone := null; end if;
  if v_phone is null and v_email is null then
    return jsonb_build_object('status', 'invalid', 'reason', 'no_contact');
  end if;
  -- #5062: a request without a language has none — the company's is not the client's choice (the documents go in it anyway)
  if v_lang not in ('en', 'es', 'ru') then v_lang := null; end if;
  if v_provider is not null and v_provider !~ '^[a-z][a-z0-9_]{0,29}$' then v_provider := null; v_parse := 'needs_review'; end if;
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

  -- the provider's lead already came (a replay with another event key): the same lead, nothing new
  if v_provider is not null and app.intake_text(p_payload, 'provider_ref', 120) is not null then
    select l.id into v_open from public.leads l
     where l.company_id = p_ep.company_id and l.provider = v_provider and l.provider_ref = app.intake_text(p_payload, 'provider_ref', 120)
       and l.deleted_at is null;
    if v_open is not null then
      return jsonb_build_object('status', 'merged', 'lead_id', v_open, 'reason', 'provider_ref');
    end if;
  end if;

  -- the same person's open lead: a feed event, nothing else changes on it — anyone may type a phone. The event keeps where and what they
  -- ask this time (#5290) and says when the address is another one. ≤ 3 a day; up to 10 while each brings an address not heard yet
  v_open := app.intake_open_lead(p_ep.company_id, v_phone, v_email);
  if v_open is not null then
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
          case when v_provider is not null then app.intake_text(p_payload, 'provider_ref', 120) end,
          v_parse, p_event, case when v_cost is not null then 'provider' end)
  returning id into v_lead;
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
