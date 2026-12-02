-- #3131 В1 (spec 82 §4.3, §7, §8): «Доп. работы» go to the client by a link and come back signed or declined on /p/.
-- Words (#2934): the signed estimate (the contract) never changes — a change order is «Доп. работы №N к смете EST-…».
--
-- * app.change_order_tokens — the links of a change order (no grant to anyone; only the doors below read it). A revoked
--   link stays as a row with revoked_at: the page says «this link is no longer valid», never «not found».
-- * public.send_change_order(p_id) → {token, status, row_version}: draft → sent (the document is locked: change_order_save takes drafts only);
--   sent already — the same live link. Who: whoever writes the change order (app.change_order_can_write).
-- * public.revoke_change_order_link(p_id) — the office (owner, admin, office): every live link ends; a sent one goes back
--   to a draft (sent → draft), so it can be edited and sent again.
-- * public.decline_change_order(p_id, p_reason) — the client said no by phone: sent → declined (who writes the change order).
-- * public.portal_change_order(p_token) — anon: what the client sees (the lines by a list of fields — never a cost), in the
--   client's language; null for a link that never was; {status:'revoked'} for an ended one; the company's name only when it
--   is closed.
-- * public.portal_accept_change_order(p_token, p_svg, p_consent, p_expected_cents) — anon: the client signs on /p/ (ESIGN
--   consent, a signature, the amount the page showed — another amount: change_order_conflict); the same one transaction as
--   an approval in the app (app.change_order_approve_as, channel portal). A replay — «replay».
-- * public.portal_decline_change_order(p_token, p_reason) — anon: sent → declined.
-- public.change_order_approve keeps its signature (rule 16): its body moves to app.change_order_approve_as (p_token null).
-- Rule 18: every new function revoke from public, anon (authenticated too for the app.* ones); the portal ones are granted to
-- anon and authenticated (a link is the only key), the office ones to authenticated. Tests: core_rls.sql T528–T549.
-- (Spec 82 §4.3 words: a second signature that loses the race waits for the job's lock and answers «replay» +
-- already_signed; the unique index change_order_approvals_one_signature only backs it up — a writer without the lock would
-- get 23505, review of #3718.)

-- ---- 1. The links ---------------------------------------------------------------------------------------------------
create table app.change_order_tokens (
  token           text primary key check (char_length(token) between 20 and 128 and token ~ '^[A-Za-z0-9_-]+$'),
  change_order_id uuid not null,
  company_id      uuid not null,
  created_at      timestamptz not null default clock_timestamp(),
  revoked_at      timestamptz,
  foreign key (company_id, change_order_id) references public.change_orders (company_id, id)
);
create index change_order_tokens_co_idx on app.change_order_tokens (change_order_id, created_at desc);
alter table app.change_order_tokens enable row level security;
alter table app.change_order_tokens force row level security;
revoke all on app.change_order_tokens from public, anon, authenticated;
create trigger t11_company_id_immutable before update on app.change_order_tokens for each row execute function app.tg_company_id_immutable();

-- ---- 2. The approval for both the app and /p/ (the body of 20261117860000, the rights by p_token) ------------------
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
  values (co.company_id, co.id, 'approved', p_method, v_signer, case when p_method in ('on_site', 'portal') then p_signature_svg end,
          p_method in ('on_site', 'portal') and p_consent is true,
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
revoke all on function app.change_order_approve_as(uuid, text, text, boolean, bigint, bigint, text) from public, anon, authenticated;

create or replace function public.change_order_approve(p_id uuid, p_method text,
                                                       p_signature_svg text default null, p_consent boolean default false,
                                                       p_expected_cents bigint default null, p_row_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  return app.change_order_approve_as(p_id, p_method, p_signature_svg, p_consent, p_expected_cents, p_row_version, null);
end;
$$;
revoke all on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint) from public, anon;
grant execute on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint) to authenticated;

-- ---- 3. The office side -------------------------------------------------------------------------------------------
-- the live link of a change order (the newest), or null
create or replace function app.change_order_live_token(p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select k.token from app.change_order_tokens k where k.change_order_id = p_id and k.revoked_at is null
   order by k.created_at desc, k.token limit 1;
$$;
revoke all on function app.change_order_live_token(uuid) from public, anon, authenticated;

create or replace function public.send_change_order(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders; j public.jobs; v_token text;
begin
  if auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or not app.change_order_can_write(co.company_id, co.job_id) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  select * into j from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  if co.status not in ('draft', 'sent') then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  if j.deleted_at is not null or j.status in ('closed', 'cancelled') then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  if co.status = 'draft' then
    update public.change_orders set status = 'sent' where id = co.id;
  end if;
  v_token := app.change_order_live_token(co.id);
  if v_token is null then
    v_token := encode(extensions.gen_random_bytes(24), 'hex');
    insert into app.change_order_tokens (token, change_order_id, company_id) values (v_token, co.id, co.company_id);
    insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
    values (co.company_id, 'job', j.id, 'edited', 'change_order_sent', jsonb_build_object('change_order_id', co.id, 'number', co.number));
  end if;
  select * into co from public.change_orders where id = p_id;
  -- the phone keeps the version it now holds (draft → sent is a save of the row: row_version + 1)
  return jsonb_build_object('token', v_token, 'status', co.status, 'row_version', co.row_version);
end;
$$;
revoke all on function public.send_change_order(uuid) from public, anon;
grant execute on function public.send_change_order(uuid) to authenticated;

create or replace function public.revoke_change_order_link(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare co public.change_orders;
begin
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or not app.has_role(co.company_id, array['owner', 'admin', 'office']) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  perform 1 from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  update app.change_order_tokens set revoked_at = now() where change_order_id = co.id and revoked_at is null;
  -- a sent one comes back to a draft (edit and send again); an answered one keeps its status (approved / declined are final)
  if co.status = 'sent' then
    update public.change_orders set status = 'draft' where id = co.id;
  end if;
end;
$$;
revoke all on function public.revoke_change_order_link(uuid) from public, anon;
grant execute on function public.revoke_change_order_link(uuid) to authenticated;

-- the decline (the office by the client's word, or the client on /p/): sent → declined, the reason ≤ 1000 on one line; the
-- link stays — the client's page shows «declined», not «link not valid»
create or replace function app.change_order_decline_as(p_id uuid, p_reason text, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders; p_portal boolean := p_token is not null;
  -- one line: control characters (U+0085 too), line / paragraph separators (U+2028–2029), zero-width ones (U+200B–200D,
  -- U+2060, U+FEFF) and the direction marks and overrides (U+061C, U+200E–200F, U+202A–202E, U+2066–2069) out (security-check)
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''),
                     '[[:cntrl:]' || chr(133) || chr(1564) || chr(8203) || '-' || chr(8207) || chr(8288) || chr(65279) || chr(8232) || '-' || chr(8238) || chr(8294) || '-' || chr(8297) || ']+', ' ', 'g')), '');
begin
  if not p_portal and auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or (not p_portal and not app.change_order_can_write(co.company_id, co.job_id)) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  perform 1 from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  if p_portal and not exists (select 1 from app.change_order_tokens k where k.token = p_token and k.change_order_id = co.id and k.revoked_at is null) then
    raise exception 'change order: the link is not valid' using errcode = '22023', hint = 'change_order_link';
  end if;
  if co.status = 'declined' then
    return jsonb_build_object('status', 'replay', 'id', co.id);
  end if;
  -- the same as the approval (security-check re-check п.2): a deleted change order, a cancelled or deleted job — no decline
  if co.deleted_at is not null then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  if exists (select 1 from public.jobs j where j.id = co.job_id and (j.deleted_at is not null or j.status = 'cancelled')) then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  if co.status <> 'sent' then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  v_reason := left(v_reason, 1000);
  update public.change_orders set status = 'declined', declined_at = now(), declined_reason = v_reason where id = co.id;
  insert into public.change_order_approvals (company_id, change_order_id, decision, channel, signer_name, amount_cents, created_by)
  values (co.company_id, co.id, 'declined', case when p_portal then 'portal' else 'manual' end,
          left((select c.display_name from public.jobs j join public.customers c on c.id = j.customer_id where j.id = co.job_id), 120),
          co.amount_cents, case when p_token is null then auth.uid() end);
  insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
  values (co.company_id, 'job', co.job_id, 'edited', 'change_order_declined',
          jsonb_build_object('change_order_id', co.id, 'number', co.number, 'by', case when p_portal then 'client' else 'office' end));
  return jsonb_build_object('status', 'declined', 'id', co.id);
end;
$$;
revoke all on function app.change_order_decline_as(uuid, text, text) from public, anon, authenticated;

create or replace function public.decline_change_order(p_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  return app.change_order_decline_as(p_id, p_reason, null);
end;
$$;
revoke all on function public.decline_change_order(uuid, text) from public, anon;
grant execute on function public.decline_change_order(uuid, text) to authenticated;

-- ---- 4. The client's page (/p/): only by a link ------------------------------------------------------------------
-- the change order of a link: its id and whether it is revoked; a link that never was → no row (both null)
create or replace function app.change_order_of_token(p_token text, out co_id uuid, out revoked boolean)
language sql stable security definer set search_path = '' as $$
  select k.change_order_id, k.revoked_at is not null from app.change_order_tokens k where k.token = p_token;
$$;
revoke all on function app.change_order_of_token(text) from public, anon, authenticated;

create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text;
begin
  if p_token is null or char_length(p_token) not between 20 and 128 then return null; end if;
  select * into t from app.change_order_of_token(p_token);
  if t.co_id is null then return null; end if;
  select * into co from public.change_orders where id = t.co_id;
  select * into c from public.companies where id = co.company_id;
  select * into j from public.jobs where id = co.job_id;
  -- the client's language (rule 7): the job's client's primary person → the company's → en
  v_lang := coalesce((select p.preferred_language from public.customers cu join public.contacts p on p.id = cu.primary_contact_id
                       where cu.id = j.customer_id and p.deleted_at is null), c.doc_language, 'en');
  if c.closed_at is not null then
    return jsonb_build_object('status', 'closed', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name)));
  end if;
  -- an ended link, a deleted change order, a cancelled or deleted job: nothing of the document (security-check п.4)
  if t.revoked or co.deleted_at is not null or j.deleted_at is not null or j.status = 'cancelled' then
    return jsonb_build_object('status', 'revoked', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
  end if;
  select e.number into v_est from public.estimates e where e.id = j.estimate_id;
  return jsonb_build_object(
    'status', co.status, 'number', co.number, 'reason', co.reason,
    -- only what the page prints, by a list (never a cost, a markup or a note of the office, whatever the phone wrote)
    'lines', coalesce((select jsonb_agg((select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(l) e
                                          where e.key in ('id', 'name', 'description', 'quantity', 'unit', 'unitPriceCents', 'taxable'))
                                        order by n)
                         from jsonb_array_elements(case when jsonb_typeof(co.doc -> 'lines') = 'array' then co.doc -> 'lines' else '[]'::jsonb end)
                              with ordinality x(l, n)), '[]'::jsonb),
    'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents,
    'estimate_number', v_est, 'job_title', j.title, 'doc_language', v_lang,
    'approved_at', co.approved_at, 'declined_at', co.declined_at,
    'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;

create or replace function public.portal_accept_change_order(p_token text, p_svg text, p_consent boolean, p_expected_cents bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t record; r jsonb;
begin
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
revoke all on function public.portal_accept_change_order(text, text, boolean, bigint) from public, anon, authenticated;
grant execute on function public.portal_accept_change_order(text, text, boolean, bigint) to anon, authenticated;

create or replace function public.portal_decline_change_order(p_token text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t record;
begin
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
  return jsonb_build_object('status', app.change_order_decline_as(t.co_id, p_reason, p_token) ->> 'status');
end;
$$;
revoke all on function public.portal_decline_change_order(text, text) from public, anon, authenticated;
grant execute on function public.portal_decline_change_order(text, text) to anon, authenticated;
