-- #5062 (К1): one client — one language. The estimate, the invoice, the receipt, the texts and the emails of a client read one
-- source: the client's main person (contacts.preferred_language); the request's language reaches it on the server too.
--
-- * Who wrote the person's language — contacts.language_source / language_source_at. The trigger keeps them: the time is always
--   its own, 'company' is only its own; 'request' is what the writer says while it fills an empty language
--   (app.fill_contact_language; whoever may write the person can say it too — it changes no rights, only what went before):
--     null      — chosen (by the office, by the client with the office), or never touched;
--     'request' — taken from a request while nothing was chosen, at that moment;
--     'company' — the office put «as the company» back by hand, at that moment: preferred_language is null on purpose.
-- * app.fill_contact_language — the only way a request's language gets on a client's person: nothing chosen and not «as the
--   company» by hand. Called when a lead gets its client (update), comes with one (insert: a request of a client from the
--   site) and when its estimate is sent or signed (leads linked before this migration).
-- * A request without a language keeps none (app.intake_make_lead wrote the company's as if the client had picked it).
-- * What was sent or signed before that moment does not change its language: app.doc_language takes the time it went.
-- * Both times are the server's: an invoice a phone makes gets the server's sent_at (t02_invoice_sent_at), not the phone's clock.
-- * Old rows are not touched: both new columns are null for them, app.doc_language answers as before.
-- rule16: step «add» — two nullable columns, functions by the same signatures; nothing the phones use goes away.
-- rule18: revoke all from public, anon, authenticated — the new functions are the server's own.
-- Tests: supabase/tests/core_rls.sql T5062; upgrade/20261222120000_one_language.{before,after}.sql.

-- ---- 1. Who wrote the language ------------------------------------------------------------------------------------------
alter table public.contacts add column language_source text;
alter table public.contacts add column language_source_at timestamptz;
alter table public.contacts add constraint contacts_language_source_check
  check ((language_source is null) = (language_source_at is null) and language_source in ('request', 'company'));

create function app.tg_contact_language_source()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.language_source := null; new.language_source_at := null;
  elsif new.preferred_language is not distinct from old.preferred_language then
    -- not a change of the language: the marks are nobody's to write
    new.language_source := old.language_source; new.language_source_at := old.language_source_at;
  elsif new.preferred_language is null then
    -- a lead's person without a language of its own goes by the request — only a client's is «as the company»
    new.language_source := case when new.customer_id is not null then 'company' end;
    new.language_source_at := case when new.customer_id is not null then now() end;
  elsif old.preferred_language is null and old.language_source is null and new.language_source = 'request' then
    new.language_source_at := now();  -- app.fill_contact_language
  else
    new.language_source := null; new.language_source_at := null;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_contact_language_source() from public, anon, authenticated;
create trigger t45_contact_language_source before insert or update on public.contacts
  for each row execute function app.tg_contact_language_source();

-- ---- 2. The request's language → the client's person ----------------------------------------------------------------------
create function app.fill_contact_language(p_contact uuid, p_lang text)
returns void language sql security definer set search_path = '' as $$
  update public.contacts set preferred_language = p_lang, language_source = 'request'
   where id = p_contact and p_lang in ('en', 'es', 'ru') and customer_id is not null and deleted_at is null
     and preferred_language is null and language_source is null;
$$;
revoke all on function app.fill_contact_language(uuid, text) from public, anon, authenticated;

-- the language a lead came with: its main person's, else the request's own (the phone's requestLanguage)
create function app.request_language(p_lead uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select c.preferred_language from public.contacts c
      where c.lead_id = l.id and c.customer_id is null and c.is_primary and c.deleted_at is null limit 1),
    l.language)
  from public.leads l where l.id = p_lead;
$$;
revoke all on function app.request_language(uuid) from public, anon, authenticated;

-- the client's main person — one choice for the reader (app.doc_language) and the writer: the card's own, else the one marked main
create function app.client_main_contact(p_customer uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select c.id from public.customers cu join public.contacts c on c.id = cu.primary_contact_id where cu.id = p_customer and c.deleted_at is null),
    (select c.id from public.contacts c where c.customer_id = p_customer and c.is_primary and c.deleted_at is null limit 1));
$$;
revoke all on function app.client_main_contact(uuid) from public, anon, authenticated;

create function app.fill_client_language(p_customer uuid, p_lang text)
returns void language sql security definer set search_path = '' as $$
  select app.fill_contact_language(app.client_main_contact(p_customer), p_lang);
$$;
revoke all on function app.fill_client_language(uuid, text) from public, anon, authenticated;

-- the body of 20261109120000; the matched person's language through the rule above
CREATE OR REPLACE FUNCTION app.move_lead_people(p_lead_id uuid, p_customer_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  v_target uuid;
  v_company uuid;
  v_primary uuid;
  v_now timestamptz := now();
  v_pos int;
begin
  select company_id, primary_contact_id into v_company, v_primary from public.customers where id = p_customer_id;
  if v_company is null then return; end if;
  if v_primary is null then
    select id into v_primary from public.contacts where customer_id = p_customer_id and is_primary and deleted_at is null;
  end if;
  for r in select * from public.contacts where lead_id = p_lead_id and customer_id is null and deleted_at is null
            order by is_primary desc, created_at, id loop
    -- the same person on the client: a shared phone (last 10 digits) or email
    select c.id into v_target
      from public.contacts c
     where c.customer_id = p_customer_id and c.deleted_at is null
       and (exists (select 1 from app.contact_phone_keys(c.id) a(k) join app.contact_phone_keys(r.id) b(k) on a.k = b.k where a.k is not null)
            or exists (select 1 from app.contact_email_keys(c.id) a(k) join app.contact_email_keys(r.id) b(k) on a.k = b.k))
     order by c.is_primary desc, c.created_at
     limit 1;
    if v_target is not null then
      -- a client person known only by its own columns (made by the app before C1) first gets them as rows,
      -- so adding rows does not hide them
      insert into public.contact_phones (company_id, contact_id, number, label, is_primary, position)
      select c.company_id, c.id, trim(c.phone), 'mobile', true, 0 from public.contacts c
       where c.id = v_target and coalesce(trim(c.phone), '') <> ''
         and not exists (select 1 from public.contact_phones p where p.contact_id = c.id and p.deleted_at is null);
      insert into public.contact_emails (company_id, contact_id, address, is_primary, position)
      select c.company_id, c.id, trim(c.email), true, 0 from public.contacts c
       where c.id = v_target and position('@' in coalesce(c.email, '')) > 1
         and not exists (select 1 from public.contact_emails e where e.contact_id = c.id and e.deleted_at is null);
      select coalesce(max(position) + 1, 0) into v_pos from public.contact_phones where contact_id = v_target and deleted_at is null;
      insert into public.contact_phones (company_id, contact_id, number, label, is_primary, position)
      select v_company, v_target, p.number, p.label,
             not exists (select 1 from public.contact_phones x where x.contact_id = v_target and x.is_primary and x.deleted_at is null) and p.is_primary,
             v_pos + p.position
        from public.contact_phones p
       where p.contact_id = r.id and p.deleted_at is null
         and app.phone_key(p.number) is not null
         and app.phone_key(p.number) not in (select k from app.contact_phone_keys(v_target) t(k) where k is not null);
      select coalesce(max(position) + 1, 0) into v_pos from public.contact_emails where contact_id = v_target and deleted_at is null;
      insert into public.contact_emails (company_id, contact_id, address, is_primary, position)
      select v_company, v_target, e.address,
             not exists (select 1 from public.contact_emails x where x.contact_id = v_target and x.is_primary and x.deleted_at is null) and e.is_primary,
             v_pos + e.position
        from public.contact_emails e
       where e.contact_id = r.id and e.deleted_at is null
         and lower(trim(e.address)) not in (select k from app.contact_email_keys(v_target) t(k));
      -- the person's refusals and language are never lost (TCPA / CAN-SPAM, rule 7): the strict side wins
      update public.contacts t set
        sms_consent_status = case when 'opted_out' in (t.sms_consent_status, r.sms_consent_status) then 'opted_out'
                                  when 'pending_revocation_review' in (t.sms_consent_status, r.sms_consent_status) then 'pending_revocation_review'
                                  when t.sms_consent_status = 'unknown' then r.sms_consent_status else t.sms_consent_status end,
        sms_opted_out_at = least(t.sms_opted_out_at, r.sms_opted_out_at),
        email_unsubscribed_at = least(t.email_unsubscribed_at, r.email_unsubscribed_at)
       where t.id = v_target;
      -- #5062: the request's language — only where none was chosen, «as the company» by hand included
      perform app.fill_contact_language(v_target, r.preferred_language);
      update public.contact_phones set deleted_at = v_now where contact_id = r.id and deleted_at is null;
      update public.contact_emails set deleted_at = v_now where contact_id = r.id and deleted_at is null;
      update public.contacts set deleted_at = v_now, is_primary = false where id = r.id;
    else
      update public.contacts
         set customer_id = p_customer_id,
             is_primary = (v_primary is null),
             role = case when r.role = 'main' and v_primary is not null then 'other' else r.role end
       where id = r.id;
      if v_primary is null then
        v_primary := r.id;
        update public.customers set primary_contact_id = r.id where id = p_customer_id;
      end if;
    end if;
  end loop;
end;
$function$;
revoke all on function app.move_lead_people(uuid, uuid) from public, anon, authenticated;

create or replace function app.tg_lead_people_to_client()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_lang text;
begin
  if new.customer_id is null or (tg_op = 'UPDATE' and old.customer_id is not null) then return null; end if;
  v_lang := app.request_language(new.id);  -- read before the lead's people move
  if tg_op = 'UPDATE' then perform app.move_lead_people(new.id, new.customer_id); end if;
  perform app.fill_client_language(new.customer_id, v_lang);
  return null;
end;
$$;
revoke all on function app.tg_lead_people_to_client() from public, anon, authenticated;
drop trigger t87_lead_people_to_client on public.leads;
create trigger t87_lead_people_to_client after insert or update of customer_id on public.leads
  for each row execute function app.tg_lead_people_to_client();

-- a lead linked before this migration: its estimate goes (sent) or is signed (on the page or on site) in the request's
-- language — the client gets it then, so the invoice that follows is in the same one
create function app.tg_estimate_language_to_client()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    perform app.fill_client_language(new.customer_id, app.request_language(new.lead_id));
  end if;
  return null;
end;
$$;
revoke all on function app.tg_estimate_language_to_client() from public, anon, authenticated;
create trigger t88_estimate_language_to_client after insert or update of status on public.estimates
  for each row when (new.lead_id is not null and new.customer_id is not null and new.status in ('sent', 'awaiting_countersign', 'approved'))
  execute function app.tg_estimate_language_to_client();

-- An invoice the phone makes says when it went by the phone's clock, while the language's mark is the server's: a phone running
-- behind made its invoice «older» than the language of the estimate signed just before it. One clock — the server's, as every
-- invoice the server makes itself (now()). The moment is the same as before: the phone wrote the time it SENT the queued
-- invoice, not the time it was made (due_date is a day of its own in the op and is not touched). Older builds — the same.
-- Not a person's write (service_role, a restore): as given.
create function app.tg_invoice_sent_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and new.sent_at is not null and (tg_op = 'INSERT' or old.sent_at is null) then new.sent_at := now(); end if;
  return new;
end;
$$;
revoke all on function app.tg_invoice_sent_at() from public, anon, authenticated;
create trigger t02_invoice_sent_at before insert or update of sent_at on public.invoices
  for each row execute function app.tg_invoice_sent_at();

-- ---- 3. A request without a language has none (the body of 20261108210000) --------------------------------------------------
create or replace function app.intake_make_lead(p_ep public.intake_endpoints, p_event uuid, p_payload jsonb, p_consent boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := app.intake_text(p_payload, 'phone', 40);
  v_email text := lower(app.intake_text(p_payload, 'email', 254));
  v_lang text := lower(app.intake_text(p_payload, 'language', 5));
  v_cost bigint;
  v_open uuid; v_lead uuid; v_parse text := 'ok';
  v_provider text := lower(app.intake_text(p_payload, 'provider', 30));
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

  -- the same person's open lead: one feed event (≤ 3 a day), nothing else changes on it
  v_open := app.intake_open_lead(p_ep.company_id, v_phone, v_email);
  if v_open is not null then
    if (select count(*) from public.activities a where a.company_id = p_ep.company_id and a.subject_type = 'lead'
          and a.subject_id = v_open and a.kind = 'intake' and a.at > now() - interval '1 day') < 3 then
      insert into public.activities (company_id, subject_type, subject_id, kind, direction, body, meta, actor_id)
      values (p_ep.company_id, 'lead', v_open, 'intake', 'in', app.intake_text(p_payload, 'message', 2000),
              jsonb_build_object('event', p_event::text, 'unconfirmed', '1', 'endpoint', p_ep.kind), null);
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

-- ---- 4. The language of a document: one rule, the phone's docLanguageFor ------------------------------------------------------
-- p_sent — when the document went to the client (null: not yet). The client's main person → (an estimate only) the lead's main
-- person → the lead → the company → en. A language taken from a request later than p_sent is not this document's; «as the
-- company» by hand ends the search for what goes after it.
create function app.doc_language(p_company uuid, p_customer uuid, p_lead uuid, p_sent timestamptz)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    case when m.language_source = 'request' and p_sent < m.language_source_at then null else m.preferred_language end,
    case when m.language_source = 'company' and (p_sent is null or p_sent >= m.language_source_at) then co.doc_language end,
    app.request_language(p_lead),
    co.doc_language,
    'en')
  from public.companies co
  left join public.contacts m on m.id = app.client_main_contact(p_customer)
  where co.id = p_company;
$$;
revoke all on function app.doc_language(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;

-- the version the client's page shows (app.portal_estimate_base): the sent one, else the current
create or replace function app.estimate_doc_language(p_estimate_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select app.doc_language(e.company_id, e.customer_id, e.lead_id,
                          (select coalesce(v.sent_at, v.locked_at) from public.estimate_versions v where v.id = coalesce(e.sent_version_id, e.current_version_id)))
  from public.estimates e where e.id = p_estimate_id;
$$;
revoke all on function app.estimate_doc_language(uuid) from public, anon, authenticated;

-- the body of 20261113020000
create or replace function app.tg_version_terms_on_lock()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_lang text;
  v_set  jsonb;
begin
  if old.locked_at is null and new.locked_at is not null
     and jsonb_typeof(new.calc_inputs) = 'object' and not (new.calc_inputs ? 'terms') then
    -- #5062: this version goes now — the client's language of today, not of an earlier version already sent
    select app.doc_language(e.company_id, e.customer_id, e.lead_id, null) into v_lang from public.estimates e where e.id = new.estimate_id;
    select coalesce(co.estimate_settings, '{}'::jsonb) into v_set from public.companies co where co.id = new.company_id;
    new.calc_inputs := new.calc_inputs || jsonb_build_object('terms', coalesce(
      nullif(btrim(app.estimate_terms_by_lang(v_set) ->> v_lang), ''),
      nullif(btrim(app.estimate_terms_by_lang(v_set) ->> 'en'), ''),
      nullif(btrim(case when jsonb_typeof(v_set -> 'terms') = 'string' then v_set ->> 'terms' end), ''),
      ''));
  end if;
  return new;
end;
$$;
revoke all on function app.tg_version_terms_on_lock() from public, anon, authenticated;

-- the credit memo's letter (the body of 20261118020000)
create or replace function app.credit_note_mail(p_cn uuid, p_by uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; v_email text; v_lang text; v_mail text;
begin
  select * into n from public.credit_notes where id = p_cn;
  if n.id is null then return null; end if;
  v_email := app.clean_email((select coalesce(ce.address, p.email)
                                from public.customers cu
                                join public.contacts p on p.id = cu.primary_contact_id and p.deleted_at is null
                                left join lateral (select x.address from public.contact_emails x
                                                    where x.contact_id = p.id and x.deleted_at is null and app.clean_email(x.address) is not null
                                                    order by x.is_primary desc, x.position, x.created_at limit 1) ce on true
                               where cu.id = n.customer_id and cu.deleted_at is null));
  -- a letter that goes now: the client's language of today (#5062)
  v_lang := app.doc_language(n.company_id, (select cu.id from public.customers cu where cu.id = n.customer_id and cu.deleted_at is null), null, null);
  perform pg_advisory_xact_lock(hashtext('email_outbox_limit'));
  v_mail := case when v_email is null then 'skipped_no_email'
                 when app.email_over_limit(n.company_id) then 'rate_limited'
                 else 'queued' end;
  insert into public.email_outbox (company_id, estimate_id, invoice_id, credit_note_id, kind, lang, status, requested_by)
  values (n.company_id, null, null, n.id, 'credit_note', v_lang, v_mail, p_by);
  return v_mail;
exception when others then
  raise warning 'email_outbox: the credit memo % not queued (%)', p_cn, sqlstate;
  return 'failed_to_queue';
end;
$$;
revoke all on function app.credit_note_mail(uuid, uuid) from public, anon, authenticated;

-- the change order's page (the body of 20261220150000)
create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text; inv public.invoices; v_inv jsonb;
        v_note public.credit_notes; v_cn jsonb;
        v_job jsonb;
begin
  if p_token is null or char_length(p_token) not between 20 and 128 then return null; end if;
  select * into t from app.change_order_of_token(p_token);
  if t.co_id is null then return null; end if;
  select * into co from public.change_orders where id = t.co_id;
  select * into c from public.companies where id = co.company_id;
  select * into j from public.jobs where id = co.job_id;
  -- the client's language (rule 7), as it was when this change order was answered, else first sent (#5062)
  v_lang := app.doc_language(co.company_id, (select cu.id from public.customers cu where cu.id = j.customer_id and cu.deleted_at is null), null,
                             coalesce(co.approved_at, co.declined_at, (select min(k.created_at) from app.change_order_tokens k where k.change_order_id = co.id)));
  if c.closed_at is not null then
    return jsonb_build_object('status', 'closed', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name)));
  end if;
  -- an ended link, a deleted change order, a cancelled or deleted job: nothing of the document (security-check п.4);
  -- a closed job: a change order still waiting for the client (sent) is no longer open to sign or decline (#3736)
  if t.revoked or co.deleted_at is not null or j.deleted_at is not null or j.status = 'cancelled'
     or (j.status = 'closed' and co.status = 'sent') then
    return jsonb_build_object('status', 'revoked', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
  end if;
  select e.number into v_est from public.estimates e where e.id = j.estimate_id;
  -- #3866 (spec 82 §14.3 Ф4, Ф5): the change order's own new invoice (not the final it grew) — what the page prints of it
  -- and, while it is owed, the estimate's live link where the client pays it (stripe_pay_open takes the estimate's token);
  -- a void, deleted or paid one — no link
  if co.status = 'approved' and co.billed_invoice_id is not null then
    select * into inv from public.invoices i
     where i.id = co.billed_invoice_id and i.company_id = co.company_id and i.kind = 'progress'
       and i.status = 'sent' and i.deleted_at is null;
    if inv.id is not null then
      v_inv := jsonb_build_object('title', inv.title, 'total_cents', inv.total_cents, 'due_date', inv.due_date,
                                  'paid', inv.paid_cents >= inv.total_cents,
                                  -- the estimate's page only while its own link is open (not deleted, not revoked or past
                                  -- «valid until»: stripe_pay_open checks the same) and it is this client's (security-check)
                                  'pay_token', case when inv.paid_cents < inv.total_cents
                                                     and exists (select 1 from public.estimates e
                                                                  where e.id = j.estimate_id and e.company_id = co.company_id
                                                                    and e.customer_id = j.customer_id and e.deleted_at is null
                                                                    and app.estimate_link_open(e))
                                                    then app.estimate_current_token(j.estimate_id) end);
    end if;
  end if;
  -- #3867 (spec 82 §15.7): the credit note of this change order — «Вам причитается $X», then what became of it: refunded,
  -- credited (to which invoices of this client), «в следующий счёт». Never a payment's details beyond its kind.
  if co.status = 'approved' then
    select * into v_note from public.credit_notes x where x.change_order_id = co.id and x.company_id = co.company_id;
    if v_note.id is not null then
      v_cn := jsonb_build_object('number', v_note.number, 'amount_cents', v_note.amount_cents, 'tax_cents', v_note.tax_cents,
                                 'refunded_cents', v_note.refunded_cents, 'applied_cents', v_note.applied_cents,
                                 'remaining_cents', v_note.amount_cents - v_note.refunded_cents - v_note.applied_cents, 'auto_credit', v_note.auto_credit,
                                 'applied_to', coalesce((select jsonb_agg(distinct i.number) from public.credit_applications a
                                                           join public.invoices i on i.id = a.invoice_id
                                                          where a.credit_note_id = v_note.id and a.voided_at is null and i.number is not null), '[]'::jsonb));
    end if;
  end if;
  -- #4918 PR В (CA B&P §7159): the contract as this change order changes it — the job's contract today, its approved change
  -- orders, the contract's invoices (the payment schedule) and the credit notes of the earlier change orders. Amounts only:
  -- never a cost, a markup, a note of the office or an id; a draft invoice has no number yet (null).
  v_job := jsonb_build_object(
    'contract_total_cents', j.contract_total_cents,
    -- the company's day (as the approval counts «overdue»): the page never takes the browser's day
    'company_today', (now() at time zone coalesce(c.timezone, 'UTC'))::date,
    'this_seq', co.seq,
    'change_orders', coalesce((select jsonb_agg(jsonb_build_object('seq', x.seq, 'number', x.number, 'cents', x.amount_cents,
                                                                    'approved_at', x.approved_at) order by x.seq)
                                 from public.change_orders x
                                where x.job_id = j.id and x.company_id = co.company_id and x.status = 'approved' and x.deleted_at is null), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object(
                                   'number', case when i.status = 'sent' then nullif(i.number, '') end,
                                   'kind', i.kind, 'total_cents', i.total_cents, 'paid_cents', i.paid_cents,
                                   'credited_cents', i.credited_cents, 'due_date', i.due_date,
                                   'paid_at', case when i.paid_cents + i.credited_cents >= i.total_cents and i.total_cents > 0
                                                   then (select max(p.received_at) from public.payments p
                                                          where p.invoice_id = i.id and p.company_id = i.company_id
                                                            and p.status in ('succeeded', 'partially_refunded') and p.deleted_at is null) end,
                                   'sent', i.status = 'sent',
                                   -- what is on its way (an ACH not settled yet): the page holds and credits by the sum
                                   'pending_cents', coalesce((select sum(p.amount_cents) from public.payments p
                                                               where p.invoice_id = i.id and p.company_id = i.company_id
                                                                 and p.status = 'pending' and p.deleted_at is null), 0))
                                 order by i.sent_at nulls last, i.created_at, i.id)
                            from public.invoices i
                           where i.job_id = j.id and i.company_id = co.company_id and i.kind in ('deposit', 'progress', 'final')
                             and i.status <> 'void' and i.deleted_at is null), '[]'::jsonb),
    -- the credit notes of the job's OTHER change orders (this one's own is credit_note above) — as the app's payWay counts
    'credit_notes_cents', coalesce((select sum(n.amount_cents) from public.credit_notes n
                                      join public.change_orders x on x.id = n.change_order_id and x.company_id = n.company_id
                                     where x.job_id = j.id and n.company_id = co.company_id and x.id <> co.id
                                       and x.status = 'approved' and x.deleted_at is null), 0),
    -- this change order's own invoice («a separate invoice INV-…»): its number while it stands (not void, not deleted)
    'billed_invoice_number', (select nullif(b.number, '') from public.invoices b
                               where b.id = co.billed_invoice_id and b.company_id = co.company_id
                                 and b.status <> 'void' and b.deleted_at is null));
  return jsonb_build_object(
    'credit_note', v_cn,
    'status', co.status, 'number', co.number, 'reason', nullif(btrim(app.co_text_clean(co.reason, true)), ''),
    -- only what the page prints, by a list (never a cost, a markup or a note of the office, whatever the phone wrote)
    'lines', coalesce((select jsonb_agg((select coalesce(jsonb_object_agg(e.key, case
                                            -- #3785: a row saved before the checks (20261117950000, 960000) is printed clean
                                            when jsonb_typeof(e.value) = 'string' and e.key in ('name', 'unit')
                                              then to_jsonb(btrim(app.co_text_clean(e.value #>> '{}', false)))
                                            when jsonb_typeof(e.value) = 'string' and e.key = 'description'
                                              then to_jsonb(app.co_text_clean(e.value #>> '{}', true))
                                            else e.value end), '{}'::jsonb) from jsonb_each(l) e
                                          where e.key in ('id', 'name', 'description', 'quantity', 'unit', 'unitPriceCents', 'taxable'))
                                        order by n)
                         from jsonb_array_elements(case when jsonb_typeof(co.doc -> 'lines') = 'array' then co.doc -> 'lines' else '[]'::jsonb end)
                              with ordinality x(l, n)), '[]'::jsonb),
    'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents,
    'estimate_number', v_est, 'job_title', j.title, 'doc_language', v_lang,
    'approved_at', co.approved_at, 'declined_at', co.declined_at,
    -- how it was approved (manual — the office by word; on_site — at the job; portal — on this page) and whether the client
    -- has signed (on_site / portal, or a signature added after the office's «yes»): never the signature or the name (#3797)
    'approval_method', case when co.status = 'approved' then co.approval_method end,
    'signed', co.status = 'approved' and exists (select 1 from public.change_order_approvals a
                                                 where a.change_order_id = co.id and a.company_id = co.company_id and a.decision = 'approved' and a.signature_svg is not null),
    'invoice', v_inv,
    'job_total', v_job,
    'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;
