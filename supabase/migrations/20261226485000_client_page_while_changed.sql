-- #5381: what the client's page of an estimate says while a sent estimate is being changed, and after it is sent again.
-- * app.portal_estimate_base — the body of 20261226420000, plus: in `draft` the page gets the head only (the company; the number and the
--   client's name — once a version went to him); `updated_at` — the day a version was sent after another one, by this link.
-- * public.portal_estimate — the body of 20261226260000: in `draft` nothing is added but the language.
-- * public.sign_estimate_on_site_as — the body of 20261226330000, + p_version_id: the version on the employee's phone. A quick estimate is
--   signed by its total alone (no option is named); another version with the same total was not told apart. The client's page and
--   accept_on_site name the option: an option is a row of one version, a sent version's rows never change (t40_child_lock) — T816.
-- Rule 16: two bodies replaced; the third function is made anew with one more optional argument — a phone that does not send it signs as before.
-- A page of an older build reads the `draft` answer as before («being updated»): `doc` is one empty option, never missing.
-- * an index on revoked_link_tokens (estimate_id): every opening of a client's link reads the revoked links of its estimate now.
-- Rule 18: the grants stand, repeated here. No policy or sum is changed, no column. Test: core_rls.sql T816.

set lock_timeout = '5s';

create index if not exists revoked_link_tokens_estimate_id_idx on public.revoked_link_tokens (estimate_id);

create or replace function app.portal_estimate_base(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  e   public.estimates;
  v   public.estimate_versions;
  co  public.companies;
  a   public.estimate_approvals;
  ca  public.estimate_approvals;
  dep_paid boolean;
  since timestamptz;
begin
  select * into e from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if not found or p_token is null then
    return null;
  end if;
  select * into co from public.companies where id = e.company_id;
  -- 7а-3 (S22a): the company was closed by its owner — only its name; before «expired»/«declined» (they give the phone),
  -- before sent → viewed and the notification (nobody works there any more)
  if co.closed_at is not null then
    return jsonb_build_object('status', 'closed', 'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name)));
  end if;
  -- #5381: the links before a revoke are not this one: a draft given to another client gets a new link (t28_estimate_link_client)
  select coalesce(max(r.revoked_at), '-infinity') into since from public.revoked_link_tokens r where r.estimate_id = e.id;
  if e.status = 'draft' and e.link_revoked_at is null then
    -- #5381: what is being changed is not sent, what was sent is not to be signed any more — the head only, also past «valid until» (the
    -- next send sets a new day). `sent_at` — the client of this link had a version; none — nothing was sent to him yet.
    -- `doc` — one empty option: a page of an older build reads an answer without a document as «link not valid»
    return jsonb_build_object('status', 'draft', 'company', app.client_letterhead(co.id),
        'doc', '{"options": [{"id": "draft", "name": "", "lines": []}], "settings": {"discount": null, "tax": {"enabled": false, "rateBps": 0, "groups": {}}, "deposit": {"kind": "none"}}}'::jsonb)
      || coalesce((select jsonb_build_object('number', e.number, 'sent_at', x.sent_at,
                     'customer', (select jsonb_build_object('name', cu.display_name) from public.customers cu where cu.id = e.customer_id))
                     from public.estimate_versions x where x.id = e.sent_version_id and x.sent_at >= since), '{}'::jsonb);
  end if;
  if not app.estimate_link_open(e) then
    -- past "valid until" (unsigned): only who to call, nothing of the estimate (E2b, plan audit 05.11).
    -- A revoked link has no token any more, so it never reaches here (the page says "link not valid").
    return jsonb_build_object('status', 'expired',
      'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name), 'phone', co.phone));
  end if;
  if e.status = 'declined' then
    -- the company declined (E2b, security-check 05.11): only what the page shows — who declined and who to call
    return jsonb_build_object('status', 'declined',
      'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name), 'phone', co.phone));
  end if;
  select * into v from public.estimate_versions where id = coalesce(e.sent_version_id, e.current_version_id);
  select * into a from public.estimate_approvals where estimate_id = e.id and decision = 'approved' and party = 'customer' order by signed_at desc limit 1;
  select * into ca from public.estimate_approvals where estimate_id = e.id and decision = 'approved' and party = 'contractor' order by signed_at desc limit 1;
  select exists (
    select 1 from public.jobs j join public.invoices i on i.job_id = j.id
     where j.estimate_id = e.id and i.kind = 'deposit' and i.paid_cents > 0
  ) into dep_paid;

  -- first view by the client (not by an employee): sent → viewed, a notification to the contractor
  if e.status = 'sent' and not app.is_member(e.company_id) then
    update public.estimates set status = 'viewed', viewed_count = viewed_count + 1, last_viewed_at = now() where id = e.id;
    insert into public.notifications (company_id, kind, estimate_id, payload)
    select e.company_id, 'estimate.viewed', e.id,
           jsonb_build_object('customer', c.display_name, 'number', e.number)
      from public.customers c where c.id = e.customer_id;
    e.status := 'viewed';
  elsif e.status in ('viewed', 'awaiting_countersign', 'approved') and not app.is_member(e.company_id) then
    update public.estimates set viewed_count = viewed_count + 1, last_viewed_at = now() where id = e.id;
  end if;

  return jsonb_build_object(
    'number', e.number,
    'title', e.title,
    'status', e.status,
    'sent_at', v.sent_at,
    'valid_until', e.expires_at,
    'doc', app.client_doc(v.calc_inputs, v.locked_at is not null),  -- 20261106180000: never our costs
    -- #5330: one letterhead for every document of the client; the Terms are the estimate's own
    'company', app.client_letterhead(co.id) || jsonb_build_object('terms', co.estimate_settings ->> 'terms'),
    -- the client sees their own main phone and email on their document
    'customer', (select jsonb_build_object('name', cu.display_name, 'phone', pc.phone, 'email', pc.email)
                   from public.customers cu left join public.contacts pc on pc.id = cu.primary_contact_id and pc.deleted_at is null
                  where cu.id = e.customer_id),
    'property', app.client_job_place(e.property_id),
    'approval', case when a.id is null then null else jsonb_build_object(
                  'option_id', a.option_id, 'signer_name', a.signer_name, 'signed_at', a.signed_at,
                  'signature_svg', a.signature_svg, 'selection', a.selection - 'job_id' - 'invoice_id',
                  'channel', a.channel,
                  -- on site: the employee whose device the client signed on (signature record, security-check 05.11)
                  'device_user', (select u.full_name from public.users u where u.id = a.signer_user_id)) end,
    'countersign', case when ca.id is null then null else jsonb_build_object(
                  'signer_name', ca.signer_name, 'signer_title', ca.signer_title, 'his', ca.signer_his,
                  'signed_at', ca.signed_at, 'signature_svg', ca.signature_svg) end,
    'deposit_paid', dep_paid,
    -- #5205: the company's day — «overdue» is never counted by the browser's
    'company_today', (now() at time zone coalesce(co.timezone, 'America/Los_Angeles'))::date,
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'title', i.title, 'kind', i.kind,
                                                            'total', i.total_cents, 'paid', i.paid_cents, 'due_date', i.due_date)
                                           -- #5205: what came of it — only once the client signed, of a live job, and an invoice of this very client
                                           || case when e.status in ('awaiting_countersign', 'approved') and j.deleted_at is null
                                                        and i.company_id = e.company_id and j.company_id = e.company_id and i.customer_id = e.customer_id
                                                   then app.client_invoice_money(i) else '{}'::jsonb end
                                           order by i.created_at)
                            from public.invoices i join public.jobs j on j.id = i.job_id
                           where j.estimate_id = e.id and i.status = 'sent' and i.deleted_at is null), '[]'::jsonb)
  )
  -- #5384: the document's head as it was signed (no logo: today's is in «company») — only while that signature stands: an estimate opened again keeps
  -- the old row; none kept — no key
  || case when e.status in ('awaiting_countersign', 'approved') and a.signed_copy is not null
          then jsonb_build_object('signed_copy', a.signed_copy)
          else '{}'::jsonb end
  -- #5381: another version went to this client before — the day this one was sent
  || case when e.status in ('sent', 'viewed') and exists (select 1 from public.estimate_versions p
                 where p.estimate_id = e.id and p.id <> v.id and p.sent_at < v.sent_at and p.sent_at >= since)
          then jsonb_build_object('updated_at', v.sent_at)
          else '{}'::jsonb end;
end;
$$;
revoke all on function app.portal_estimate_base(text) from public, anon, authenticated;  -- only the public wrapper calls it

create or replace function public.portal_estimate(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  r jsonb;
  v_id uuid;
  v_company uuid;
begin
  r := app.portal_estimate_base(p_token);
  if r is null then
    return null;
  end if;
  select id, company_id into v_id, v_company from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if r ->> 'status' in ('closed', 'draft') then   -- #5381: being updated — no sum of the job, no way to pay
    return r || jsonb_build_object('doc_language', app.estimate_doc_language(v_id));
  end if;
  -- #1304: the company's default Terms by language — the page shows them only for an estimate without its own
  -- (features/estimateTerms termsForClient: the client's language → en → the old single text)
  -- a signed estimate without its own Terms (made before #1304) keeps what it showed then — the old single text
  -- (company.terms), never a newer default in another language (security-check of #1304)
  if r ? 'doc' and coalesce(r ->> 'status', '') not in ('approved', 'awaiting_countersign') and coalesce(jsonb_typeof(r -> 'approval'), 'null') = 'null' then
    r := jsonb_set(r, '{company,terms_by_lang}',
           coalesce((select app.estimate_terms_by_lang(co.estimate_settings) from public.companies co where co.id = v_company), '{}'::jsonb));
  end if;
  return r || jsonb_build_object(
    'doc_language', app.estimate_doc_language(v_id),
    'simulated_pay', app.company_simulates_payments(v_company),
    -- the company's Stripe account takes charges; the page then shows the real Payment Element
    'online_pay', exists (select 1 from public.stripe_accounts s where s.company_id = v_company and s.charges_enabled)
                  and exists (select 1 from public.estimates e where e.id = v_id and app.estimate_link_open(e)),
    -- ACH on its way per invoice of this estimate: not money yet, but the client must not pay it twice
    'pending', coalesce((select jsonb_object_agg(x.invoice_id, x.cents)
                           from (select p.invoice_id, sum(p.amount_cents) as cents
                                   from public.payments p join public.invoices i on i.id = p.invoice_id
                                   join public.jobs j on j.id = i.job_id
                                  where j.estimate_id = v_id and p.status = 'pending' and p.deleted_at is null
                                    and i.deleted_at is null and i.status = 'sent'
                                  group by p.invoice_id) x), '{}'::jsonb),
    -- #3131 В3б-2c: the contract in parts — the approved change orders of the estimate's job, oldest first, and the job's
    -- contract (the estimate's part = contract − their sum, as the phone's contractParts). Only what the client agreed to
    -- and may see: number, №, when and how it was agreed, its amount — no costs, no signer, no draft / sent / declined ones.
    -- A deleted or cancelled job shows neither (the change order's own page says «link no longer valid» then, 930000).
    'contract_total', (select j.contract_total_cents from public.jobs j
                        where j.estimate_id = v_id and j.deleted_at is null and j.status <> 'cancelled'),
    'change_orders', coalesce((select jsonb_agg(jsonb_build_object('seq', c.seq, 'number', c.number, 'method', c.approval_method,
                                                                    'approved_at', c.approved_at, 'cents', c.amount_cents)
                                                 order by c.seq)
                                 from public.change_orders c join public.jobs j on j.id = c.job_id
                                where j.estimate_id = v_id and j.deleted_at is null and j.status <> 'cancelled'
                                  and c.status = 'approved' and c.deleted_at is null), '[]'::jsonb),
    -- #5139, #5161: the job's credit notes, one sum: the invoices bill that much again, the page says so under the job's sum. Only for a
    -- signed estimate, of a job that is not cancelled or deleted (as contract_total); no number, id or state of a note
    'credit_notes_total', case when r ->> 'status' in ('approved', 'awaiting_countersign')
                               then (select sum(n.amount_cents)::bigint from public.credit_notes n join public.jobs j on j.id = n.job_id
                                      where j.estimate_id = v_id and n.company_id = v_company and j.deleted_at is null and j.status <> 'cancelled') end,
    -- #4858: how the client may pay the invoices of a signed estimate — the company's switched-on ways (no ids)
    -- (a cancelled job's page shows no invoices — and no ways, as contract_total)
    'pay_ways', case when r ->> 'status' in ('approved', 'awaiting_countersign')
                          and not exists (select 1 from public.jobs j where j.estimate_id = v_id and j.deleted_at is null and j.status = 'cancelled')
                     then (select app.pay_ways_public(co.payment_settings) from public.companies co where co.id = v_company)
                end);
end;
$$;
revoke all on function public.portal_estimate(text) from public, anon, authenticated;
grant execute on function public.portal_estimate(text) to anon, authenticated;

drop function public.sign_estimate_on_site_as(uuid, uuid, uuid, text, text, bigint, text, text);
create function public.sign_estimate_on_site_as(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_signer text, p_svg text, p_total_cents bigint default null, p_consent_version text default null, p_consent_lang text default null, p_version_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, p_op_id, 'sign'); v text;
begin
  perform app.consent_shown(p_consent_version, p_consent_lang);
  if ok ? 'done' then return ok -> 'done'; end if;
  -- under the lock of app.estimate_for_client; no right to the estimate (null) — the refusal of the old door
  if ok is not null and p_version_id is not null
     and exists (select 1 from public.estimates e where e.id = p_estimate_id and e.status in ('sent', 'viewed') and e.sent_version_id is distinct from p_version_id) then
    raise exception 'the estimate changed: the client saw another version' using errcode = '22023', hint = 'estimate_version_changed';
  end if;
  if p_total_cents is null then v := public.sign_estimate_on_site(p_estimate_id, p_signer, p_svg);
  else v := public.sign_estimate_on_site(p_estimate_id, p_signer, p_svg, p_total_cents); end if;
  return app.estimate_client_done(p_estimate_id, p_customer_id, p_op_id, 'sign', ok, jsonb_build_object('status', v));
end;
$$;
revoke all on function public.sign_estimate_on_site_as(uuid, uuid, uuid, text, text, bigint, text, text, uuid) from public, anon, authenticated;
grant execute on function public.sign_estimate_on_site_as(uuid, uuid, uuid, text, text, bigint, text, text, uuid) to authenticated;
