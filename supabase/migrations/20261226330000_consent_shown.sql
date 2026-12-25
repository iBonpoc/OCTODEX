-- #5330: which E-SIGN consent the client saw. The record of a signature said only «consent: yes»; the words changed in #5347, so an
-- old and a new signature could not be told apart. Now a signature keeps the version, the language and the text itself.
-- Rule 16: only additions — a list, three empty columns, a trigger, two optional parameters on the five doors the app signs by.
-- * app.esign_consents — the words by version and language. Never changed: other words are a new version, a new row. Nobody's.
-- * The phone names the version and the language it SHOWED (a signature waits in the queue: the words may have changed since). The
--   server writes the text from its own list with the company's name as it is when the signature is written (renamed while a
--   signature waited in the queue — the new name). A text from the phone or from /p/ is never
--   taken: a version or a language not in the list — all three stay empty («not given»), the signature is taken as before.
-- * consent_version, consent_lang, consent_text of estimate_approvals and change_order_approvals: set by the trigger only, for the
--   client's signature with the consent. By word, a refusal, the company's own signature — empty. Signatures made before — empty.
-- * The parameter reaches the trigger as a setting of the transaction (as app.signing_estimate does): the functions that sign and
--   count the money are not touched. The doors are dropped and made anew: a second overload would leave the call of an older build
--   without one answer (PostgREST). Their bodies are the last ones plus the first line.
-- Rule 18: revoke, then the grants each door had. Test: core_rls.sql T804.

set lock_timeout = '5s';   -- two live tables: rather fail and be run again than hold every signature behind a long read

create table app.esign_consents (
  version text not null check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  lang    text not null check (lang in ('en', 'es', 'ru')),
  body    text not null,
  note    text not null check (note like '%{company}%'),   -- {company} — whose paper copy the client may ask for
  note_us text not null,                                   -- a company without a name
  primary key (version, lang)
);
alter table app.esign_consents enable row level security;
alter table app.esign_consents force row level security;
revoke all on table app.esign_consents from public, anon, authenticated;
create trigger t01_append_only before update or delete on app.esign_consents for each row execute function app.tg_append_only();
insert into app.esign_consents (version, lang, body, note, note_us) values
  ('2026-12-25', 'en', 'I agree to sign electronically and receive my copy electronically (E-SIGN)',
   'This consent is for this document only. You can sign on paper instead or ask {company} for a paper copy.',
   'This consent is for this document only. You can sign on paper instead or ask us for a paper copy.'),
  ('2026-12-25', 'es', 'Acepto firmar electrónicamente y recibir mi copia en formato electrónico (E-SIGN)',
   'Este consentimiento es solo para este documento. También puede firmar en papel o pedir a {company} una copia en papel.',
   'Este consentimiento es solo para este documento. También puede firmar en papel o pedirnos una copia en papel.'),
  ('2026-12-25', 'ru', 'Согласен(на) подписать электронно и получить копию в электронном виде',
   'Согласие только на этот документ. Можно подписать на бумаге или попросить у {company} бумажную копию.',
   'Согласие только на этот документ. Можно подписать на бумаге или попросить у нас бумажную копию.');

alter table public.estimate_approvals add column consent_version text, add column consent_lang text, add column consent_text text;
alter table public.change_order_approvals add column consent_version text, add column consent_lang text, add column consent_text text;

-- what the door was told, kept for the insert below only when the list has it
create function app.consent_shown(p_version text, p_lang text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.consent_shown',
    coalesce((select c.version || ' ' || c.lang from app.esign_consents c where c.version = p_version and c.lang = p_lang), ''), true);
end;
$$;
revoke all on function app.consent_shown(text, text) from public, anon, authenticated;

create function app.tg_consent_shown()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_shown text := coalesce(current_setting('app.consent_shown', true), ''); c app.esign_consents; v_name text;
begin
  perform set_config('app.consent_shown', '', true);   -- said for one signature: the next one says its own
  new.consent_version := null; new.consent_lang := null; new.consent_text := null;
  if v_shown = '' or new.decision <> 'approved' or new.esign_consent is not true or new.signature_svg is null
     or to_jsonb(new) ->> 'party' = 'contractor' then
    return new;
  end if;
  select * into c from app.esign_consents x where x.version = split_part(v_shown, ' ', 1) and x.lang = split_part(v_shown, ' ', 2);
  if c.version is null then return new; end if;
  -- one line, as the screen shows it
  select btrim(regexp_replace(coalesce(nullif(co.dba, ''), co.name), '\s+', ' ', 'g')) into v_name from public.companies co where co.id = new.company_id;
  new.consent_version := c.version;
  new.consent_lang := c.lang;
  new.consent_text := c.body || E'\n' || case when coalesce(v_name, '') = '' then c.note_us else replace(c.note, '{company}', v_name) end;
  return new;
end;
$$;
revoke all on function app.tg_consent_shown() from public, anon, authenticated;
create trigger t05_consent_shown before insert on public.estimate_approvals for each row execute function app.tg_consent_shown();
create trigger t05_consent_shown before insert on public.change_order_approvals for each row execute function app.tg_consent_shown();

-- the reader of another's deals gives every column but a list: the consent is of the signature's record — not a salesman's of another deal
-- (as the signature itself, T4986). The technician's reader names its columns and does not give it; the row itself he reads only where he
-- reads the signature
create or replace function public.sales_foreign_estimate_approvals(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select a.id::text, to_jsonb(a) - array['selection', 'signature_svg', 'document_hash', 'consent_version', 'consent_lang', 'consent_text']
    from public.estimate_approvals a
   where a.company_id = p_company_id and a.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_estimate(a.estimate_id)
   order by 1;
$$;
revoke all on function public.sales_foreign_estimate_approvals(uuid) from public, anon, authenticated;
grant execute on function public.sales_foreign_estimate_approvals(uuid) to authenticated;

-- ---- the five doors: the last bodies plus the first line ---------------------------------------------------------------
drop function public.portal_accept(text, uuid, uuid[], text, text, boolean, text, uuid, uuid, uuid);
create FUNCTION public.portal_accept(p_token text, p_option_id uuid, p_addon_ids uuid[], p_signer text, p_svg text, p_consent boolean, p_channel text DEFAULT 'portal'::text, p_job_id uuid DEFAULT NULL::uuid, p_visit_id uuid DEFAULT NULL::uuid, p_invoice_id uuid DEFAULT NULL::uuid, p_consent_version text default null, p_consent_lang text default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_company uuid; v_status text;
begin
  perform app.consent_shown(p_consent_version, p_consent_lang);
  select id, company_id, status into v_id, v_company, v_status from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if not found or p_token is null then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  -- on site by the token (an old app): only someone who reads this estimate, as accept_on_site (#2020);
  -- a signature already made goes on to the «repeat» answer as before (an old phone's queue, rule 16)
  if p_channel = 'on_site' and v_status not in ('awaiting_countersign', 'approved')
     and (not (app.is_staff(v_company) or app.can_read_estimate(v_id)) or app.sales_foreign_estimate(v_id)) then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  -- #3724: the client by the link acts with no account — no id of someone logged in to another company in this one's records
  if p_channel is distinct from 'on_site' and not app.is_member(v_company) then
    perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  end if;
  perform app.estimate_client_accept(v_id, p_token, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, p_channel, p_job_id, p_invoice_id);
  return public.portal_estimate(p_token);
end;
$function$;
revoke all on function public.portal_accept(text, uuid, uuid[], text, text, boolean, text, uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.portal_accept(text, uuid, uuid[], text, text, boolean, text, uuid, uuid, uuid, text, text) to anon, authenticated;

drop function public.accept_on_site_as(uuid, uuid, uuid, uuid, uuid[], text, text, boolean, uuid, uuid, bigint);
create function public.accept_on_site_as(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_option_id uuid, p_addon_ids uuid[], p_signer text, p_svg text,
  p_consent boolean, p_job_id uuid default null, p_invoice_id uuid default null, p_total_cents bigint default null, p_consent_version text default null, p_consent_lang text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, p_op_id, 'sign'); v jsonb;
begin
  perform app.consent_shown(p_consent_version, p_consent_lang);
  if ok ? 'done' then return ok -> 'done'; end if;
  if p_total_cents is null then v := public.accept_on_site(p_estimate_id, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, p_job_id, p_invoice_id);
  else v := public.accept_on_site(p_estimate_id, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, p_job_id, p_invoice_id, p_total_cents); end if;
  return app.estimate_client_done(p_estimate_id, p_customer_id, p_op_id, 'sign', ok, v);
end;
$$;
revoke all on function public.accept_on_site_as(uuid, uuid, uuid, uuid, uuid[], text, text, boolean, uuid, uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.accept_on_site_as(uuid, uuid, uuid, uuid, uuid[], text, text, boolean, uuid, uuid, bigint, text, text) to authenticated;

drop function public.sign_estimate_on_site_as(uuid, uuid, uuid, text, text, bigint);
create function public.sign_estimate_on_site_as(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_signer text, p_svg text, p_total_cents bigint default null, p_consent_version text default null, p_consent_lang text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, p_op_id, 'sign'); v text;
begin
  perform app.consent_shown(p_consent_version, p_consent_lang);
  if ok ? 'done' then return ok -> 'done'; end if;
  if p_total_cents is null then v := public.sign_estimate_on_site(p_estimate_id, p_signer, p_svg);
  else v := public.sign_estimate_on_site(p_estimate_id, p_signer, p_svg, p_total_cents); end if;
  return app.estimate_client_done(p_estimate_id, p_customer_id, p_op_id, 'sign', ok, jsonb_build_object('status', v));
end;
$$;
revoke all on function public.sign_estimate_on_site_as(uuid, uuid, uuid, text, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.sign_estimate_on_site_as(uuid, uuid, uuid, text, text, bigint, text, text) to authenticated;

drop function public.portal_accept_change_order(text, text, boolean, bigint);
create function public.portal_accept_change_order(p_token text, p_svg text, p_consent boolean, p_expected_cents bigint, p_consent_version text default null, p_consent_lang text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t record; r jsonb;
begin
  perform app.consent_shown(p_consent_version, p_consent_lang);
  if p_token is null or char_length(p_token) not between 20 and 128 then
    raise exception 'change order: the link is not valid' using errcode = '22023', hint = 'change_order_link';
  end if;
  select * into t from app.change_order_of_token(p_token);
  if t.co_id is null or t.revoked then
    raise exception 'change order: the link is not valid' using errcode = '22023', hint = 'change_order_link';
  end if;
  if app.company_closed((select co.company_id from public.change_orders co where co.id = t.co_id)) then
    raise exception 'change order: the link is not valid' using errcode = '22023', hint = 'change_order_link';
  end if;
  -- an employee of the company never signs or declines for the client by the client's link (#2020, security-check п.1)
  if app.is_member((select co.company_id from public.change_orders co where co.id = t.co_id)) then
    raise exception 'change order: the client signs on the link' using errcode = '42501', hint = 'member_portal_sign';
  end if;
  -- the client acts with no account (security-check re-check п.1): someone logged in to another company on the same site
  -- leaves no id in this company's records — activities.actor_id, updated_by, status_events, audit_log read auth.uid()
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  -- the page gets only what it shows (security-check, third pass п.2): no id, no job money
  r := app.change_order_approve_as(t.co_id, 'portal', p_svg, p_consent, p_expected_cents, null, p_token);
  return jsonb_strip_nulls(jsonb_build_object('status', r ->> 'status', 'signature_added', r -> 'signature_added', 'already_signed', r -> 'already_signed'));
end;
$$;
revoke all on function public.portal_accept_change_order(text, text, boolean, bigint, text, text) from public, anon, authenticated;
grant execute on function public.portal_accept_change_order(text, text, boolean, bigint, text, text) to anon, authenticated;

drop function public.change_order_approve(uuid, text, text, boolean, bigint, bigint);
create function public.change_order_approve(p_id uuid, p_method text,
                                                       p_signature_svg text default null, p_consent boolean default false,
                                                       p_expected_cents bigint default null, p_row_version bigint default null, p_consent_version text default null, p_consent_lang text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders; r jsonb;
begin
  perform app.consent_shown(p_consent_version, p_consent_lang);
  -- #5146: a technician and a change order with nothing left to sign: the answer does not depend on the sum he names
  select * into co from public.change_orders where id = p_id and deleted_at is null;
  if co.id is not null and p_expected_cents is not null and not app.is_staff(co.company_id) and app.change_order_can_write(co.company_id, co.job_id) then
    if co.status = 'declined' then
      raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
    end if;
    if co.status = 'approved'
       and exists (select 1 from public.change_order_approvals a
                    where a.company_id = co.company_id and a.change_order_id = co.id and a.decision = 'approved' and a.channel in ('on_site', 'portal'))
       and not exists (select 1 from public.change_order_approvals a
                        where a.company_id = co.company_id and a.change_order_id = co.id and a.decision = 'approved' and a.created_by = auth.uid()) then
      raise exception 'change order: signed meanwhile' using errcode = '22023', hint = 'change_order_conflict';
    end if;
  end if;
  r := app.change_order_approve_as(p_id, p_method, p_signature_svg, p_consent, p_expected_cents, p_row_version, null);
  -- #5146: the job's sum — the office side's
  return case when app.is_staff(co.company_id) then r else r - 'contract_total_cents' end;
end;
$$;
revoke all on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint, text, text) to authenticated;
