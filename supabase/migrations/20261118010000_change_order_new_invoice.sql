-- #3866, #3865 (spec 82 §14.3 Ф4, Ф5; решения основателя #3858, #3859 «по совету», 03.12.2026): the money of an approved
-- change order when the job's final is already in the client's hands.
--
-- * Ф4 (#3865): a final paid in part, with a payment on its way (payments.status = pending: ACH, a card) or overdue (its
--   due date before the company's day) is never grown by a positive change order — a new invoice of the change order's
--   amount instead (before: the final grew and, its old date past, was «просрочен» at once). Ф3 (sent, nothing paid,
--   nothing on its way, not overdue) and Ф6 (a draft) grow as before; a negative one takes from the final as before (never
--   below its payments). The engine's approveChangeOrder keeps the same rule (packages/estimating-engine, С16).
-- * Ф4, Ф5 (#3866): the new invoice is due the day of approval (the company's day) + the company's new setting «Срок оплаты
--   счетов» — companies.payment_settings.invoice_due_days (0 «при получении» by default, 15, 30; no new column: the jsonb
--   is already the company's and its grants are the same); titled in the client's language «Доп. работы №N к смете EST-…»
--   (en «Extra work #N to estimate EST-…», es «Trabajo adicional n.º N del presupuesto EST-…»), not «CO-0001»; sent at once
--   (sent_at, rule 5: the sheet says «Новый счёт $X уйдёт клиенту» before the tap) and the client's letter is queued in
--   public.email_outbox (kind change_order_invoice — sent by П1b, as the signed copy; errors never roll back the approval).
-- * email_outbox (rule 16, step 1 — only additions): kind 'change_order_invoice'; invoice_id and change_order_id (nullable,
--   their indexes); estimate_id may be null — one of estimate_id / invoice_id is always set. A row of a change order's
--   invoice is keyed by its invoice and change order, never by the estimate (estimate_id null: the «one automatic signed
--   copy» index (estimate_id, kind) never meets it, two change orders of one estimate get two letters) and carries no
--   employee (requested_by null: on /p/ no one asked — security-check); one letter per change order (its own unique index).
--   Sending it (public.email_claim by kind, the invoice still sent) is П1b's — #3904; until then the row waits.
-- * public.portal_change_order (the body of 20261117990000 plus one key, rule 16 — old builds read the old keys): after
--   the client's yes the page shows the change order's new invoice — its title, sum, due date, paid or not — and, while it
--   is owed and the estimate's own link is open (this client's estimate, not deleted or revoked), the estimate's live link
--   where it is paid (/p/<estimate token>: stripe_pay_open takes that token; the same client holds both links). Paying by
--   the change order's own link (no estimate token on this page) — #3910. A final grown by it (Ф3) is not «its» invoice: not shown. Grants as before.
-- public.change_order_approve keeps its signature; app.change_order_approve_as is the body of 20261117890000 with step 5 and
-- the new invoice changed. Rule 18: no new public function. Tests: core_rls.sql T595–T601; upgrade/20261118010000_*.

-- ---- 1. The outbox takes the change order's invoice --------------------------------------------------------------------
alter table public.email_outbox drop constraint if exists email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind in ('signed_copy', 'change_order_invoice'));
alter table public.email_outbox alter column estimate_id drop not null;
alter table public.email_outbox add column if not exists invoice_id uuid;
alter table public.email_outbox add column if not exists change_order_id uuid;
alter table public.email_outbox add constraint email_outbox_invoice_fk foreign key (company_id, invoice_id) references public.invoices (company_id, id);
alter table public.email_outbox add constraint email_outbox_change_order_fk foreign key (company_id, change_order_id) references public.change_orders (company_id, id);
alter table public.email_outbox add constraint email_outbox_subject_check check (estimate_id is not null or invoice_id is not null);
-- rule16: small (email_outbox is a short queue — a few rows a day per company)
create index if not exists email_outbox_invoice_idx on public.email_outbox (company_id, invoice_id) where invoice_id is not null;
-- rule16: small (email_outbox is a short queue — a few rows a day per company)
create index if not exists email_outbox_change_order_idx on public.email_outbox (company_id, change_order_id) where change_order_id is not null;
-- rule16: small (email_outbox is a short queue — a few rows a day per company)
create unique index if not exists email_outbox_change_order_once on public.email_outbox (change_order_id) where kind = 'change_order_invoice';
alter table public.email_outbox add constraint email_outbox_change_order_kind_check
  check (kind <> 'change_order_invoice' or (invoice_id is not null and change_order_id is not null and estimate_id is null));

-- ---- 2. The approval -------------------------------------------------------------------------------------------------
create or replace function app.change_order_approve_as(p_id uuid, p_method text, p_signature_svg text, p_consent boolean,
                                                       p_expected_cents bigint, p_row_version bigint, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  -- the client on /p/ (p_token: only public.portal_accept_change_order passes the link) — never an account's id in the record
  p_portal boolean := p_token is not null;
  v_uid uuid := case when p_token is null then auth.uid() end;
  co public.change_orders;
  j public.jobs;
  fin public.invoices;
  inv public.invoices;
  v_contract bigint;
  v_next bigint;
  v_floor bigint;
  v_paid bigint;
  v_fin_total bigint;
  v_share bigint;
  v_kind text := 'none';
  v_invoice uuid;
  v_today date;
  v_due_days integer;
  v_lang text;
  v_est text;
  v_title text;
  v_email text;
  v_mail text;
  v_touched boolean;
  v_signer text;
  v_headers jsonb;
  v_ip inet;
  v_ua text;
begin
  -- the client on /p/ (p_portal: only public.portal_accept_change_order, by a live link) — no account; else an employee
  if not p_portal and v_uid is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  if p_method is null or (not p_portal and p_method not in ('manual', 'on_site')) or (p_portal and p_method <> 'portal') then
    raise exception 'change order: method % is not taken here', p_method using errcode = '22023';
  end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or (not p_portal and not app.change_order_can_write(co.company_id, co.job_id)) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  -- another amount is refused before any lock (security-check п.7: a link's holder does not hold the job's row by retries)
  if p_expected_cents is null or p_expected_cents <> co.amount_cents then
    raise exception 'change order: the client saw another amount' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  -- 1) the job locked, 2) the change order re-read under it: a replay (two phones, the queue twice) answers the same
  select * into j from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  -- the link checked again under the same lock as the action (security-check п.3): revoked meanwhile — not signed
  if p_portal and not exists (select 1 from app.change_order_tokens k where k.token = p_token and k.change_order_id = co.id and k.revoked_at is null) then
    raise exception 'change order: the link is not valid' using errcode = '22023', hint = 'change_order_link';
  end if;
  -- the version the client saw (review of #3711 п.1): the amount always; the row_version when the phone knows it, else
  -- only the last one who saved it approves (his own queued save before his approve)
  if p_expected_cents is null or p_expected_cents <> co.amount_cents then
    raise exception 'change order: the client saw another amount' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  if co.status = 'approved' then
    -- the client signs after the office's «Клиент согласился» (review of #3711, second pass п.2): the signature is never lost —
    -- a second approval row (on_site, the signature, the consent) is written; the change order and the money stay as they are
    if p_method in ('on_site', 'portal')
       and not exists (select 1 from public.change_order_approvals a
                        where a.company_id = co.company_id and a.change_order_id = co.id and a.channel in ('on_site', 'portal')) then
      if j.deleted_at is not null or j.status = 'cancelled' then
        raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
      end if;
      if nullif(btrim(p_signature_svg), '') is null or p_consent is not true or octet_length(p_signature_svg) > 65536 then
        raise exception 'change order: a signature and the consent are needed' using errcode = '22023', hint = 'change_order_signature_required';
      end if;
      begin
        v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
        v_ua := left(v_headers ->> 'user-agent', 500);
        v_ip := host(btrim(v_headers ->> 'cf-connecting-ip')::inet)::inet;
      exception when others then
        v_ip := null;
      end;
      v_signer := left((select c.display_name from public.customers c where c.id = j.customer_id), 120);
      insert into public.change_order_approvals (company_id, change_order_id, decision, channel, signer_name, signature_svg,
                                                 esign_consent, document_hash, amount_cents, ip, user_agent, created_by)
      values (co.company_id, co.id, 'approved', p_method, v_signer, p_signature_svg, true,
              encode(sha256(convert_to(co.doc::text || '|' || co.amount_cents::text, 'UTF8')), 'hex'), co.amount_cents, v_ip, v_ua, v_uid);
      insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
      values (co.company_id, 'job', j.id, 'edited', 'change_order_signed',
              jsonb_build_object('change_order_id', co.id, 'number', co.number, 'amount_cents', co.amount_cents));
      return jsonb_build_object('status', 'replay', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                                'invoice_id', co.billed_invoice_id, 'signature_added', true);
    end if;
    return jsonb_build_object('status', 'replay', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                              'invoice_id', co.billed_invoice_id,
                              'already_signed', p_method in ('on_site', 'portal'));
  end if;
  if co.deleted_at is not null then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  if co.status not in ('draft', 'sent') then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  -- the client approves only what was sent to him (a draft is never on /p/); an employee — the version the client saw
  if p_portal and co.status <> 'sent' then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  if not p_portal and ((p_row_version is not null and p_row_version <> co.row_version)
     or (p_row_version is null and co.updated_by is distinct from v_uid)) then
    raise exception 'change order: changed after the client saw it' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  if j.deleted_at is not null or j.status in ('closed', 'cancelled') then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  -- how the client agreed: a signature here takes the ESIGN consent; «only with a signature» refuses the verbal one
  if p_method in ('on_site', 'portal') and (nullif(btrim(p_signature_svg), '') is null or p_consent is not true) then
    raise exception 'change order: a signature and the consent are needed' using errcode = '22023', hint = 'change_order_signature_required';
  end if;
  if p_method = 'manual' and coalesce((select c.co_consent from public.companies c where c.id = co.company_id), 'verbal') = 'signature' then
    raise exception 'change order: the company takes a signature only' using errcode = '22023', hint = 'change_order_signature_required';
  end if;
  if octet_length(p_signature_svg) > 65536 then
    raise exception 'change order: the signature is too large' using errcode = '22023', hint = 'change_order_signature_required';
  end if;

  -- 3) the job's invoices locked after the job (the order of record_visit_payment); 4) the floor
  perform 1 from public.invoices i where i.company_id = j.company_id and i.job_id = j.id order by i.id for update;
  v_contract := coalesce(j.contract_total_cents, 0);
  v_next := v_contract + co.amount_cents;
  select coalesce(sum(case when i.kind = 'final' then least(i.paid_cents, i.total_cents) else i.total_cents end), 0)
    into v_floor
    from public.invoices i
   where i.company_id = j.company_id and i.job_id = j.id and i.kind in ('deposit', 'progress', 'final')
     and i.status = 'sent' and i.deleted_at is null;
  if v_next < v_floor then
    raise exception 'change order: the job''s sum would be below what is billed' using errcode = '22023', hint = 'change_order_below_billed';
  end if;

  -- 5) the final's total (spec 82 §14.3, #3865): it grows only when the client has seen it and paid nothing on it, nothing is
  --    on its way and it is not overdue (Ф3), or it is a draft (Ф6); a final paid in part, with a payment on its way,
  --    overdue (Ф4) or paid in full (Ф5) is never grown — a new invoice of the change order; a negative one takes from the
  --    final, never below what is paid on it (as before)
  select * into fin from public.invoices
   where company_id = j.company_id and job_id = j.id and kind = 'final' and status <> 'void' and deleted_at is null;
  v_today := (now() at time zone coalesce((select c.timezone from public.companies c where c.id = j.company_id), 'UTC'))::date;
  perform set_config('app.invoice_recalc', 'on', true);
  if fin.id is not null and co.amount_cents <> 0 then
    v_paid := least(fin.paid_cents, fin.total_cents);
    v_touched := fin.status = 'sent'
      and (v_paid > 0
           or exists (select 1 from public.payments p where p.invoice_id = fin.id and p.status = 'pending')
           or (fin.due_date is not null and fin.due_date < v_today));
    if fin.status = 'sent' and v_paid >= fin.total_cents then
      if co.amount_cents > 0 then v_kind := 'new'; end if;
    elsif co.amount_cents > 0 and v_touched then
      v_kind := 'new';
    else
      v_fin_total := case when co.amount_cents > 0 then fin.total_cents + co.amount_cents
                          else greatest(v_paid, fin.total_cents + co.amount_cents) end;
      v_kind := 'final';
      v_invoice := fin.id;
      update public.invoices
         set total_cents = v_fin_total,
             tax_cents = least(tax_cents, v_fin_total),
             subtotal_cents = greatest(0, v_fin_total - least(tax_cents, v_fin_total) + discount_cents),
             revision = revision + case when status = 'sent' then 1 else 0 end
       where id = fin.id returning * into fin;
    end if;
  end if;

  -- 6) the job: the change orders' sums and the contract (t18 counts a job of lines as lines + co_total_cents — the same)
  update public.jobs
     set co_total_cents = co_total_cents + co.amount_cents,
         co_tax_cents = co_tax_cents + co.tax_cents,
         contract_total_cents = v_next
   where id = j.id returning * into j;

  -- 7) the final's tax again, from the contract's new tax (a sent final of its own amounts only, as t41)
  if v_kind = 'final' and fin.status = 'sent' and fin.discount_cents = 0 then
    v_share := case when fin.total_cents > 0 then app.invoice_tax_split(fin.company_id, j.id, fin.id, fin.total_cents) else 0 end;
    if v_share is not null then
      update public.invoices set tax_cents = v_share, subtotal_cents = total_cents - v_share, tax_enabled = v_share > 0
       where id = fin.id returning * into fin;
    end if;
  end if;
  perform set_config('app.invoice_recalc', '', true);

  -- Ф4, Ф5 (#3866): a new invoice of the change order's amount — due the day of approval + the company's «Срок оплаты
  -- счетов» (payment_settings.invoice_due_days: 0 «при получении», 15, 30; junk — 0), titled in the client's language
  -- «Доп. работы №N к смете EST-…», sent at once (rule 5: no countdown; the sheet says so before the tap); the client's
  -- letter waits in email_outbox (П1b sends it); t41 splits its tax as it is sent
  if v_kind = 'new' then
    v_due_days := coalesce((select case when (c.payment_settings ->> 'invoice_due_days') ~ '^[0-9]{1,2}$'
                                        then least((c.payment_settings ->> 'invoice_due_days')::int, 90) end
                              from public.companies c where c.id = j.company_id), 0);
    v_lang := coalesce((select p.preferred_language from public.customers cu join public.contacts p on p.id = cu.primary_contact_id
                         where cu.id = j.customer_id and cu.deleted_at is null and p.deleted_at is null),
                       (select c.doc_language from public.companies c where c.id = j.company_id), 'en');
    if v_lang not in ('en', 'es', 'ru') then v_lang := 'en'; end if;
    v_est := (select e.number from public.estimates e where e.id = j.estimate_id);
    v_title := case v_lang
      when 'ru' then 'Доп. работы №' || co.seq || coalesce(' к смете ' || nullif(v_est, ''), '')
      when 'es' then 'Trabajo adicional n.º ' || co.seq || coalesce(' del presupuesto ' || nullif(v_est, ''), '')
      else 'Extra work #' || co.seq || coalesce(' to estimate ' || nullif(v_est, ''), '') end;
    insert into public.invoices (company_id, customer_id, job_id, kind, status, title, subtotal_cents, total_cents, due_date, sent_at)
    values (j.company_id, j.customer_id, j.id, 'progress', 'sent', left(v_title, 200), co.amount_cents, co.amount_cents,
            v_today + v_due_days, now())
    returning * into inv;
    v_invoice := inv.id;
    -- the client's letter (never rolls the approval back: any error of the queue is caught, as the signed copy, §9.3)
    begin
      v_email := app.clean_email((select coalesce(ce.address, p.email)
                                    from public.customers cu
                                    join public.contacts p on p.id = cu.primary_contact_id and p.deleted_at is null
                                    left join lateral (select x.address from public.contact_emails x
                                                        where x.contact_id = p.id and x.deleted_at is null and app.clean_email(x.address) is not null
                                                        order by x.is_primary desc, x.position, x.created_at limit 1) ce on true
                                   where cu.id = j.customer_id and cu.deleted_at is null));
      perform pg_advisory_xact_lock(hashtext('email_outbox_limit'));
      v_mail := case when v_email is null then 'skipped_no_email'
                     when app.email_over_limit(j.company_id) then 'rate_limited'
                     else 'queued' end;
      insert into public.email_outbox (company_id, estimate_id, invoice_id, change_order_id, kind, lang, status, requested_by)
      values (j.company_id, null, inv.id, co.id, 'change_order_invoice', v_lang, v_mail, null);
    exception when others then
      v_mail := 'failed_to_queue';
      raise warning 'email_outbox: the change order''s invoice not queued for % (%)', co.id, sqlstate;
    end;
  end if;

  -- 8) the change order, its approval, the job's journal
  -- who agreed: the client of the job, from the card — never a name sent by the phone (spec 82 §4.1, #3353: filled in,
  -- not editable; security-check of PR-2a: a free name would forge the record of who agreed)
  v_signer := left((select c.display_name from public.customers c where c.id = j.customer_id), 120);
  update public.change_orders
     set status = 'approved', approval_method = p_method, approved_at = now(), approved_by = v_uid, signer_name = v_signer,
         billed_invoice_id = v_invoice
   where id = co.id returning * into co;
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    v_ua := left(v_headers ->> 'user-agent', 500);
    v_ip := host(btrim(v_headers ->> 'cf-connecting-ip')::inet)::inet;
  exception when others then
    v_ip := null;
  end;
  insert into public.change_order_approvals (company_id, change_order_id, decision, channel, signer_name, signature_svg,
                                             esign_consent, document_hash, amount_cents, ip, user_agent, created_by)
  values (co.company_id, co.id, 'approved', p_method, v_signer, case when p_method in ('on_site', 'portal') then p_signature_svg end,
          p_method in ('on_site', 'portal') and p_consent is true,
          encode(sha256(convert_to(co.doc::text || '|' || co.amount_cents::text, 'UTF8')), 'hex'), co.amount_cents, v_ip, v_ua, v_uid);
  insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
  values (co.company_id, 'job', j.id, 'edited', 'change_order_approved',
          jsonb_build_object('change_order_id', co.id, 'number', co.number, 'amount_cents', co.amount_cents, 'method', p_method,
                             'invoice_id', v_invoice, 'invoice', v_kind, 'mail', v_mail,
                             'invoice_revision', case when v_kind = 'final' then fin.revision end));

  -- 9) the final's payment status last (it sets and resets the recalc flag itself)
  if v_kind = 'final' then perform app.recalc_invoice_payment(fin.id); end if;

  return jsonb_build_object('status', 'approved', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                            'invoice', v_kind, 'invoice_id', v_invoice);
end;
$$;
revoke all on function app.change_order_approve_as(uuid, text, text, boolean, bigint, bigint, text) from public, anon, authenticated;

-- ---- 3. The client's page shows the new invoice (#3866, spec 82 §14.3: «одобрение по ссылке — одним письмом») -------
create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text; inv public.invoices; v_inv jsonb;
begin
  if p_token is null or char_length(p_token) not between 20 and 128 then return null; end if;
  select * into t from app.change_order_of_token(p_token);
  if t.co_id is null then return null; end if;
  select * into co from public.change_orders where id = t.co_id;
  select * into c from public.companies where id = co.company_id;
  select * into j from public.jobs where id = co.job_id;
  -- the client's language (rule 7): the job's client's primary person → the company's → en
  v_lang := coalesce((select p.preferred_language from public.customers cu join public.contacts p on p.id = cu.primary_contact_id
                       where cu.id = j.customer_id and cu.deleted_at is null and p.deleted_at is null), c.doc_language, 'en');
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
  return jsonb_build_object(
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
    'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;
