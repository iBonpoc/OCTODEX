-- #3131 PR-2a (spec 82 §4.3, §5, S11c; the implementation plan and its review «Второй взгляд … как учтено» in #3131):
-- the functions of «Доп. работы» and the money rules that follow them. Tables — 20261117830000_change_orders.sql.
--
-- New RPCs (rule 18: revoke all from public, anon; grant execute to authenticated):
-- * public.change_order_save(p_id, p_job_id, p_doc, p_reason, p_expected_cents, p_row_version) — a draft. The server
--   counts the amount from doc.lines (the engine's changeOrderTotals: line = round(quantity × unit price), tax =
--   round(Σ taxable × ppm / 1e6), half away from zero = SQL round(); the rate — the signed version's or the job's own,
--   none for an exempt client: app.customer_tax_exempt, app.version_tax_ppm) and refuses a phone's other number
--   (22023, hint change_order_total_mismatch). doc is kept without costs: they go to change_order_line_costs, only for
--   who sees costs. The number CO-NNNN and seq are given on the first save only (a replay is an update, it burns
--   nothing); seq under the job's lock. Not a draft — change_order_locked. Rights: office; sales on his deal; a tech
--   on his visit of the job. A closed / cancelled / deleted job — change_order_job_closed.
-- * public.change_order_approve(p_id, p_method, p_signature_svg, p_consent, p_expected_cents, p_row_version) — manual
--   («Клиент согласился») or on_site. Bound to the version the client saw (review of #3711 п.1, as accept_on_site(…, bigint)):
--   the amount the phone showed is needed and must be the change order's; the row_version, when given, too; without it only
--   the person who saved the draft last approves it (his own queued save, then his approve). Otherwise 22023
--   change_order_conflict — a draft edited meanwhile is never approved with the client's signature. Then
--   on_site (signature + ESIGN consent: change_order_signature_required; the company's «only with a signature» refuses
--   manual the same). One transaction, in this order (review п.1, 4, 5): the job locked → the change order re-read for
--   update (already approved → the same answer, «replay») → the job's invoices locked (after the job, as
--   record_visit_payment) → the floor (own check, any job: the contract never below Σ of its other sent contract invoices
--   + what is paid on the final — change_order_below_billed) → the final's total under app.invoice_recalc (by the change
--   order: + a positive one; a negative one never below what is paid on it; a draft final too, review п.7) → jobs
--   (co_total_cents, co_tax_cents, the contract) → the final's tax again (app.invoice_tax_split, the contract's new
--   tax) → app.recalc_invoice_payment last (it resets the flag). A final paid in full and a positive change order —
--   a new progress invoice of its amount (the change order's billed_invoice_id). A zero change order changes no bill.
--   The approval row (change_order_approvals) and the job's journal (activities).
-- * public.change_order_delete(p_id) — a draft only (soft, deleted_at); a replay is fine.
-- New bodies, the same signatures (rule 16):
-- * app.tg_job_money, app.tg_job_line_total — a job without an estimate: the contract = its lines + co_total_cents (a
--   line saved, by any app version, never wipes an approved change order).
-- * app.job_contract_tax — the base's tax + co_tax_cents (between 0 and the contract, as before).
-- * app.tg_job_write_guard — co_total_cents / co_tax_cents are the server's: an insert with them not 0 refused, an
--   update by the app keeps them.
-- * public.record_visit_payment — the final paid in full: the payment goes into the oldest unpaid invoice of the job's
--   approved change orders (the engine's visitPayment the same, packages/estimating-engine/src/contract.ts).
-- Old app versions: they read none of the new columns; the contract they read (contract_total_cents) holds the change
-- orders; a visit payment on a paid final shows «nothing» on an old phone — the office takes it (safe).
-- Tests: supabase/tests/core_rls.sql T500–T514; engine test/contract.test.ts (visitPayment into a change order invoice).
-- Words (founder 02.12.2026, #2521 comment 7341521363; #2934: «договор мы не меняем, мы меняем только estimate invoice»): the
-- signed estimate (the contract) never changes — a change order is an «extra estimate» («Доп. работы №N к смете EST-…») and
-- changes the invoice. «The contract» in these comments is only the job's sum (jobs.contract_total_cents = the estimate or
-- the job's lines + approved change orders), shown to people as «Смета + доп. работы»; no text here says «изменение к договору».

-- ---- the amount of a change order (the engine's changeOrderTotals) ---------------------------------------------------
-- the tax a change order of the job takes: the signed version's rate (a job of an estimate) or the job's own; an exempt
-- client — none
create or replace function app.change_order_tax(p_job uuid)
returns table (enabled boolean, ppm integer) language plpgsql stable security definer set search_path = '' as $$
declare j public.jobs; v public.estimate_versions;
begin
  select * into j from public.jobs where id = p_job;
  if j.id is null then return query select false, 0; return; end if;
  if j.estimate_id is not null then
    select * into v from public.estimate_versions x
     where x.id = coalesce(j.approved_version_id, (select e.current_version_id from public.estimates e where e.id = j.estimate_id));
    enabled := coalesce(v.tax_enabled, false);
    ppm := coalesce(app.version_tax_ppm(v.tax_rate_ppm, v.tax_rate_bps), 0);
  else
    enabled := j.tax_enabled;
    ppm := coalesce(app.version_tax_ppm(j.tax_rate_ppm, j.tax_rate_bps), 0);
  end if;
  if app.customer_tax_exempt(j.company_id, j.customer_id) then enabled := false; end if;
  if not enabled then ppm := 0; end if;
  return query select enabled, ppm;
end;
$$;
revoke all on function app.change_order_tax(uuid) from public, anon, authenticated;

-- a change order's document counted: the lines kept without costs, the tax snapshot, the costs aside, the amount and tax.
-- A bad document — 22023 (hint change_order_bad_doc).
create or replace function app.change_order_count(p_doc jsonb, p_tax_enabled boolean, p_ppm integer,
                                                  out doc jsonb, out costs jsonb, out amount bigint, out tax bigint)
language plpgsql immutable set search_path = '' as $$
declare
  l jsonb; q numeric; p numeric; amt bigint; sub bigint := 0; taxable bigint := 0; ids text[] := '{}'; id text;
  lines jsonb := '[]'::jsonb; c jsonb := '[]'::jsonb; inc boolean;
  cost_keys text[] := array['unitCostCents', 'unitCostMillicents', 'unitMaterialCostCents', 'purchaseTaxBps', 'markupBps', 'lineCostCents', 'costCents'];
begin
  if jsonb_typeof(p_doc) is distinct from 'object' or jsonb_typeof(p_doc -> 'lines') is distinct from 'array'
     or jsonb_array_length(p_doc -> 'lines') not between 1 and 200 or octet_length(p_doc::text) > 262144 then
    raise exception 'change order: a document with 1–200 lines is needed' using errcode = '22023', hint = 'change_order_bad_doc';
  end if;
  for l in select x.value from jsonb_array_elements(p_doc -> 'lines') x loop
    id := l ->> 'id';
    if jsonb_typeof(l) is distinct from 'object' or id is null or char_length(id) not between 1 and 64 or id = any (ids)
       or jsonb_typeof(l -> 'name') is distinct from 'string' or char_length(l ->> 'name') > 500
       or jsonb_typeof(l -> 'unitPriceCents') is distinct from 'number'
       or coalesce(jsonb_typeof(l -> 'quantity'), '') not in ('number', 'string')
       or (l ? 'taxable' and jsonb_typeof(l -> 'taxable') not in ('boolean', 'null')) then
      raise exception 'change order: a bad line' using errcode = '22023', hint = 'change_order_bad_doc';
    end if;
    ids := ids || id;
    begin
      q := trim(l ->> 'quantity')::numeric;
      p := (l ->> 'unitPriceCents')::numeric;
    exception when others then
      raise exception 'change order: a bad quantity or price' using errcode = '22023', hint = 'change_order_bad_doc';
    end;
    -- the quantity: no more than 4 decimals; whole cents; numeric(14,4) / 1e15 cents at most (as app.doc_line_amount)
    if q is null or p is null or q <> round(q, 4) or abs(q) >= 1e10 or p <> trunc(p) or abs(p) >= 1e15 or abs(q * p) >= 1e15 then
      raise exception 'change order: a bad quantity or price' using errcode = '22023', hint = 'change_order_bad_doc';
    end if;
    amt := round(q * p)::bigint;                           -- half away from zero (the engine's lineTotal)
    if coalesce(l -> 'clientVisible' = 'false'::jsonb, false) and p <> 0 then
      raise exception 'change order: a hidden line has no price' using errcode = '22023', hint = 'change_order_bad_doc';
    end if;
    inc := not coalesce(l -> 'isOptional' = 'true'::jsonb, false) or coalesce(l -> 'selected' = 'true'::jsonb, false);
    if inc then
      sub := sub + amt;
      if coalesce(l -> 'taxable' = 'true'::jsonb, false) then taxable := taxable + amt; end if;
    end if;
    if exists (select 1 from jsonb_object_keys(l) k where k = any (cost_keys)) then
      c := c || jsonb_build_object('line_id', id,
                                   'unit_cost_cents', case when jsonb_typeof(l -> 'unitCostCents') = 'number' then round((l ->> 'unitCostCents')::numeric) end,
                                   'unit_material_cost_cents', case when jsonb_typeof(l -> 'unitMaterialCostCents') = 'number' then round((l ->> 'unitMaterialCostCents')::numeric) end,
                                   'purchase_tax_bps', case when jsonb_typeof(l -> 'purchaseTaxBps') = 'number' then round((l ->> 'purchaseTaxBps')::numeric) end);
    end if;
    -- no cost in the document the tech and sales read — any key shaped as a cost (…CostCents, …CostMillicents, cost…, markup…,
    -- purchaseTax…, lineCost…), not only the known ones (security-check п.3); purchaseUnit / priceFromCost stay (re-check)
    lines := lines || jsonb_build_array((select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                                           from jsonb_each(l) e where e.key !~ '(^cost|Cost(Cents|Millicents)$|^markup|^purchaseTax|^lineCost)'));
  end loop;
  tax := case when p_tax_enabled then round(taxable::numeric * coalesce(p_ppm, 0) / 1000000)::bigint else 0 end;
  amount := sub + tax;
  doc := jsonb_build_object('lines', lines,
                            'tax', jsonb_build_object('enabled', p_tax_enabled, 'ratePpm', coalesce(p_ppm, 0),
                                                      'rateBps', round(coalesce(p_ppm, 0) / 100.0)::int, 'mode', 'added_on_top'));
  costs := c;
end;
$$;
revoke all on function app.change_order_count(jsonb, boolean, integer) from public, anon, authenticated;

-- who may write a change order of this job (spec 82 §7): the office; sales on his deal; a tech on his visit of the job
create or replace function app.change_order_can_write(p_company uuid, p_job uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.has_role(p_company, array['owner', 'admin', 'office'])
      or (app.has_role(p_company, array['sales']) and app.change_order_sales_job(p_job))
      or (app.has_role(p_company, array['tech']) and app.change_order_tech_job(p_job));
$$;
revoke all on function app.change_order_can_write(uuid, uuid) from public, anon, authenticated;

-- ---- save -----------------------------------------------------------------------------------------------------------
create or replace function public.change_order_save(p_id uuid, p_job_id uuid, p_doc jsonb, p_reason text,
                                                    p_expected_cents bigint, p_row_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  j public.jobs;
  co public.change_orders;
  t record;
  r record;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_uid is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  if p_id is null or p_job_id is null then raise exception 'change order: ids are needed' using errcode = '22023'; end if;
  if p_expected_cents is null then
    raise exception 'change order: the amount the phone counted is needed' using errcode = '22023', hint = 'change_order_total_mismatch';
  end if;
  if v_reason is not null and char_length(v_reason) > 1000 then
    raise exception 'change order: the reason is too long' using errcode = '22023', hint = 'change_order_bad_doc';
  end if;
  select * into j from public.jobs where id = p_job_id;
  if j.id is null or not app.change_order_can_write(j.company_id, j.id) then
    raise exception 'change order: no such job' using errcode = '42501';
  end if;
  -- the job locked: the seq of two phones is given one after the other; a status change waits
  select * into j from public.jobs where id = p_job_id for update;
  if j.deleted_at is not null or j.status in ('closed', 'cancelled') then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  -- another company's row is never locked (security-check п.4): looked for in this company only; an id taken elsewhere —
  -- the same «no such change order», no lock held on it
  select * into co from public.change_orders where id = p_id and company_id = j.company_id for update;
  if (co.id is not null and (co.job_id <> j.id or co.deleted_at is not null))
     or (co.id is null and exists (select 1 from public.change_orders x where x.id = p_id)) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  select * into t from app.change_order_tax(j.id);
  select * into r from app.change_order_count(p_doc, t.enabled, t.ppm);
  if r.amount <> p_expected_cents then
    raise exception 'change order: the amount differs from the server''s count' using errcode = '22023', hint = 'change_order_total_mismatch';
  end if;
  -- not a draft any more: the same save again (the queue resent it — its answer was lost) answers as it is, never a false
  -- «Не отправлено» (security-check п.1, rule 6); a different one — locked
  if co.id is not null and co.status <> 'draft' then
    if (co.doc, co.reason, co.amount_cents) is not distinct from (r.doc, v_reason, r.amount) then
      return jsonb_build_object('id', co.id, 'number', co.number, 'seq', co.seq, 'status', co.status, 'replay', true,
                                'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents, 'row_version', co.row_version);
    end if;
    raise exception 'change order: only a draft changes' using errcode = '22023', hint = 'change_order_locked';
  end if;
  if co.id is null then
    insert into public.change_orders (id, company_id, job_id, number, seq, reason, doc, amount_cents, tax_cents, status)
    values (p_id, j.company_id, j.id, app.next_document_number(j.company_id, 'change_order', 'CO'),
            coalesce((select max(x.seq) from public.change_orders x where x.job_id = j.id), 0) + 1,
            v_reason, r.doc, r.amount, r.tax, 'draft')
    returning * into co;
    -- (a race with another company's insert of the same id ends as unique_violation: caught below as «no such change order»)
  elsif (co.doc, co.reason, co.amount_cents) is distinct from (r.doc, v_reason, r.amount) then
    -- another phone saved it after the version this phone edited: never overwritten silently. Without a row_version
    -- (a save queued offline right after this phone's own first save: it could not know the number) only the person who
    -- saved it last goes on — someone else's version in between is a conflict (review of #3711 п.3)
    if (p_row_version is not null and p_row_version <> co.row_version)
       or (p_row_version is null and co.updated_by is distinct from v_uid) then
      raise exception 'change order: changed meanwhile' using errcode = '22023', hint = 'change_order_conflict';
    end if;
    update public.change_orders set doc = r.doc, reason = v_reason, amount_cents = r.amount, tax_cents = r.tax
     where id = co.id returning * into co;
  end if;
  -- the costs: only who sees costs writes them (anyone else's are dropped; the document itself is saved). A line sent
  -- without cost keys keeps its cost (as estimate_line_costs_kept): a save that carries no costs never wipes them; a
  -- line gone from the document takes its cost with it (review of #3711 п.4)
  -- (a line gone is dropped by anyone's save — a tech removing a line never leaves its cost to stick to a new line of the
  -- same id; nothing is shown back, security-check of the review fixes п.1)
  delete from public.change_order_line_costs lc
   where lc.change_order_id = co.id
     and lc.line_id not in (select x.value ->> 'id' from jsonb_array_elements(r.doc -> 'lines') x);
  if app.can_view_costs(j.company_id) then
    delete from public.change_order_line_costs lc
     where lc.change_order_id = co.id
       and lc.line_id in (select y.line_id from jsonb_to_recordset(r.costs) as y(line_id text));
    insert into public.change_order_line_costs (change_order_id, company_id, line_id, unit_cost_cents, unit_material_cost_cents, purchase_tax_bps)
    select co.id, co.company_id, x.line_id, coalesce(x.unit_cost_cents, 0), x.unit_material_cost_cents, x.purchase_tax_bps
      from jsonb_to_recordset(r.costs) as x(line_id text, unit_cost_cents bigint, unit_material_cost_cents bigint, purchase_tax_bps int);
  end if;
  return jsonb_build_object('id', co.id, 'number', co.number, 'seq', co.seq, 'status', co.status,
                            'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents, 'row_version', co.row_version);
exception when unique_violation then
  raise exception 'change order: no such change order' using errcode = '42501';
end;
$$;
revoke all on function public.change_order_save(uuid, uuid, jsonb, text, bigint, bigint) from public, anon;
grant execute on function public.change_order_save(uuid, uuid, jsonb, text, bigint, bigint) to authenticated;

-- ---- delete (a draft) -----------------------------------------------------------------------------------------------
create or replace function public.change_order_delete(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders;
begin
  if auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or not app.change_order_can_write(co.company_id, co.job_id) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  perform 1 from public.jobs where id = co.job_id for update;
  select * into co from public.change_orders where id = p_id for update;
  if co.deleted_at is not null then
    return jsonb_build_object('id', co.id, 'status', 'replay');
  end if;
  if co.status <> 'draft' then
    raise exception 'change order: only a draft is deleted' using errcode = '22023', hint = 'change_order_locked';
  end if;
  update public.change_orders set deleted_at = now() where id = co.id;
  return jsonb_build_object('id', co.id, 'status', 'deleted');
end;
$$;
revoke all on function public.change_order_delete(uuid) from public, anon;
grant execute on function public.change_order_delete(uuid) to authenticated;

-- ---- approve (manual / on site) -------------------------------------------------------------------------------------
-- an earlier draft of this file (never in main) had a 4-argument approve without the version check: never left callable
drop function if exists public.change_order_approve(uuid, text, text, boolean);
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
    return jsonb_build_object('status', 'replay', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                              'invoice_id', co.billed_invoice_id);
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

-- ---- the job's money keeps the change orders (bodies of 20261112210000 / 20261106020000) ------------------------------
create or replace function app.tg_job_money()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if tg_op = 'UPDATE' and new.estimate_id is distinct from old.estimate_id then
    raise exception 'the estimate of a job does not change' using errcode = '42501';
  end if;
  if new.estimate_id is not null then return new; end if;
  -- the exemption is a snapshot: applied when the job is made or its tax is set, never by an unrelated change
  -- (status, description, a line) — an invoice already issued with tax must keep matching the contract
  if new.tax_enabled and (tg_op = 'INSERT' or new.tax_enabled is distinct from old.tax_enabled or new.tax_rate_bps is distinct from old.tax_rate_bps
                             or new.tax_rate_ppm is distinct from old.tax_rate_ppm)
     and app.customer_tax_exempt(new.company_id, new.customer_id) then
    new.tax_enabled := false;
  end if;
  if tg_op = 'UPDATE' then
    select * into t from app.job_lines_totals_ppm(new.id, new.tax_enabled, app.version_tax_ppm(new.tax_rate_ppm, new.tax_rate_bps));
    -- #3131: the approved change orders stay in the contract whatever the lines do
    if t.lines > 0 then new.contract_total_cents := t.total + coalesce(new.co_total_cents, 0); end if;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_job_money() from public, anon, authenticated;

create or replace function app.tg_job_line_total()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_job uuid := coalesce(new.job_id, old.job_id);
begin
  -- always touch the job (no «is distinct» check): two lines saved at once must both reach the total, t18 recounts it;
  -- #3131: + the approved change orders (the last line deleted leaves them)
  update public.jobs j set contract_total_cents = t.total + j.co_total_cents from app.job_lines_totals(v_job) t
   where j.id = v_job and j.estimate_id is null;
  return null;
end;
$$;
revoke all on function app.tg_job_line_total() from public, anon, authenticated;

create or replace function app.job_contract_tax(p_job uuid)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare j public.jobs; v_sel jsonb; v_addons uuid[]; v_tax bigint; t record;
begin
  select * into j from public.jobs where id = p_job;
  if j.id is null then return 0; end if;
  if j.estimate_id is not null then
    select a.selection into v_sel from public.estimate_approvals a
     where a.company_id = j.company_id and a.estimate_id = j.estimate_id and a.decision = 'approved' and a.deleted_at is null
       and a.party = 'customer' and (j.approved_version_id is null or a.version_id = j.approved_version_id)
       and jsonb_typeof(a.selection -> 'tax') = 'number'
     order by a.signed_at desc limit 1;
    if v_sel is not null then
      v_tax := (v_sel ->> 'tax')::numeric::bigint;
    elsif j.approved_version_id is not null and j.option_id is not null then
      -- an older approval without the tax: the version's own count with the add-ons the client chose (as the phone)
      select coalesce(array_agg(x::uuid), '{}') into v_addons
        from public.estimate_approvals a, jsonb_array_elements_text(case when jsonb_typeof(a.selection -> 'addon_ids') = 'array' then a.selection -> 'addon_ids' else '[]'::jsonb end) x
       where a.id = (select a2.id from public.estimate_approvals a2
                      where a2.company_id = j.company_id and a2.estimate_id = j.estimate_id and a2.decision = 'approved'
                        and a2.deleted_at is null and a2.party = 'customer' and a2.version_id = j.approved_version_id
                      order by a2.signed_at desc limit 1);
      select * into t from app.estimate_option_totals(j.approved_version_id, j.option_id, v_addons);
      v_tax := t.tax;
    end if;
  else
    select x.tax into v_tax from app.job_lines_totals(j.id) x where x.lines > 0;
  end if;
  -- #3131: + the tax of the approved change orders
  return greatest(0, least(coalesce(v_tax, 0) + coalesce(j.co_tax_cents, 0), coalesce(j.contract_total_cents, 0)));
end;
$$;
revoke all on function app.job_contract_tax(uuid) from public, anon, authenticated;

-- ---- the job write guard: co_* are the server's (body of 20261106046000 + the two columns) ----------------------------
create or replace function app.tg_job_write_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- #3131: a job is born without change orders, whoever writes it
  if tg_op = 'INSERT' and (coalesce(new.co_total_cents, 0) <> 0 or coalesce(new.co_tax_cents, 0) <> 0) then
    raise exception 'a new job has no change orders' using errcode = '42501';
  end if;
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if exists (select 1 from public.jobs j where j.id = new.id) then
      return new;   -- a replay: the primary key decides (do nothing / duplicate), no change goes through
    end if;
    if not exists (select 1 from public.customers c where c.id = new.customer_id and c.company_id = new.company_id and c.deleted_at is null) then
      raise exception 'the client is not found' using errcode = '42501';
    end if;
    if new.estimate_id is not null or new.approved_version_id is not null or new.option_id is not null or new.contract_total_cents is not null then
      raise exception 'a job of an estimate is made by its signature' using errcode = '42501';
    end if;
    if new.recurring_plan_id is not null or new.occurrence_date is not null or new.deleted_at is not null then
      raise exception 'a new job is a plain job' using errcode = '42501';
    end if;
    if new.status <> 'draft' or new.completed_at is not null or new.closed_at is not null or new.cancelled_at is not null then
      raise exception 'a new job starts waiting for a date' using errcode = 'check_violation';
    end if;
  else
    -- the total is the server's: kept as it was, t18 then recounts it from the lines (the phone's number is dropped, T41);
    -- the change orders' sums too (#3131: only change_order_approve writes them)
    new.contract_total_cents := old.contract_total_cents;
    new.co_total_cents := old.co_total_cents;
    new.co_tax_cents := old.co_tax_cents;
    if new.customer_id is distinct from old.customer_id or new.estimate_id is distinct from old.estimate_id
       or new.approved_version_id is distinct from old.approved_version_id or new.option_id is distinct from old.option_id
       or new.recurring_plan_id is distinct from old.recurring_plan_id or new.occurrence_date is distinct from old.occurrence_date
       or new.created_by is distinct from old.created_by or new.company_id is distinct from old.company_id then
      raise exception 'the client, the estimate and the total of a job do not change here' using errcode = '42501';
    end if;
    -- the times of «completed» / «closed» / «cancelled» move only with the status (t31 guards the status itself)
    if new.status is not distinct from old.status and (new.completed_at is distinct from old.completed_at
       or new.closed_at is distinct from old.closed_at or new.cancelled_at is distinct from old.cancelled_at) then
      raise exception 'the time of a status moves with the status' using errcode = '42501';
    end if;
  end if;

  if (tg_op = 'INSERT' or new.property_id is distinct from old.property_id)
     and not exists (select 1 from public.properties p where p.id = new.property_id and p.company_id = new.company_id
                      and p.customer_id = new.customer_id and p.deleted_at is null) then
    raise exception 'the address is not a property of this client' using errcode = '22023';
  end if;
  if new.job_type_id is not null and (tg_op = 'INSERT' or new.job_type_id is distinct from old.job_type_id)
     and not exists (select 1 from public.job_types t where t.id = new.job_type_id and t.company_id = new.company_id and t.archived_at is null) then
    raise exception 'unknown job type' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_job_write_guard() from public, anon, authenticated;

-- ---- the visit's payment: into a change order's invoice when the final is paid in full (body of 20261112235500 + #3131) --
create or replace function public.record_visit_payment(p_visit_id uuid, p_invoice_id uuid, p_payment_id uuid, p_method text,
                                                       p_due_date date default null, p_expected_cents bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v          public.visits;
  j          public.jobs;
  inv        public.invoices;
  p          public.payments;
  v_amount   bigint;
  v_invoiced bigint;
  v_today    date;
  v_hint     text;
  v_co_inv   public.invoices;
begin
  if v_uid is null then raise exception 'visit payment: sign in' using errcode = '42501'; end if;
  if p_visit_id is null or p_invoice_id is null or p_payment_id is null then
    raise exception 'visit payment: visit, invoice and payment ids are needed' using errcode = '22023';
  end if;
  -- деньги в руке — обязательны: без суммы сервер не решает за мастера (проверка #857 С2)
  if p_expected_cents is null or p_expected_cents <= 0 then
    raise exception 'visit payment: the amount in hand is needed' using errcode = '22023';
  end if;
  if p_method is null or p_method not in ('cash', 'check', 'zelle', 'financing', 'other', 'card', 'ach') then
    raise exception 'visit payment: method % is not taken on a visit', p_method using errcode = '22023';
  end if;
  select * into v from public.visits where id = p_visit_id;
  -- не видно, чужая компания, нет права — один ответ
  -- мастер — только активный и только на своём выезде (как payments_insert_tech + tech_can_record_payment)
  if v.id is null or v.deleted_at is not null
     or not ((app.has_role(v.company_id, array['tech']) and app.is_visit_assignee(v.id))
             or app.has_role(v.company_id, array['owner', 'admin', 'office'])) then
    raise exception 'visit payment: no such visit' using errcode = '42501';
  end if;
  if v.job_id is null then
    raise exception 'visit payment: an inspection takes no payment' using errcode = '22023';
  end if;

  -- работа под блокировкой: две оплаты одного выезда (два телефона, повтор очереди) идут по очереди
  select * into j from public.jobs where id = v.job_id and company_id = v.company_id for update;
  if j.id is null or j.deleted_at is not null then
    raise exception 'visit payment: no such visit' using errcode = '42501';
  end if;
  -- выезд перечитан под блокировкой: отменённый, пока мы ждали работу, не платится (проверка #857 С3)
  select * into v from public.visits where id = p_visit_id for update;
  -- повтор: платёж с этим id уже есть (очередь отправила второй раз) — после блокировки, чтобы одновременный повтор
  -- ответил replay, а не «нечего брать»
  select * into p from public.payments where id = p_payment_id;
  if p.id is not null then
    if p.company_id <> v.company_id or p.visit_id is distinct from v.id then
      raise exception 'visit payment: no such visit' using errcode = '42501';
    end if;
    return jsonb_build_object('status', 'replay', 'invoice_id', p.invoice_id, 'payment_id', p.id, 'amount_cents', p.amount_cents);
  end if;
  -- оплата — на месте или после (мастер); отменённый или пропущенный выезд не платится никем
  if v.status in ('cancelled', 'no_show')
     or (not app.has_role(v.company_id, array['owner', 'admin', 'office']) and v.status not in ('on_site', 'completed')) then
    raise exception 'visit payment: the visit is not on site' using errcode = '22023';
  end if;
  select * into inv from public.invoices
   where company_id = j.company_id and job_id = j.id and kind = 'final' and status <> 'void'
   for update;
  if inv.id is not null and inv.status = 'draft' then
    -- a draft final the office has not sent: the visit bills it — sent now, so the app sees what was paid (#857 Ж1)
    begin
      update public.invoices set status = 'sent', sent_at = coalesce(sent_at, now()) where id = inv.id returning * into inv;
    exception when check_violation then
      -- В1-4б: the draft is above what is left of the contract (app.invoice_tax_split refuses it) — billed as that rest,
      -- never a refusal that drops the money in hand (#857 С6); nothing left — the money goes to the office (below).
      -- Only that refusal: any other check stays a refusal (security-check of #1203, finding 2б)
      get stacked diagnostics v_hint = pg_exception_hint;
      if v_hint is distinct from 'invoice_over_contract' then raise; end if;
      v_invoiced := app.job_contract_billed(j.company_id, j.id);
      v_amount := greatest(0, coalesce(j.contract_total_cents, 0) - v_invoiced);
      if v_amount <= 0 or v_amount < inv.paid_cents then
        raise exception 'visit payment: more in hand than due' using errcode = '22023';
      end if;
      -- the rest as it is: no discount of the draft's own left on it, the tax split again as it is sent (t41; finding 2а)
      update public.invoices set subtotal_cents = v_amount, discount_cents = 0, tax_cents = 0, total_cents = v_amount, status = 'sent',
                                 sent_at = coalesce(sent_at, now())
       where id = inv.id returning * into inv;
    end;
  end if;
  if inv.id is not null then
    v_amount := greatest(0, inv.total_cents - inv.paid_cents);
    -- #3131: the final paid in full — the oldest unpaid invoice of the job's approved change orders takes the payment
    -- (change_order_approve made it; the engine's visitPayment the same). Locked after the job and the final.
    if v_amount = 0 and inv.status = 'sent' then
      select * into v_co_inv from public.invoices i
       where i.company_id = j.company_id and i.job_id = j.id and i.id <> inv.id and i.status = 'sent' and i.deleted_at is null
         and i.paid_cents < i.total_cents
         and exists (select 1 from public.change_orders c where c.company_id = j.company_id and c.job_id = j.id
                                                          and c.status = 'approved' and c.billed_invoice_id = i.id)
       order by i.created_at, i.id limit 1
       for update;
      if v_co_inv.id is not null then
        inv := v_co_inv;
        v_amount := greatest(0, inv.total_cents - inv.paid_cents);
      end if;
    end if;
  else
    -- #1193 п.1: what the contract has billed — its deposit / progress / final invoices sent and not removed; a
    -- standalone invoice of the job (extra work outside the contract) never eats the contract's rest
    v_invoiced := app.job_contract_billed(j.company_id, j.id);
    v_amount := greatest(0, coalesce(j.contract_total_cents, 0) - v_invoiced);
    if v_amount > 0 then
      -- the due date is the company's day the phone took the payment (made offline at 11:50 PM, sent after midnight —
      -- still that day); never a future day, never older than 30 days
      v_today := (now() at time zone coalesce((select c.timezone from public.companies c where c.id = j.company_id), 'UTC'))::date;
      -- a final invoice made by the office at the same moment (invoices_one_deposit_final_idx), or the phone's id taken:
      -- never a refusal that drops the money in hand (#857 С6) — the office's final takes the payment, a taken id is
      -- replaced by a new one
      begin
        insert into public.invoices (id, company_id, customer_id, job_id, kind, status, subtotal_cents, total_cents, due_date, sent_at)
        values (case when exists (select 1 from public.invoices x where x.id = p_invoice_id) then public.uuid_generate_v7() else p_invoice_id end,
                j.company_id, j.customer_id, j.id, 'final', 'sent', v_amount, v_amount,
                case when p_due_date between v_today - 30 and v_today then p_due_date else v_today end, now())
        returning * into inv;
      exception when unique_violation then
        select * into inv from public.invoices
         where company_id = j.company_id and job_id = j.id and kind = 'final' and status <> 'void'
         for update;
        if inv.id is null then raise; end if;
        v_amount := greatest(0, inv.total_cents - inv.paid_cents);
      end;
    end if;
  end if;

  -- деньги в руке мастера — то, что показал телефон (p_expected_cents; движок visitPayment с expectedCents): меньше
  -- остатка — частичная оплата; больше (или остатка нет: офис закрыл счёт, пока мастер был без сети) — отказ: сервер не
  -- пишет другую сумму и не прячет лишнее (ревью #857 О1). Отказ — окончательный: у мастера в «Требует внимания»
  -- «Деньги в руке не записаны — передайте офису» (outboxRejected.ts), офис записывает оплату сам
  if p_expected_cents > v_amount then
    raise exception 'visit payment: more in hand than due (% > %)', p_expected_cents, v_amount using errcode = '22023';
  end if;
  v_amount := p_expected_cents;
  insert into public.payments (id, company_id, invoice_id, customer_id, visit_id, method, amount_cents, status, idempotency_key, received_by)
  values (p_payment_id, j.company_id, inv.id, inv.customer_id, v.id, p_method, v_amount, 'succeeded', p_payment_id::text, v_uid);   -- the invoice's client (#857 С4)
  if v.status = 'on_site' then
    update public.visits set status = 'completed' where id = v.id;
  end if;
  return jsonb_build_object('status', 'paid', 'invoice_id', inv.id, 'payment_id', p_payment_id, 'amount_cents', v_amount);
end;
$$;
revoke all on function public.record_visit_payment(uuid, uuid, uuid, text, date, bigint) from public, anon;
grant execute on function public.record_visit_payment(uuid, uuid, uuid, text, date, bigint) to authenticated;
