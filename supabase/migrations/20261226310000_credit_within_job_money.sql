-- #5161 (spec 82 §15.9а): a credit outside the job's own bill is never more than the money received on the job.
-- 1. app.job_credit_balance — that money: what the job's deposit, stages and final brought less what went back or is on its way back, plus what
--    another job's notes paid on them, less what the job's own notes paid elsewhere (another job's invoice, a separate one). A payment still on
--    its way and one in dispute are not counted.
-- 2. The rule stands at every door: credit_note_apply, credit_note_autoapply, t44. The job's own bill takes its notes as before.
-- 3. The same money is the limit of a refund (refund_guard) and of a void that gives another job's credit back (t43),
--    and of a payment voided or marked returned by a person (tg_payment_guard; what the bank took back is written as it is).
-- 4. visit_dues counts another job's note as t44 takes it: the tech is told the same sum.
-- 5. One order of locks: the payment, its invoice, then every note of the job by id. credit_refund_check and t05 — only that.
-- 6. recalc_invoice_payment: «partially paid» is said only when money came. An invoice made smaller by a credit alone stays unpaid (what is due
--    is less), one closed whole, by a credit too, is paid. The sums are as they were. The invoices there are get the same word, nothing else of
--    them changes: no journal row, updated_at and row_version stay (the tech's phone reads the day of the deposit from updated_at).
-- The bodies are the last ones.
-- rule16: functions' bodies and one word of a status the phones know, the same signatures, answers and grants. The new refusals carry the word the released phones know in brackets
--   (credit_note_above_remaining, refund_above_available; the hint invoice_has_payments); the app's own words come after.

-- a payment's part as app.refund_available, a note's as app.credit_note_out_cents: written out and in plpgsql, so the plan is kept — visit_dues asks
-- it for every other job whose note goes to the next invoice
create or replace function app.job_credit_balance(p_company uuid, p_job uuid)
returns bigint language plpgsql stable security definer set search_path = '' as $$
begin
  return ((coalesce((select sum(p.amount_cents - greatest(p.refunded_cents, coalesce((select sum(r.amount_cents) from public.refunds r
                                                                                 where r.payment_id = p.id and r.status in ('pending', 'succeeded')), 0))) from public.payments p join public.invoices i on i.id = p.invoice_id
                     where i.company_id = p_company and i.job_id = p_job and i.kind in ('deposit', 'progress', 'final')
                       and p.status in ('succeeded', 'partially_refunded') and p.dispute_status not in ('open', 'lost')), 0)
          + coalesce((select sum(a.amount_cents) from public.credit_applications a
                        join public.invoices i on i.id = a.invoice_id join public.credit_notes n on n.id = a.credit_note_id
                       where i.company_id = p_company and i.job_id = p_job and i.kind in ('deposit', 'progress', 'final')
                         and a.voided_at is null and n.job_id <> p_job), 0)
          - coalesce((select sum(a.amount_cents) from public.credit_notes n
                        join public.credit_applications a on a.credit_note_id = n.id join public.invoices i on i.id = a.invoice_id
                       where n.company_id = p_company and n.job_id = p_job and a.voided_at is null
                         and not (i.job_id is not distinct from n.job_id and i.kind in ('deposit', 'progress', 'final') and i.status <> 'void' and i.deleted_at is null)), 0))::bigint);
end;
$$;
revoke all on function app.job_credit_balance(uuid, uuid) from public, anon, authenticated;

-- what may still be credited outside or given back
create or replace function app.job_credit_money(p_company uuid, p_job uuid)
returns bigint language plpgsql stable security definer set search_path = '' as $$
begin
  return greatest(0, app.job_credit_balance(p_company, p_job));
end;
$$;
revoke all on function app.job_credit_money(uuid, uuid) from public, anon, authenticated;

-- does an invoice stand outside the bill of the note's job (as app.credit_note_out_cents counts)
create or replace function app.credit_goes_out(n public.credit_notes, p_job uuid, p_kind text)
returns boolean language sql immutable set search_path = '' as $$
  select not (p_job is not distinct from n.job_id and p_kind in ('deposit', 'progress', 'final'));
$$;
revoke all on function app.credit_goes_out(public.credit_notes, uuid, text) from public, anon, authenticated;

create or replace function public.credit_note_apply(p_credit_note_id uuid, p_invoice_id uuid, p_amount_cents bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  n      public.credit_notes;
  i      public.invoices;
  v_max  bigint;
begin
  select * into n from public.credit_notes where id = p_credit_note_id;
  if n.id is null or v_user is null or not app.has_role(n.company_id, array['owner', 'admin', 'office'])
     or exists (select 1 from public.companies c where c.id = n.company_id and c.closed_at is not null) then
    raise exception 'credit note: no such credit note' using errcode = '42501';
  end if;
  select * into i from public.invoices where id = p_invoice_id and company_id = n.company_id for update;
  -- every note of the job (one order of locks): two of them credited at one moment count each other
  perform 1 from public.credit_notes x where x.company_id = n.company_id and x.job_id = n.job_id order by x.id for no key update;
  select * into n from public.credit_notes where id = p_credit_note_id;
  if i.id is null or i.customer_id <> n.customer_id then
    raise exception 'credit_note_other_client' using errcode = 'check_violation';
  end if;
  if i.status <> 'sent' or i.deleted_at is not null then
    raise exception 'credit_note_invoice_not_open' using errcode = 'check_violation';
  end if;
  if n.status <> 'open' then
    raise exception 'credit_note_closed' using errcode = 'check_violation';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0
     or p_amount_cents > least(n.amount_cents - n.refunded_cents - n.applied_cents, app.credit_invoice_owes(i.id)) then
    raise exception 'credit_note_above_remaining' using errcode = 'check_violation';
  end if;
  -- outside the job's own bill — never more than the money received on the job. An older phone knows the word in brackets
  if app.credit_goes_out(n, i.job_id, i.kind) then
    v_max := app.job_credit_money(n.company_id, n.job_id);
    if p_amount_cents > v_max then
      if p_amount_cents <= app.job_credit_balance(n.company_id, n.job_id) + coalesce((select sum(p.amount_cents) from public.payments p join public.invoices x on x.id = p.invoice_id
                                              where x.company_id = n.company_id and x.job_id = n.job_id and x.kind in ('deposit', 'progress', 'final')
                                                and p.status = 'pending'), 0) then
        raise exception 'credit_note_money_on_way (credit_note_above_remaining)' using errcode = 'check_violation';
      end if;
      raise exception 'credit_note_above_job_money (credit_note_above_remaining)' using errcode = 'check_violation';
    end if;
  end if;
  perform app.credit_apply_row(n.id, i.id, p_amount_cents, v_user);
  perform app.credit_note_mail(n.id, v_user);
  select * into n from public.credit_notes where id = n.id;
  return jsonb_build_object('invoice_id', i.id, 'applied_cents', p_amount_cents, 'credit_note', app.credit_note_json(n));
end;
$$;
revoke all on function public.credit_note_apply(uuid, uuid, bigint) from public, anon;
grant execute on function public.credit_note_apply(uuid, uuid, bigint) to authenticated;

create or replace function app.credit_note_autoapply(p_cn uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; r record; v_ids uuid[]; v_take bigint; v_sum bigint := 0;
begin
  -- the candidates locked first (invoice → credit note, one order everywhere)
  select array_agg(q.id) into v_ids from (
    select i.id from public.invoices i
     where (i.company_id, i.customer_id) = (select x.company_id, x.customer_id from public.credit_notes x where x.id = p_cn)
       and i.status = 'sent' and i.deleted_at is null and i.paid_cents < i.total_cents
     order by i.id for update) q;
  -- …then every note of the job: two of them credited at one moment count each other. Only the invoices locked above are
  -- credited: one that came while this waited is not locked, and an invoice is never locked after a note
  perform 1 from public.credit_notes x
    where (x.company_id, x.job_id) = (select y.company_id, y.job_id from public.credit_notes y where y.id = p_cn) order by x.id for no key update;
  for r in select i.id, i.job_id, i.kind
             from public.invoices i left join public.jobs j on j.id = i.job_id
            where i.id = any (v_ids)
              and (i.company_id, i.customer_id) = (select x.company_id, x.customer_id from public.credit_notes x where x.id = p_cn)
              and i.status = 'sent' and i.deleted_at is null and i.paid_cents < i.total_cents
            order by case when i.job_id = (select x.job_id from public.credit_notes x where x.id = p_cn) then 0
                          when j.property_id = (select x.property_id from public.credit_notes x where x.id = p_cn) then 1
                          else 2 end, i.created_at, i.id loop
    select * into n from public.credit_notes where id = p_cn;
    exit when n.status <> 'open';
    v_take := least(n.amount_cents - n.refunded_cents - n.applied_cents, app.credit_invoice_owes(r.id));
    if app.credit_goes_out(n, r.job_id, r.kind) then
      v_take := least(v_take, app.job_credit_money(n.company_id, n.job_id));
    end if;
    if v_take > 0 then
      perform app.credit_apply_row(n.id, r.id, v_take, null);
      v_sum := v_sum + v_take;
    end if;
  end loop;
  return v_sum;
end;
$$;
revoke all on function app.credit_note_autoapply(uuid) from public, anon, authenticated;

create or replace function app.tg_credit_autoapply()
returns trigger language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; v_id uuid; v_ids uuid[]; v_take bigint; v_mark text := current_setting('app.invoice_recalc', true);
begin
  if new.deleted_at is not null or not exists (select 1 from public.credit_notes x
                                                where x.company_id = new.company_id and x.customer_id = new.customer_id
                                                  and app.credit_goes_to(x, new.job_id)) then
    return null;
  end if;
  -- one order of locks for every invoice: two of one moment wait, never a deadlock. With them the other notes of their jobs: what one of
  -- them gives to another invoice at this moment is counted
  select array_agg(q.id) into v_ids from (
    select x.id from public.credit_notes x
     where x.company_id = new.company_id
       and x.job_id in (select y.job_id from public.credit_notes y
                         where y.company_id = new.company_id and y.customer_id = new.customer_id and app.credit_goes_to(y, new.job_id))
     order by x.id for no key update) q;
  for v_id in select x.id from public.credit_notes x
               where x.id = any (v_ids) and x.customer_id = new.customer_id and app.credit_goes_to(x, new.job_id)
               order by (x.job_id is distinct from new.job_id), x.created_at, x.id loop
    -- read again under the lock: a refund or the office's choice of the same moment has been counted
    select * into n from public.credit_notes where id = v_id for no key update;
    continue when not app.credit_goes_to(n, new.job_id);
    v_take := least(n.amount_cents - n.refunded_cents - n.applied_cents, app.credit_invoice_owes(new.id));
    exit when v_take <= 0;
    if app.credit_goes_out(n, new.job_id, new.kind) then
      v_take := least(v_take, app.job_credit_money(n.company_id, n.job_id));
      continue when v_take <= 0;
    end if;
    perform app.credit_apply_row(n.id, new.id, v_take, null);
    -- the office: «Зачтено $X в INV-…» (wave 3); the client: the credit memo with the invoice it went to
    perform app.credit_note_notice(n, 'credit_note.applied', v_take, new.id);
    perform app.credit_note_mail(n.id, null);
  end loop;
  perform set_config('app.invoice_recalc', coalesce(v_mark, ''), true);
  return null;
end;
$$;
revoke all on function app.tg_credit_autoapply() from public, anon, authenticated;

create or replace function app.refund_guard(p_user uuid, p_payment_id uuid, p_amount bigint, p_kind text, p_reason text, p_key text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare p public.payments; v_job uuid; v_kind text;
begin
  if p_key is null or p_key !~ '^[A-Za-z0-9:_-]{8,100}$' then
    raise exception 'bad key' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('rescission', 'cancellation', 'goodwill', 'other') then
    raise exception 'bad reason' using errcode = '22023';
  end if;
  if char_length(p_reason) > 500 then
    raise exception 'reason too long' using errcode = '22023';
  end if;
  select * into p from public.payments where id = p_payment_id for update;
  if p.id is null or not app.refund_role_ok(p_user, p.company_id) then
    raise exception 'only owner/admin can refund' using errcode = '42501';   -- no such payment looks the same: nothing to learn
  end if;
  if exists (select 1 from public.companies c where c.id = p.company_id and c.closed_at is not null) then
    raise exception 'the company is closed' using errcode = '42501';
  end if;
  if p.status not in ('succeeded', 'partially_refunded') then
    raise exception 'refund_not_refundable' using errcode = 'check_violation';
  end if;
  if p.dispute_status in ('open', 'lost') then
    raise exception 'refund_disputed' using errcode = 'check_violation';   -- Stripe refuses it too (charge_disputed)
  end if;
  if p_amount is not null and (p_amount <= 0 or p_amount > app.refund_available(p.id)) then
    raise exception 'refund_above_available' using errcode = 'check_violation';
  end if;
  if p_amount is not null then
    -- the payment, its invoice, then the notes of the job: a credit of the same moment is counted
    select i.job_id, i.kind into v_job, v_kind from public.invoices i where i.id = p.invoice_id for update;
    perform 1 from public.credit_notes x where x.company_id = p.company_id and x.job_id = v_job order by x.id for no key update;
    if v_job is not null
       and exists (select 1 from public.credit_notes n where n.company_id = p.company_id and n.job_id = v_job and n.status = 'open')
       -- only while the job is overpaid — while the note itself can give the money back (credit_refund_check); not overpaid
       -- (a plus after it, a deposit only) — the note gives nothing, an ordinary refund is not held (code review К1 Б1)
       and (select coalesce(sum(x.amount_cents - x.refunded_cents), 0)
              from public.payments x join public.invoices i on i.id = x.invoice_id
             where i.company_id = p.company_id and i.job_id = v_job and x.status in ('succeeded', 'partially_refunded', 'refunded'))
           > coalesce((select j.contract_total_cents from public.jobs j where j.id = v_job), 0)
       and not exists (select 1 from public.credit_notes n
                        where n.id::text = coalesce(nullif(current_setting('app.credit_note_refund', true), ''), '-')
                          and n.company_id = p.company_id and n.job_id = v_job) then
      raise exception 'refund_credit_note_open' using errcode = 'check_violation',
        hint = (select 'refund_credit_note_open:' || n.number from public.credit_notes n
                 where n.company_id = p.company_id and n.job_id = v_job and n.status = 'open' order by n.created_at limit 1);
    end if;
    -- what the job's notes have paid outside its own bill is no longer there to give back. An older phone knows the word in brackets
    if v_job is not null and v_kind in ('deposit', 'progress', 'final')
       and exists (select 1 from public.credit_notes n where n.company_id = p.company_id and n.job_id = v_job and n.applied_cents > 0)
       and p_amount > app.job_credit_money(p.company_id, v_job) then
      raise exception 'refund_credited_elsewhere (refund_above_available)' using errcode = 'check_violation';
    end if;
  end if;
  return p;
end;
$$;
revoke all on function app.refund_guard(uuid, uuid, bigint, text, text, text) from public, anon, authenticated;

create or replace function app.credit_refund_check(p_user uuid, p_cn uuid, p_payment uuid, p_amount bigint)
returns public.credit_notes language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; p public.payments; v_job uuid; v_net bigint;
begin
  -- one order of locks everywhere: the payment, its invoice, then the credit note (as a payment's own triggers and the
  -- credits: invoice → credit note) — no deadlock between a refund and a credit of the same moment
  select * into n from public.credit_notes where id = p_cn;
  if n.id is null or not app.refund_role_ok(p_user, n.company_id) then
    raise exception 'only owner/admin can refund' using errcode = '42501';
  end if;
  perform 1 from public.payments x where x.id = p_payment and x.company_id = n.company_id for update;
  perform 1 from public.invoices i where i.id = (select x.invoice_id from public.payments x where x.id = p_payment and x.company_id = n.company_id)
     for update;
  -- every note of the job, in one order (as the credits)
  perform 1 from public.credit_notes x where x.company_id = n.company_id and x.job_id = n.job_id order by x.id for no key update;
  select * into n from public.credit_notes where id = p_cn;
  if n.id is null or not app.refund_role_ok(p_user, n.company_id) then
    raise exception 'only owner/admin can refund' using errcode = '42501';
  end if;
  select * into p from public.payments where id = p_payment;
  select i.job_id into v_job from public.invoices i where i.id = p.invoice_id and i.company_id = n.company_id;
  if p.id is null or p.company_id <> n.company_id or v_job is distinct from n.job_id then
    raise exception 'credit_note_other_job' using errcode = 'check_violation';
  end if;
  if n.status <> 'open' then
    raise exception 'credit_note_closed' using errcode = 'check_violation';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > n.amount_cents - n.refunded_cents - n.applied_cents then
    raise exception 'credit_note_above_remaining' using errcode = 'check_violation';
  end if;
  select coalesce(sum(x.amount_cents - x.refunded_cents), 0) into v_net
    from public.payments x join public.invoices i on i.id = x.invoice_id
   where i.company_id = n.company_id and i.job_id = n.job_id and x.status in ('succeeded', 'partially_refunded', 'refunded');
  -- never more than the job's overpayment: what it received net above its sum now (a payment on its way that failed, a
  -- credit note that is not yet money — security-check Ж-а)
  if p_amount > v_net or p_amount > v_net - coalesce((select j.contract_total_cents from public.jobs j where j.id = n.job_id), 0) then
    raise exception 'refund_above_available' using errcode = 'check_violation';
  end if;
  return n;
end;
$$;
revoke all on function app.credit_refund_check(uuid, uuid, uuid, bigint) from public, anon, authenticated;

create or replace function app.tg_credit_void()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; v_lent boolean;
begin
  -- one order of locks: the invoice, then the notes — those it was credited by and those of its own job
  perform 1 from public.credit_notes x
    where x.company_id = new.company_id
      and (x.job_id = new.job_id or x.id in (select a.credit_note_id from public.credit_applications a where a.invoice_id = new.id and a.voided_at is null))
    order by x.id for no key update;
  v_lent := new.kind in ('deposit', 'progress', 'final')
            and exists (select 1 from public.credit_applications a join public.credit_notes n on n.id = a.credit_note_id
                         where a.invoice_id = new.id and a.voided_at is null and n.job_id <> new.job_id);
  for r in update public.credit_applications a set voided_at = now(), voided_by = auth.uid()
            where a.invoice_id = new.id and a.voided_at is null
        returning a.credit_note_id loop
    perform app.credit_note_sync(r.credit_note_id);
  end loop;
  -- another job's credit goes back to its note — unless this job's own notes have already paid with it elsewhere
  if v_lent and app.job_credit_balance(new.company_id, new.job_id) < 0 then
    raise exception 'invoice % was paid by another job''s credit, and that money is already credited elsewhere; void that invoice first', new.number
      using errcode = 'check_violation', hint = 'invoice_has_payments';
  end if;
  return null;
end;
$$;
revoke all on function app.tg_credit_void() from public, anon, authenticated;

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
    -- the notes in the one order of locks, before the credits go one by one
    perform 1 from public.credit_notes x
      where x.id in (select a.credit_note_id from public.credit_applications a where a.invoice_id = new.invoice_id and a.voided_at is null)
      order by x.id for no key update;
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
revoke all on function app.tg_payment_not_above_balance() from public, anon, authenticated;

create or replace function app.tg_payment_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_merge boolean; v_job uuid; v_kind text; v_part bigint;
begin
  if tg_op = 'INSERT' then
    if new.status not in ('pending', 'succeeded') then
      raise exception 'payment must be created as pending or succeeded' using errcode = 'check_violation';
    end if;
    if new.refunded_cents <> 0 then
      raise exception 'new payment cannot be refunded' using errcode = 'check_violation';
    end if;
    new.received_by := coalesce(new.received_by, auth.uid());
    -- 20д: a person never writes what only Stripe says (a borrowed PaymentIntent would let a refund land on another payment)
    if auth.uid() is not null and (new.stripe_payment_intent_id is not null or new.stripe_charge_id is not null
       or new.idempotency_key like 'stripe:%' or new.dispute_status <> 'none' or new.fee_cents <> 0 or new.platform_fee_cents <> 0) then
      raise exception 'Stripe fields are written by Stripe' using errcode = '42501';
    end if;
  else
    if new.amount_cents is distinct from old.amount_cents
       or new.method is distinct from old.method
       or new.currency is distinct from old.currency
       or new.invoice_id is distinct from old.invoice_id and old.invoice_id is not null
       or new.visit_id is distinct from old.visit_id
       or new.idempotency_key is distinct from old.idempotency_key
       or new.received_by is distinct from old.received_by
       or new.received_at is distinct from old.received_at
       or new.receipt_number is distinct from old.receipt_number and old.receipt_number is not null then
      raise exception 'payment % is immutable except status (use void/refund)', old.id using errcode = '42501';
    end if;
    -- the client of a payment changes only when two client cards are merged (public.merge_customers, «Лиды и клиенты»,
    -- migration 20261109120000 brings app.merging_customer); until then — and for a person ever — refused as before
    if new.customer_id is distinct from old.customer_id then
      -- to_regprocedure: before that migration the answer is the same refusal as ever, not «function does not exist»
      v_merge := false;
      if to_regprocedure('app.merging_customer(uuid,uuid)') is not null then
        execute 'select app.merging_customer($1, $2)' into v_merge using old.customer_id, new.customer_id;   -- not parsed before it exists
      end if;
      if not coalesce(v_merge, false) then
        raise exception 'payment % is immutable except status (use void/refund)', old.id using errcode = '42501';
      end if;
    end if;
    if auth.uid() is not null and (new.stripe_payment_intent_id is distinct from old.stripe_payment_intent_id
       or new.stripe_charge_id is distinct from old.stripe_charge_id or new.dispute_status is distinct from old.dispute_status
       or new.fee_cents is distinct from old.fee_cents or new.platform_fee_cents is distinct from old.platform_fee_cents) then
      raise exception 'Stripe fields are written by Stripe' using errcode = '42501';
    end if;
    -- 20д: a refund is a refunds row with its tax part. A person cannot write refunds rows (only the doors do), so what a
    -- person adds to refunded_cents must be exactly the refunds rows made in THIS transaction (created_at = now(), the
    -- transaction's start) — public.refund_record writes its row first; a direct UPDATE has none. A refund status only with
    -- money that grew. Old payments refunded before 20д (no rows) still take a new refund: only the growth is compared.
    -- (Inside this SECURITY DEFINER trigger current_user is the owner, and a setting can be set by anyone: neither tells a
    -- door from a person.) Stripe's own changes come without a person (service_role).
    if auth.uid() is not null
       and (new.refunded_cents is distinct from old.refunded_cents
            or (new.status in ('partially_refunded', 'refunded') and new.status is distinct from old.status))
       and ((case when new.status = 'refunded' then new.amount_cents else new.refunded_cents end) - old.refunded_cents <= 0
            or (case when new.status = 'refunded' then new.amount_cents else new.refunded_cents end) - old.refunded_cents
               is distinct from (select coalesce(sum(r.amount_cents), 0) from public.refunds r
                                  where r.payment_id = new.id and r.status = 'succeeded' and r.created_at = now())) then
      raise exception 'refunds go through refund_record' using errcode = '42501';
    end if;
    -- 20д debts: refunded_cents goes down only when Stripe said a refund it accepted failed (app.refund_unwind, the signed
    -- webhook, no person) and never below the Stripe refunds still accepted; a person never lowers it (T136)
    if new.refunded_cents < old.refunded_cents and (auth.uid() is not null or new.refunded_cents < app.refund_counted(new.id)) then
      raise exception 'refunded_cents can only grow' using errcode = 'check_violation';
    end if;
    if old.status in ('partially_refunded', 'refunded') and new.status in ('succeeded', 'partially_refunded')
       and new.status is distinct from old.status and (auth.uid() is not null or new.refunded_cents >= old.refunded_cents) then
      raise exception 'a refund is undone only when Stripe says it failed' using errcode = '42501';
    end if;
    if new.status = 'voided' and old.status <> 'voided' then
      if auth.uid() is not null and not app.has_role(new.company_id, array['owner', 'admin']) then
        raise exception 'only owner/admin can void a payment' using errcode = '42501';
      end if;
      if old.method in ('card', 'ach', 'tap_to_pay') then
        raise exception 'processor payments are refunded, not voided' using errcode = 'check_violation';
      end if;
      new.voided_at := coalesce(new.voided_at, now());
      new.voided_by := coalesce(auth.uid(), new.voided_by);
    end if;
    if new.status in ('partially_refunded', 'refunded') and new.status is distinct from old.status
       and auth.uid() is not null and not app.has_role(new.company_id, array['owner', 'admin']) then
      raise exception 'only owner/admin can refund' using errcode = '42501';
    end if;
    if new.status = 'refunded' then
      new.refunded_cents := new.amount_cents;
    end if;
    -- #5161: what the job's notes have paid outside its own bill stays covered by the money received on the job. Money the bank took back
    -- (no person), or a check that bounced (a person tells of it), is a fact and is written as it is. The payment is locked by its own update; then its invoice, then every note of the job
    if old.status = 'succeeded' and (new.status = 'voided' or (new.status = 'returned' and auth.uid() is not null and old.method <> 'check')) then
      select i.job_id, i.kind into v_job, v_kind from public.invoices i where i.id = old.invoice_id and i.company_id = old.company_id for update;
      if v_job is not null and v_kind in ('deposit', 'progress', 'final') then
        perform 1 from public.credit_notes x where x.company_id = old.company_id and x.job_id = v_job order by x.id for no key update;
        -- the row is not written yet: this payment is still in the job's money
        v_part := case when old.dispute_status in ('open', 'lost') then 0 else app.refund_available(old.id) end;
        if v_part > 0 and app.job_credit_balance(old.company_id, v_job) - v_part < 0
           and exists (select 1 from public.credit_notes n
                         join public.credit_applications a on a.credit_note_id = n.id join public.invoices i on i.id = a.invoice_id
                        where n.company_id = old.company_id and n.job_id = v_job and a.voided_at is null and app.credit_goes_out(n, i.job_id, i.kind)) then
          raise exception 'payment_credited_elsewhere (refund_above_available)' using errcode = 'check_violation';
        end if;
      end if;
    end if;
  end if;

  -- Квитанция RCT-0001 — сервер при succeeded (§6 Payment.receipt_number)
  if new.status = 'succeeded' and new.receipt_number is null then
    new.receipt_number := app.next_document_number(new.company_id, 'receipt', 'RCT');
  end if;
  return new;
end;
$$;
revoke all on function app.tg_payment_guard() from public, anon, authenticated;

create or replace function public.visit_dues(p_company_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    -- as jobs_select lets a tech read a job: a live visit of his on it
    select j.id, j.company_id, j.customer_id, j.contract_total_cents
      from public.jobs j
     where j.company_id = p_company_id and j.deleted_at is null and app.has_role(p_company_id, array['tech'])
       and j.id in (select v.job_id from public.visits v
                      join public.visit_assignees a on a.visit_id = v.id and a.user_id = (select auth.uid()) and a.deleted_at is null
                     where v.company_id = p_company_id and v.deleted_at is null and v.job_id is not null)
  ), owed as (
    select i.job_id, i.id as invoice_id,
           greatest(0, i.total_cents - i.paid_cents
                       - coalesce((select sum(p.amount_cents) from public.payments p where p.invoice_id = i.id and p.status = 'pending'), 0)) as amount_cents
      from public.invoices i join mine m on m.id = i.job_id and m.company_id = i.company_id
     where i.status = 'sent' and i.deleted_at is null and i.kind <> 'recurring' and i.paid_cents < i.total_cents
    union all
    -- not cut at 0: the phone counts on from it when an extra is signed on site before the next load
    select m.id, null, coalesce(m.contract_total_cents, 0) - app.job_contract_billed(m.company_id, m.id)
           -- #5161: the invoice made of it takes these by itself (t44)
           -- (another job's — within the money received on that job, as t44)
           - coalesce((select sum(q.cents) from (
                         select case when n.job_id = m.id then sum(n.amount_cents - n.refunded_cents - n.applied_cents)
                                     else least(sum(n.amount_cents - n.refunded_cents - n.applied_cents), app.job_credit_money(m.company_id, n.job_id)) end as cents
                           from public.credit_notes n
                          where n.company_id = m.company_id and n.customer_id = m.customer_id and app.credit_goes_to(n, m.id)
                          group by n.job_id) q), 0)
      from mine m
     where not exists (select 1 from public.invoices f where f.company_id = m.company_id and f.job_id = m.id and f.kind = 'final'
                                                         and f.status = 'sent' and f.deleted_at is null)
  )
  select coalesce(jsonb_agg(jsonb_build_object('job_id', o.job_id, 'invoice_id', o.invoice_id, 'amount_cents', o.amount_cents)), '[]'::jsonb) from owed o;
$$;
revoke all on function public.visit_dues(uuid) from public, anon;
grant execute on function public.visit_dues(uuid) to authenticated;

create or replace function app.recalc_invoice_payment(p_invoice_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_paid      bigint;
  v_refunded  boolean;
  v_credited  bigint;
  v_status    text;
begin
  if p_invoice_id is null then return; end if;
  select coalesce(sum(p.amount_cents - p.refunded_cents
                      + least(p.refunded_cents,
                              coalesce((select sum(r.amount_cents) from public.refunds r
                                         where r.payment_id = p.id and r.credit_note_id is not null
                                           and (r.status = 'succeeded' or (r.status = 'pending' and r.stripe_refund_id is not null))), 0)))
                  filter (where p.status in ('succeeded', 'partially_refunded', 'refunded')), 0),
         coalesce(bool_or(p.refunded_cents > 0), false)
    into v_paid, v_refunded
    from public.payments p where p.invoice_id = p_invoice_id;
  select coalesce(sum(a.amount_cents), 0) into v_credited
    from public.credit_applications a where a.invoice_id = p_invoice_id and a.voided_at is null;
  v_paid := v_paid + v_credited;

  perform set_config('app.invoice_recalc', 'on', true);
  begin
    select case
             when v_paid > 0 and v_paid >= i.total_cents then 'paid'
             when v_paid - v_credited > 0 then 'partially_paid'   -- only money: a credit alone leaves less to pay, not a part paid
             when v_refunded then 'refunded'
             else 'unpaid' end
      into v_status
      from public.invoices i where i.id = p_invoice_id;
    update public.invoices i
       set paid_cents = v_paid, payment_status = v_status, credited_cents = v_credited
     where i.id = p_invoice_id
       and i.status <> 'void'                                  -- 20д debts: a voided invoice is never written
       and (i.paid_cents, i.payment_status, i.credited_cents) is distinct from (v_paid, v_status, v_credited);
  exception when others then
    perform set_config('app.invoice_recalc', '', true);   -- a caught error must not leave the mark on
    raise;
  end;
  perform set_config('app.invoice_recalc', '', true);
end;
$$;
revoke all on function app.recalc_invoice_payment(uuid) from public, anon, authenticated;

-- the invoices there are: the word only. The guard sees the recalc's own mark; the service fields and the journal rest meanwhile.
-- Five seconds for the lock at most, then the release is run again
do $$
begin
  perform set_config('lock_timeout', '5s', true);
  alter table public.invoices disable trigger t10_service_fields;
  alter table public.invoices disable trigger t90_audit;
  perform set_config('app.invoice_recalc', 'on', true);
  update public.invoices i
     set payment_status = case when exists (select 1 from public.payments p where p.invoice_id = i.id and p.refunded_cents > 0) then 'refunded' else 'unpaid' end
   where i.payment_status = 'partially_paid' and i.credited_cents > 0 and i.paid_cents = i.credited_cents and i.status <> 'void';
  perform set_config('app.invoice_recalc', '', true);
  alter table public.invoices enable trigger t10_service_fields;
  alter table public.invoices enable trigger t90_audit;
end $$;
