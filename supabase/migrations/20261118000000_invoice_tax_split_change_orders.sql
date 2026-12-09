-- #3851 (К1, money; found by the review of change orders 03.12.2026, #3849): the tax of a change order's invoice was too
-- low when the estimate had none. app.invoice_tax_split told «an invoice issued before the split» (#865, З4: tax 0 though
-- its share is not 0) by the contract's tax WITH the approved change orders — so the estimate's own invoices of tax 0 (an
-- estimate without tax: rightly 0) looked like old ones, and the invoice that bills the rest took a share, not the rest:
-- estimate $1,000.00 without tax paid, change order $100.00 + $7.00 tax → its invoice $0.68 of tax instead of $7.00.
-- Now the mark is counted by the base: the contract and its tax without the approved change orders
-- (jobs.co_total_cents / co_tax_cents, written only by change_order_approve). An estimate with tax keeps the old mark as
-- before. The same signature, the same lock, the same refusals; only the body (rule 16); rule 18 — the same revoke / grant.
-- The engine counts the same (packages/estimating-engine invoiceTaxShare, its `base`; the phone: features/contractInvoice).
-- Old app versions: they read the server's tax once the invoice comes back (the server's numbers win, as before).
-- Tests: supabase/tests/core_rls.sql T589–T592; engine test/contract.test.ts «#3851»; app test/contractInvoice.test.ts.

create or replace function app.invoice_tax_split(p_company uuid, p_job uuid, p_invoice uuid, p_total bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare j public.jobs; v_inv bigint; v_tax bigint; v_ctax bigint; v_left bigint; v_share bigint; v_before boolean;
        v_bcontract bigint; v_btax bigint;
begin
  -- the office side of the company; a tech only on a job of his (a visit of his — as invoices_select lets him read it):
  -- another job's contract, tax and billed sum are not his to learn (security-check of #1197)
  if auth.uid() is not null and not (app.has_role(p_company, array['owner', 'admin', 'office', 'sales'])
                                     or (app.has_role(p_company, array['tech']) and app.is_job_assignee(p_job))) then
    return null;
  end if;
  if p_job is null or not (p_total > 0) then return null; end if;
  select * into j from public.jobs where id = p_job and company_id = p_company for no key update;
  -- a job with no contract amount: nothing to check against, nothing to split
  if j.id is null or j.contract_total_cents is null then return null; end if;
  v_ctax := case when j.contract_total_cents > 0 then app.job_contract_tax(j.id) else 0 end;
  -- #3851: «issued before the split» is told by the estimate itself — the contract and its tax without the approved change
  -- orders. An estimate without tax had invoices of tax 0 rightly; a change order's tax is never their missing share
  v_bcontract := j.contract_total_cents - coalesce(j.co_total_cents, 0);
  v_btax := greatest(0, v_ctax - coalesce(j.co_tax_cents, 0));
  select coalesce(sum(i.total_cents), 0), coalesce(sum(i.tax_cents), 0),
         coalesce(bool_or(i.tax_cents = 0 and v_btax > 0 and v_bcontract > 0
                          and floor(i.total_cents::numeric * v_btax / nullif(v_bcontract, 0) + 0.5) > 0), false)
    into v_inv, v_tax, v_before
    from public.invoices i
   where i.company_id = p_company and i.job_id = p_job and i.kind in ('deposit', 'progress', 'final')
     and i.status = 'sent' and i.deleted_at is null and i.id <> p_invoice;
  -- В1-4б: never more than the contract (X-03). No amounts in the text: whoever tried reads it
  if v_inv + p_total > j.contract_total_cents then
    raise exception 'the job''s invoices would be more than its contract' using errcode = 'check_violation', hint = 'invoice_over_contract';
  end if;
  if not (j.contract_total_cents > 0) then return 0; end if;
  v_left := greatest(0, v_ctax - v_tax);
  -- the invoice that bills the rest takes the rest of the tax — unless an invoice issued before the split (no tax although
  -- its share is not 0) is among them: then each takes its own share (director's decision 12.11, З4; engine the same)
  if v_inv + p_total >= j.contract_total_cents and not v_before then
    v_share := v_left;
  else
    v_share := floor(p_total::numeric * v_ctax / j.contract_total_cents + 0.5)::bigint;
  end if;
  return greatest(0, least(v_share, v_left, p_total));
end;
$$;
revoke all on function app.invoice_tax_split(uuid, uuid, uuid, bigint) from public, anon;
-- the trigger runs as the person who writes the invoice (security invoker): they call this one
grant execute on function app.invoice_tax_split(uuid, uuid, uuid, bigint) to authenticated;
