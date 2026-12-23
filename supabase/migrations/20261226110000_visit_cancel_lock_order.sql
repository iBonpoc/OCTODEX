-- #5118: cancelling a visit (or a no-show) at the very moment its lead is linked to a client or written: the two waited for each other and
-- the database stopped one (40P01). Now both take the lead first, then the visit; cancel_job, which calls cancel_visit, too. The rules, the rights and the answers do not change.
-- The job stays after the visit: a tech's step takes the visit, then its job (t85_visit_starts_job) — the same order.
-- rule16: three functions replaced with the same names, arguments and answers

-- ---- 1. cancel_visit (the body of 20261105300000) ----------------------------------------------------------------------
create or replace function public.cancel_visit(p_visit_id uuid, p_reason text, p_text text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
  v_company uuid;
  v_of uuid;
  v_lead uuid;
  v_job uuid;
begin
  -- rights first, without a lock and with one answer for "not found" and "not yours" (no existence oracle);
  -- the office of the visit's company: owner, admin, office (docs/specs/03 §8.1; sales does not plan)
  select company_id into v_company from public.visits where id = p_visit_id and deleted_at is null;
  if v_company is null or auth.uid() is null or not app.has_role(v_company, array['owner', 'admin', 'office']) then
    raise exception 'only the office cancels a visit' using errcode = '42501';
  end if;
  -- #5118: the lead before its visit — the order of everything else that writes both (a lead linked to a client or written directly: the
  -- lead, then its visits by t87_visit_follow_property)
  select lead_id into v_of from public.visits where id = p_visit_id and company_id = v_company and deleted_at is null;
  if v_of is not null then
    perform 1 from public.leads where id = v_of and company_id = v_company for update;
  end if;
  select * into v from public.visits where id = p_visit_id and company_id = v_company and deleted_at is null for update;
  -- removed between the check and the lock: the same answer as «not found», never a silent «done»
  if not found then
    raise exception 'only the office cancels a visit' using errcode = '42501';
  end if;
  -- the visit went to another lead while this waited: from the start (the phone sends it again by itself)
  if v.lead_id is distinct from v_of then
    raise exception 'the visit was changed at the same moment' using errcode = '40001';
  end if;
  -- two cancels at once of the two last visits of one lead / job: lock the parent first, so the second waits and then
  -- sees the first one cancelled (otherwise neither rolls back and the lead stays "inspection scheduled" forever)
  if v.job_id is not null then
    perform 1 from public.jobs where id = v.job_id and company_id = v.company_id for update;
  end if;
  if v.status in ('cancelled', 'no_show') then
    return jsonb_build_object('status', v.status, 'lead_back', null, 'job_back', null, 'repeat', true);
  end if;
  if v.status not in ('scheduled', 'en_route') then
    raise exception 'a visit on site or finished is not cancelled (status %)', v.status using errcode = 'check_violation';
  end if;
  if p_reason is null or p_reason not in ('client_cancelled', 'no_show', 'reschedule_later', 'we_cancelled', 'other') then
    raise exception 'unknown cancel reason' using errcode = '22023';
  end if;
  if p_reason = 'other' and coalesce(btrim(p_text), '') = '' then
    raise exception 'the reason "other" needs a text' using errcode = '22023';
  end if;

  perform set_config('app.status_reason', p_reason, true);
  perform set_config('app.cancelling_visit', v.id::text, true);
  update public.visits
     set status = case when p_reason = 'no_show' then 'no_show' else 'cancelled' end,
         cancel_reason = p_reason, cancel_reason_text = nullif(btrim(p_text), '')
   where id = v.id;
  perform set_config('app.cancelling_visit', '', true);

  -- S4a: the visit's own lead, only when no other open visit of that lead is left
  if v.lead_id is not null then
    update public.leads l set status = 'contacted'
     where l.id = v.lead_id and l.company_id = v.company_id and l.status = 'inspection_scheduled' and l.deleted_at is null
       and not exists (select 1 from public.visits o
                        where o.lead_id = l.id and o.id <> v.id and o.deleted_at is null
                          and o.status in ('scheduled', 'en_route', 'on_site'))
    returning l.id into v_lead;
  end if;
  -- S9a: the visit's own job, only when no other open visit of that job is left
  if v.job_id is not null then
    update public.jobs j set status = 'draft'
     where j.id = v.job_id and j.company_id = v.company_id and j.status = 'scheduled' and j.deleted_at is null
       and not exists (select 1 from public.visits o
                        where o.job_id = j.id and o.id <> v.id and o.deleted_at is null
                          and o.status in ('scheduled', 'en_route', 'on_site'))
    returning j.id into v_job;
  end if;
  perform set_config('app.status_reason', '', true);

  return jsonb_build_object('status', case when p_reason = 'no_show' then 'no_show' else 'cancelled' end,
                            'lead_back', v_lead, 'job_back', v_job, 'repeat', false);
end;
$$;
revoke all on function public.cancel_visit(uuid, text, text) from public, anon, authenticated;
grant execute on function public.cancel_visit(uuid, text, text) to authenticated;

-- ---- 2. visit_no_show (the body of 20261117580000) --------------------------------------------------------------------
create or replace function public.visit_no_show(p_visit_id uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
  v_company uuid;
  v_of uuid;
  v_lead uuid;
  v_job uuid;
  v_kind text;
begin
  -- rights first, without a lock, with one answer for "not found" and "not yours" (no existence oracle):
  -- the office of the visit's company, or a person on this very visit (a tech; sales only on an inspection — sales do
  -- not plan, an install visit is the office's, docs/specs/03 §8.1)
  select company_id, kind into v_company, v_kind from public.visits where id = p_visit_id and deleted_at is null;
  if v_company is null or auth.uid() is null
     or not (app.has_role(v_company, array['owner', 'admin', 'office'])
             or (app.has_role(v_company, array['tech']) and app.is_visit_assignee(p_visit_id))
             or (app.has_role(v_company, array['sales']) and v_kind = 'inspection' and app.is_visit_assignee(p_visit_id))) then
    raise exception 'visit not found' using errcode = 'P0002';
  end if;
  -- #5118: the lead before its visit — the order of everything else that writes both (a lead linked to a client or written directly: the
  -- lead, then its visits by t87_visit_follow_property)
  select lead_id into v_of from public.visits where id = p_visit_id and company_id = v_company and deleted_at is null;
  if v_of is not null then
    perform 1 from public.leads where id = v_of and company_id = v_company for update;
  end if;
  select * into v from public.visits where id = p_visit_id and company_id = v_company and deleted_at is null for update;
  -- removed between the check and the lock: the same answer, never a silent «done»
  if not found then
    raise exception 'visit not found' using errcode = 'P0002';
  end if;
  -- the visit went to another lead while this waited: from the start (the phone sends it again by itself)
  if v.lead_id is distinct from v_of then
    raise exception 'the visit was changed at the same moment' using errcode = '40001';
  end if;
  -- the parent first, as in cancel_visit: two last visits closed at once must both see the other one
  if v.job_id is not null then
    perform 1 from public.jobs where id = v.job_id and company_id = v.company_id for update;
  end if;
  -- a repeat from the offline queue (or the office cancelled it meanwhile): answered, nothing changes
  if v.status in ('cancelled', 'no_show') then
    return jsonb_build_object('status', v.status, 'lead_back', null, 'job_back', null, 'repeat', true);
  end if;
  -- at the door: before the work started, before a signature (after that the client was there)
  if v.status not in ('scheduled', 'en_route', 'on_site') or v.work_started_at is not null or v.signed_at is not null then
    raise exception 'the client was there: a visit at work or finished is not a no-show (status %)', v.status using errcode = 'check_violation';
  end if;
  -- a live payment on the visit (the office can take one before the visit, record_visit_payment): the client paid — not a no-show
  if exists (select 1 from public.payments p where p.company_id = v.company_id and p.visit_id = v.id
               and p.status in ('pending', 'succeeded', 'partially_refunded') and p.amount_cents - p.refunded_cents > 0) then
    raise exception 'the client was there: the visit has a payment' using errcode = 'check_violation';
  end if;

  perform set_config('app.status_reason', 'no_show', true);
  perform set_config('app.cancelling_visit', v.id::text, true);
  update public.visits
     set status = 'no_show', cancel_reason = 'no_show', cancel_reason_text = nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '[\x01-\x09\x0b-\x1f\x7f]', ' ', 'g')), 2000), '')
   where id = v.id;
  perform set_config('app.cancelling_visit', '', true);

  -- S4a: the visit's own lead, only when no other open visit of that lead is left
  if v.lead_id is not null then
    update public.leads l set status = 'contacted'
     where l.id = v.lead_id and l.company_id = v.company_id and l.status = 'inspection_scheduled' and l.deleted_at is null
       and not exists (select 1 from public.visits o
                        where o.lead_id = l.id and o.id <> v.id and o.deleted_at is null
                          and o.status in ('scheduled', 'en_route', 'on_site'))
    returning l.id into v_lead;
  end if;
  -- S9a: the visit's own job, only when no other open visit of that job is left. «In progress» only because this visit
  -- reached «on site»: back too, unless another visit of the job was worked or finished (a multi-day job keeps going)
  if v.job_id is not null then
    update public.jobs j set status = 'draft'
     where j.id = v.job_id and j.company_id = v.company_id and j.deleted_at is null
       and (j.status = 'scheduled'
            or (j.status = 'in_progress'
                and not exists (select 1 from public.visits w
                                 where w.job_id = j.id and w.id <> v.id and w.deleted_at is null
                                   and (w.status = 'completed' or w.work_started_at is not null or w.signed_at is not null))))
       and not exists (select 1 from public.visits o
                        where o.job_id = j.id and o.id <> v.id and o.deleted_at is null
                          and o.status in ('scheduled', 'en_route', 'on_site'))
    returning j.id into v_job;
  end if;
  perform set_config('app.status_reason', '', true);

  return jsonb_build_object('status', 'no_show', 'lead_back', v_lead, 'job_back', v_job, 'repeat', false);
end;
$$;
revoke all on function public.visit_no_show(uuid, text) from public, anon, authenticated;
grant execute on function public.visit_no_show(uuid, text) to authenticated;

-- ---- 3. cancel_job (the body of 20261117570000) -----------------------------------------------------------------------
create or replace function public.cancel_job(p_job uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  j public.jobs;
  v_why text;
  v_visit uuid;
  v_text text := btrim(coalesce(p_reason, ''));
  v_voided int := 0;
  v_cancelled int := 0;
begin
  -- rights first: no lock, one answer for «not found», «not yours» and «no role»
  select company_id into v_company from public.jobs where id = p_job and deleted_at is null;
  if v_company is null or auth.uid() is null or not app.has_role(v_company, array['owner', 'admin', 'office']) then
    raise exception 'only the office cancels a job' using errcode = '42501';
  end if;
  if v_text = '' or char_length(v_text) > 500 then
    raise exception 'the reason of a cancelled job is 1 to 500 characters' using errcode = '22023';
  end if;

  -- #5118: the order of cancel_visit — the leads of the visits, the visits, then the job
  perform 1 from public.leads l
   where l.company_id = v_company
     and l.id in (select v.lead_id from public.visits v where v.job_id = p_job and v.company_id = v_company and v.deleted_at is null)
   order by l.id for update;
  perform 1 from public.visits v
   where v.job_id = p_job and v.company_id = v_company and v.deleted_at is null order by v.id for update;
  select * into j from public.jobs where id = p_job and company_id = v_company and deleted_at is null for update;
  if j.id is null then
    raise exception 'only the office cancels a job' using errcode = '42501';
  end if;
  if j.status = 'cancelled' then
    return jsonb_build_object('status', 'cancelled', 'repeat', true, 'visits', 0, 'invoices', 0);
  end if;
  if j.status in ('completed', 'closed') then
    raise exception 'job:done' using errcode = '23514', hint = 'job_done';
  end if;
  if exists (select 1 from public.visits v where v.job_id = j.id and v.company_id = v_company and v.deleted_at is null
                and v.status = 'on_site') then
    raise exception 'job:visitOnSite' using errcode = '23514', hint = 'job_visit_on_site';
  end if;
  v_why := app.job_cancel_reason(v_company, j.id);
  if v_why is not null then
    raise exception 'job:%', v_why using errcode = case when v_why = 'noRight' then '42501' else '23514' end,
      hint = case v_why when 'paid' then 'job_paid' when 'invoiceOpen' then 'job_invoice_open' else v_why end;
  end if;

  -- S9a: the open visits (cancel_visit takes the job back to «waits for a date» with the last one)
  for v_visit in
    select v.id from public.visits v
     where v.job_id = j.id and v.company_id = v_company and v.deleted_at is null and v.status in ('scheduled', 'en_route')
     order by v.id
  loop
    perform public.cancel_visit(v_visit, 'we_cancelled', null);
    v_cancelled := v_cancelled + 1;
  end loop;

  -- the unpaid invoices of the job: an open invoice of a cancelled job would stay «owed» for good
  update public.invoices i set status = 'void', void_reason = 'job cancelled'
   where i.job_id = j.id and i.company_id = v_company and i.status in ('draft', 'sent');
  get diagnostics v_voided = row_count;

  perform set_config('app.status_reason', 'job_cancelled', true);
  update public.jobs set status = 'cancelled', cancel_reason = v_text, cancelled_at = now()
   where id = j.id and company_id = v_company;
  perform set_config('app.status_reason', '', true);

  return jsonb_build_object('status', 'cancelled', 'repeat', false, 'visits', v_cancelled, 'invoices', v_voided);
end;
$$;
revoke all on function public.cancel_job(uuid, text) from public, anon;
grant execute on function public.cancel_job(uuid, text) to authenticated;
