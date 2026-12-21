-- #5005 (К1, review of the director of shift 65 on #4999): a salesman's own deal is one rule everywhere. #4986 / #4999
-- (20261220180000) made a job «his» when it is of his estimate OR made by him without an estimate (app.sales_deal_job),
-- but the money of such a job still looked only at jobs WITH an estimate: he saw his job without an estimate with its sum,
-- and not its invoices, payments, credit notes or change orders (their journal sums were hidden from him as another's).
-- Now each of these asks app.sales_deal_job:
--   1. app.sales_deal_invoice — an invoice of his job (any job of his deal); the branch by the estimate version as before.
--      (invoices_select, payments_select, credit_applications_select and the write guard read it.)
--   2. app.change_order_sales_job — the change orders of his job: he reads them (change_orders_select) AND writes them
--      through the change order functions (app.change_order_can_write: save, delete, approve, send, link — and an
--      approval makes its invoice or credit note), as on a job of his estimate (spec 82 §7). Intended: the same own deal.
--   3. credit_notes_select — the credit notes of his job.
--   4. app.tg_sales_deal_guard — the same rule for what a salesman writes to an invoice or payment of a job: refused on
--      another's before any check of a sum. It is the second line: invoices insert / update and payments are the
--      office's (20261117360000, 20261111140000); its job check follows the reads so the two never disagree.
-- A job without an estimate stays its maker's (#4999): passing the client or lead to another salesman does not move it.
-- No new product: the same «own deal» as #4999 (director of shift 67). The office and the tech — unchanged.
-- Rule 16: function bodies (same signatures) and a policy body; nothing dropped or renamed. Rule 18: the rights repeated
-- as they were (revoke all from public, anon[, authenticated]; execute to authenticated; the trigger function — nobody).

-- ---- 1. an invoice of a salesman's deal ----------------------------------------------------------------------------------
create or replace function app.sales_deal_invoice(p_invoice_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.invoices i
     where i.id = p_invoice_id
       and ((i.job_id is not null
             and exists (select 1 from public.jobs j where j.id = i.job_id and j.company_id = i.company_id
                                                     and app.sales_deal_job(j.id)))
            or (i.source_estimate_version_id is not null
                and exists (select 1 from public.estimate_versions v where v.id = i.source_estimate_version_id
                                                                     and v.company_id = i.company_id
                                                                     and app.sales_deal_estimate(v.estimate_id))))
  );
$$;
revoke all on function app.sales_deal_invoice(uuid) from public, anon;
grant execute on function app.sales_deal_invoice(uuid) to authenticated;

-- ---- 2. the change orders of a salesman's job ----------------------------------------------------------------------------
create or replace function app.change_order_sales_job(p_job uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.sales_deal_job(p_job);
$$;
revoke all on function app.change_order_sales_job(uuid) from public, anon, authenticated;
grant execute on function app.change_order_sales_job(uuid) to authenticated;

-- ---- 3. the credit notes of a salesman's job -----------------------------------------------------------------------------
alter policy credit_notes_select on public.credit_notes
  using (app.has_role(company_id, array['owner', 'admin', 'office'])
         or (app.has_role(company_id, array['sales'])
             and exists (select 1 from public.jobs j where j.id = credit_notes.job_id and j.company_id = credit_notes.company_id
                                                     and app.sales_deal_job(j.id))));

-- ---- 4. what a salesman writes to the money stays inside his deals (body of 20261117560000, the job's rule) ---------------
create or replace function app.tg_sales_deal_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if not app.has_role(case when tg_op = 'UPDATE' then old.company_id else new.company_id end, array['sales']) then
    return new;
  end if;
  if tg_table_name = 'invoices' then
    if (tg_op = 'UPDATE' and not app.sales_deal_invoice(old.id))
       or new.job_id is null
       or not exists (select 1 from public.jobs j where j.id = new.job_id and j.company_id = new.company_id
                                                    and app.sales_deal_job(j.id)) then
      raise exception 'not a deal of yours' using errcode = '42501';
    end if;
  elsif new.invoice_id is not null and not app.sales_deal_invoice(new.invoice_id) then   -- payments
    raise exception 'not a deal of yours' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_sales_deal_guard() from public, anon, authenticated;
