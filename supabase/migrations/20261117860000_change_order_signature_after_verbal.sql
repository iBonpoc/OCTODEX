-- #3131 (review of #3711, second pass п.2): the client signs a change order the office has already approved by word
-- («Клиент согласился»): before, change_order_approve answered «replay» and the signature was lost. Now the same call
-- with on_site writes a second row of change_order_approvals (the signature, the ESIGN consent, the document's hash) and
-- the job's journal notes it; the change order, the job's sum and the invoices do not change (the money was approved
-- once). The answer stays «replay» with signature_added: true. A manual call on an approved change order — «replay», as
-- before; an on_site one when a signature is already there — «replay», nothing written twice.
-- A cancelled or deleted job takes no late signature (change_order_job_closed: the record would say the client confirmed
-- work that is not there); a closed one does — the money was approved, the signature is evidence (spec 82 §4.3).
-- Once only: a partial unique index on change_order_approvals (one on_site approval per change order), besides the job's
-- lock; a signature that lost the race answers replay with already_signed (the app tells the tech it was not kept).
-- The same signature (rule 16: no new arguments, the body only — the latest body of 20261117840000).
-- Words: «договор мы не меняем» (#2934) — a change order is «Доп. работы №N к смете», the signed estimate never changes.
-- Test: supabase/tests/core_rls.sql T519.

create or replace function public.change_order_approve(p_id uuid, p_method text,
                                                       p_signature_svg text default null, p_consent boolean default false,
                                                       p_expected_cents bigint default null, p_row_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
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
  v_signer text;
  v_headers jsonb;
  v_ip inet;
  v_ua text;
begin
  if v_uid is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  if p_method is null or p_method not in ('manual', 'on_site') then
    raise exception 'change order: method % is not taken here', p_method using errcode = '22023';
  end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or not app.change_order_can_write(co.company_id, co.job_id) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  -- 1) the job locked, 2) the change order re-read under it: a replay (two phones, the queue twice) answers the same
  select * into j from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  -- the version the client saw (review of #3711 п.1): the amount always; the row_version when the phone knows it, else
  -- only the last one who saved it approves (his own queued save before his approve)
  if p_expected_cents is null or p_expected_cents <> co.amount_cents then
    raise exception 'change order: the client saw another amount' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  if co.status = 'approved' then
    -- the client signs after the office's «Клиент согласился» (review of #3711, second pass п.2): the signature is never lost —
    -- a second approval row (on_site, the signature, the consent) is written; the change order and the money stay as they are
    if p_method = 'on_site'
       and not exists (select 1 from public.change_order_approvals a
                        where a.company_id = co.company_id and a.change_order_id = co.id and a.channel = 'on_site') then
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
      values (co.company_id, co.id, 'approved', 'on_site', v_signer, p_signature_svg, true,
              encode(sha256(convert_to(co.doc::text || '|' || co.amount_cents::text, 'UTF8')), 'hex'), co.amount_cents, v_ip, v_ua, v_uid);
      insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
      values (co.company_id, 'job', j.id, 'edited', 'change_order_signed',
              jsonb_build_object('change_order_id', co.id, 'number', co.number, 'amount_cents', co.amount_cents));
      return jsonb_build_object('status', 'replay', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                                'invoice_id', co.billed_invoice_id, 'signature_added', true);
    end if;
    return jsonb_build_object('status', 'replay', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                              'invoice_id', co.billed_invoice_id,
                              'already_signed', p_method = 'on_site');
  end if;
  if co.deleted_at is not null then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  if co.status not in ('draft', 'sent') then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  if (p_row_version is not null and p_row_version <> co.row_version)
     or (p_row_version is null and co.updated_by is distinct from v_uid) then
    raise exception 'change order: changed after the client saw it' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  if j.deleted_at is not null or j.status in ('closed', 'cancelled') then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  -- how the client agreed: a signature here takes the ESIGN consent; «only with a signature» refuses the verbal one
  if p_method = 'on_site' and (nullif(btrim(p_signature_svg), '') is null or p_consent is not true) then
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

  -- 5) the final's total (by the change order, never below what is paid on it), under the recalc flag
  select * into fin from public.invoices
   where company_id = j.company_id and job_id = j.id and kind = 'final' and status <> 'void' and deleted_at is null;
  perform set_config('app.invoice_recalc', 'on', true);
  if fin.id is not null and co.amount_cents <> 0 then
    v_paid := least(fin.paid_cents, fin.total_cents);
    if fin.status = 'sent' and v_paid >= fin.total_cents then
      if co.amount_cents > 0 then v_kind := 'new'; end if;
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

  -- a final paid in full: a new invoice of the change order's amount (t41 splits its tax as it is sent)
  if v_kind = 'new' then
    v_today := (now() at time zone coalesce((select c.timezone from public.companies c where c.id = j.company_id), 'UTC'))::date;
    insert into public.invoices (company_id, customer_id, job_id, kind, status, title, subtotal_cents, total_cents, due_date, sent_at)
    values (j.company_id, j.customer_id, j.id, 'progress', 'sent', co.number, co.amount_cents, co.amount_cents, v_today, now())
    returning * into inv;
    v_invoice := inv.id;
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
  values (co.company_id, co.id, 'approved', p_method, v_signer, case when p_method = 'on_site' then p_signature_svg end,
          p_method = 'on_site' and p_consent is true,
          encode(sha256(convert_to(co.doc::text || '|' || co.amount_cents::text, 'UTF8')), 'hex'), co.amount_cents, v_ip, v_ua, v_uid);
  insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
  values (co.company_id, 'job', j.id, 'edited', 'change_order_approved',
          jsonb_build_object('change_order_id', co.id, 'number', co.number, 'amount_cents', co.amount_cents, 'method', p_method,
                             'invoice_id', v_invoice, 'invoice', v_kind,
                             'invoice_revision', case when v_kind = 'final' then fin.revision end));

  -- 9) the final's payment status last (it sets and resets the recalc flag itself)
  if v_kind = 'final' then perform app.recalc_invoice_payment(fin.id); end if;

  return jsonb_build_object('status', 'approved', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                            'invoice', v_kind, 'invoice_id', v_invoice);
end;
$$;
revoke all on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint) from public, anon;
grant execute on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint) to authenticated;

-- one client signature per change order (defence in depth under the job's lock; the table is new — no concurrently)
-- rule16: small (change_order_approvals is new, empty in production)
create unique index if not exists change_order_approvals_one_signature
  on public.change_order_approvals (company_id, change_order_id) where channel = 'on_site' and decision = 'approved';
