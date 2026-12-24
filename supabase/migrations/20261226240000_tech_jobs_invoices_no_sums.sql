-- #5146 (founder 24.12.2026: «Прятать от мастера цены — решай сам»; decided: hidden), PR 5, the last: the job's sum and the invoices. A
-- technician reads his jobs and their invoices without sums; what he takes on a visit comes ready from public.visit_dues, as before,
-- and he takes the money as before (record_visit_payment). After 20261226230000 (estimates).
--   * jobs_select, invoices_select: the office side as before; the technician's branch is gone.
--   * public.tech_jobs(company), public.tech_invoices(company): the same jobs (app.tech_job_ids — a live visit of his) and their sent
--     and void invoices, as (id, doc) by a WHITE list: no sum, no tax but the job's rate (his own change order is counted with it).
--     Of an invoice: is it paid (payment_status), is a
--     payment of it on its way (no sum — an extra signed then makes an invoice of its own), the day it is due, what it is for.
--   * job_tags_select, custom_field_values_select asked whether the reader sees the job — by the jobs table: his part is asked by the same
--     rule now, or his tags and fields would be gone.
--   * app.tg_payment_not_void looked for the void invoice with the payer's own rights: a technician does not read invoices any more,
--     so it asks app.invoice_is_void.
--   * app.tg_payment_not_above_balance, app.tech_can_record_payment: a technician pays into a sent invoice only, not a recurring one — the
--     ones visit_dues gives him; the balance is compared for such a payment only.
-- An app without the readers gets no jobs and no invoices for a technician until it is updated; his visits stay.
-- Bodies: 20261220180000 (jobs_select), the payment's three — the latest ones, only the marked lines.
-- Rule 16: policies altered in place, new functions, three with the same signature; nothing is dropped or renamed.
-- Rule 18: revoke all from public, anon; execute to authenticated.
-- Test: core_rls.sql T796.

-- the jobs a technician reads (a live visit of his), once per statement: a policy asks «is it in the set», never a function per row
create function app.tech_job_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct j.id
    from public.visit_assignees a
    join public.visits v on v.id = a.visit_id and v.deleted_at is null and v.job_id is not null
    join public.jobs j on j.id = v.job_id and j.company_id = v.company_id and j.deleted_at is null
   where a.user_id = (select auth.uid()) and a.deleted_at is null
     and j.company_id in (select m.company_id from public.memberships m
                           where m.user_id = (select auth.uid()) and m.role = 'tech' and m.status = 'active' and m.deleted_at is null);
$$;
create function app.invoice_is_void(p_company_id uuid, p_invoice_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.invoices i where i.id = p_invoice_id and i.company_id = p_company_id and i.status = 'void');
$$;
revoke all on function app.tech_job_ids(), app.invoice_is_void(uuid, uuid) from public, anon;
grant execute on function app.tech_job_ids(), app.invoice_is_void(uuid, uuid) to authenticated;
-- (the payment's trigger runs with the writer's rights: a server job too)
grant execute on function app.invoice_is_void(uuid, uuid) to service_role;

alter policy jobs_select on public.jobs using (
  app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(id)));
alter policy invoices_select on public.invoices using (
  app.has_role(company_id, array['owner', 'admin', 'office'])
  or (app.has_role(company_id, array['sales']) and app.sales_deal_invoice(id)));
alter policy job_tags_select on public.job_tags using (
  exists (select 1 from public.jobs j where j.id = job_tags.job_id and j.company_id = job_tags.company_id)
  or job_id in (select app.tech_job_ids()));
alter policy custom_field_values_select on public.custom_field_values using (
  app.is_member(company_id)
  and (exists (select 1 from public.customers c where c.id = custom_field_values.entity_id and c.company_id = custom_field_values.company_id)
       or exists (select 1 from public.jobs j where j.id = custom_field_values.entity_id and j.company_id = custom_field_values.company_id)
       or entity_id in (select app.tech_job_ids())));

create function public.tech_jobs(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  with his as materialized (
    select distinct v.job_id
      from public.visits v
      join public.visit_assignees a on a.visit_id = v.id and a.user_id = (select auth.uid()) and a.deleted_at is null
     where v.company_id = p_company_id and v.deleted_at is null and v.job_id is not null
       and app.has_role(p_company_id, array['tech'])
  )
  select j.id::text,
         jsonb_build_object('id', j.id, 'number', j.number, 'title', j.title, 'description', j.description, 'status', j.status, 'type', j.type,
           'customer_id', j.customer_id, 'property_id', j.property_id, 'estimate_id', j.estimate_id, 'approved_version_id', j.approved_version_id,
           'option_id', j.option_id, 'job_type_id', j.job_type_id, 'service_category_id', j.service_category_id,
           'estimated_duration_min', j.estimated_duration_min, 'requires_permit', j.requires_permit, 'permit_number', j.permit_number,
           'completed_at', j.completed_at, 'closed_at', j.closed_at, 'cancelled_at', j.cancelled_at, 'cancel_reason', j.cancel_reason,
           'created_at', j.created_at, 'updated_at', j.updated_at, 'row_version', j.row_version,
           'tax_enabled', j.tax_enabled, 'tax_rate_bps', j.tax_rate_bps, 'tax_rate_ppm', j.tax_rate_ppm)
    from his h join public.jobs j on j.id = h.job_id and j.company_id = p_company_id and j.deleted_at is null
   order by 1;
$$;
create function public.tech_invoices(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select i.id::text,
         jsonb_build_object('id', i.id, 'job_id', i.job_id, 'customer_id', i.customer_id, 'number', i.number, 'kind', i.kind, 'title', i.title,
           'status', i.status, 'payment_status', i.payment_status,
           'on_its_way', exists (select 1 from public.payments p where p.invoice_id = i.id and p.status = 'pending'),
           'due_date', i.due_date, 'sent_at', i.sent_at, 'voided_at', i.voided_at,
           'created_at', i.created_at, 'updated_at', i.updated_at)
    from public.tech_jobs(p_company_id) t
    join public.invoices i on i.job_id = t.id::uuid and i.company_id = p_company_id and i.deleted_at is null and i.status in ('sent', 'void')
   order by 1;
$$;
revoke all on function public.tech_jobs(uuid), public.tech_invoices(uuid) from public, anon;
grant execute on function public.tech_jobs(uuid), public.tech_invoices(uuid) to authenticated;

create or replace function app.tg_payment_not_void()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.invoice_id is null or new.status not in ('pending', 'succeeded') then return new; end if;
  if current_user in ('authenticated', 'anon') and not app.has_role(new.company_id, array['owner', 'admin', 'office', 'tech']) then
    return new;
  end if;
  -- #5146: not by the payer's own rights — a technician reads no invoice from the table
  if app.invoice_is_void(new.company_id, new.invoice_id) then
    raise exception 'payment into a void invoice' using errcode = 'check_violation', hint = 'invoice_void';
  end if;
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION app.tg_payment_not_above_balance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare v_total bigint; v_paid bigint; v_credited bigint; v_need bigint; v_mark text; r record;
begin
  if new.invoice_id is null or new.status not in ('pending', 'succeeded') then
    return new;
  end if;
  -- only someone who may read this invoice (as invoices_select): the office side of the company; a tech only on a job of
  -- his (record_visit_payment pays for him there). Anyone else — another company, a tech of another job — learns nothing
  -- and takes no lock: the RLS check refuses the row after this trigger. The job id is read without a lock: the answer
  -- is yes or no, and the tech knows his jobs.
  if auth.uid() is not null
     and not app.is_staff(new.company_id)
     and not (app.has_role(new.company_id, array['tech'])
              and app.is_job_assignee((select i.job_id from public.invoices i where i.id = new.invoice_id and i.company_id = new.company_id))) then
    return new;
  end if;
  -- #5146: a technician — only a payment his policy may let in (money that came, taken by him, into a sent invoice): of any other
  -- the policy or t06 answers, the same whatever sum he names
  if auth.uid() is not null and not app.is_staff(new.company_id)
     and (new.status <> 'succeeded' or new.received_by is distinct from auth.uid()
          or not exists (select 1 from public.invoices i where i.id = new.invoice_id and i.company_id = new.company_id
                                                           and i.status = 'sent' and i.kind <> 'recurring')) then
    return new;
  end if;
  -- only an invoice of the payment's own company (a mismatched pair is refused by the foreign key after this trigger)
  select total_cents, paid_cents, credited_cents into v_total, v_paid, v_credited from public.invoices
   where id = new.invoice_id and company_id = new.company_id for update;
  if not found then return new; end if;
  -- #5146: …and a credit is not his to move: the office side's payment may take its place, his is what is left to take
  if auth.uid() is not null and not app.is_staff(new.company_id) then v_credited := 0; end if;
  -- #3867: the credits give way to the money (never more than they are: an overpayment is refused below as before)
  -- only money that came (succeeded): a payment on its way never takes a credit's place (it may fail — security-check Ж-в)
  if new.status = 'succeeded' and new.amount_cents > v_total - v_paid and v_credited > 0 and new.amount_cents <= v_total - (v_paid - v_credited) then
    v_need := new.amount_cents - (v_total - v_paid);
    for r in select a.id, a.credit_note_id, a.amount_cents from public.credit_applications a
              where a.invoice_id = new.invoice_id and a.voided_at is null
              order by a.created_at desc, a.id desc loop
      exit when v_need <= 0;
      if r.amount_cents <= v_need then
        update public.credit_applications set voided_at = now(), voided_by = auth.uid() where id = r.id;
      else
        -- a part: the credit is voided and its rest credited again (a credit row is never edited: QuickBooks' trail)
        update public.credit_applications set voided_at = now(), voided_by = auth.uid() where id = r.id;
        insert into public.credit_applications (company_id, credit_note_id, invoice_id, amount_cents, created_by)
        select a.company_id, a.credit_note_id, a.invoice_id, r.amount_cents - v_need, a.created_by
          from public.credit_applications a where a.id = r.id;
      end if;
      v_need := v_need - r.amount_cents;
      perform app.credit_note_sync(r.credit_note_id);
    end loop;
    v_mark := current_setting('app.invoice_recalc', true);   -- the caller's recalc mark (record_visit_payment) is kept
    perform app.recalc_invoice_payment(new.invoice_id);
    perform set_config('app.invoice_recalc', coalesce(v_mark, ''), true);
    select total_cents, paid_cents into v_total, v_paid from public.invoices where id = new.invoice_id;
  end if;
  if new.amount_cents > v_total - v_paid then
    raise exception 'payment exceeds invoice balance (overpayment)' using errcode = 'check_violation', hint = 'payment_above_balance';
  end if;
  return new;
end;
$$;

-- into a sent invoice only, not a recurring one: the ones public.visit_dues gives him
CREATE OR REPLACE FUNCTION app.tech_can_record_payment(p_visit_id uuid, p_invoice_id uuid, p_customer_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select app.is_visit_assignee(p_visit_id)
     and exists (
       select 1 from public.visits v
       join public.jobs j on j.id = v.job_id
       where v.id = p_visit_id
         and v.status in ('on_site', 'completed')
         and j.customer_id = p_customer_id
         and (p_invoice_id is null
              or exists (select 1 from public.invoices i
                         where i.id = p_invoice_id and i.job_id = j.id and i.status = 'sent' and i.kind <> 'recurring'))
     );
$$;
