-- #5161 part 4 (spec 82 §15.9а): what is not given back yet of a reduced order comes off the job's next invoice by itself.
-- 1. app.credit_goes_to — the one rule: an open note goes to an invoice of its own job unless the office gives it back as money (pay_back);
--    to any other invoice of the client — only by the office's choice (auto_credit), as before.
-- 2. app.tg_credit_autoapply (t44) takes by it: the job's own notes first, then the others, the oldest first. The invoices already sent stay.
-- 3. An invoice sent after the change order may be voided with such a credit: the note waits again. One sent before — refused as before.
-- 4. record_visit_payment, visit_dues: the invoice made on a visit is due less what it has just taken; the tech is told so beforehand.
-- The tax and the total of an invoice do not change: a credit is a way to pay. The bodies are the last ones, the changes are marked #5161.
-- rule16: functions' bodies only, the same signatures, answers and grants. An older phone shows the invoice's full sum until it reads the
--   server's; a tech's older sum on a visit is refused («more in hand than due») — so released after the phones have part 3.

create or replace function app.credit_goes_to(n public.credit_notes, p_job uuid)
returns boolean language sql immutable set search_path = '' as $$
  select n.status = 'open' and (n.auto_credit or (n.job_id is not distinct from p_job and not n.pay_back));
$$;
revoke all on function app.credit_goes_to(public.credit_notes, uuid) from public, anon, authenticated;

create or replace function app.tg_credit_autoapply()
returns trigger language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; v_id uuid; v_take bigint; v_mark text := current_setting('app.invoice_recalc', true);
begin
  if new.deleted_at is not null or not exists (select 1 from public.credit_notes x
                                                where x.company_id = new.company_id and x.customer_id = new.customer_id
                                                  and app.credit_goes_to(x, new.job_id)) then
    return null;
  end if;
  -- one order of locks for every invoice: two of one moment wait, never a deadlock
  perform 1 from public.credit_notes x
    where x.company_id = new.company_id and x.customer_id = new.customer_id and app.credit_goes_to(x, new.job_id)
    order by x.id for no key update;
  for v_id in select x.id from public.credit_notes x
               where x.company_id = new.company_id and x.customer_id = new.customer_id and app.credit_goes_to(x, new.job_id)
               order by (x.job_id is distinct from new.job_id), x.created_at, x.id loop
    -- read again under the lock: a refund or the office's choice of the same moment has been counted
    select * into n from public.credit_notes where id = v_id for no key update;
    continue when not app.credit_goes_to(n, new.job_id);
    v_take := least(n.amount_cents - n.refunded_cents - n.applied_cents, app.credit_invoice_owes(new.id));
    exit when v_take <= 0;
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

create or replace function app.tg_invoice_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_recalc boolean := coalesce(current_setting('app.invoice_recalc', true), '') = 'on'
                      and current_user not in ('authenticated', 'anon');
  v_merge boolean := false;
begin
  if tg_op = 'INSERT' then
    -- an invoice is never removed (t05), so never born removed: such a row would pass every check and come back later
    -- (security-check of #1203, finding 1)
    if new.deleted_at is not null then
      raise exception 'invoice cannot be created removed' using errcode = 'check_violation';
    end if;
    new.paid_cents := 0;
    new.credited_cents := 0;                               -- #3867: only the credit note's functions write it
    new.payment_status := 'unpaid';
    if new.status = 'void' then
      raise exception 'invoice cannot be created void' using errcode = 'check_violation';
    end if;
    return new;
  end if;

  -- the client merge (merge_customers): only customer_id B → A, only inside that function (S3d)
  if new.customer_id is distinct from old.customer_id and current_user not in ('authenticated', 'anon')
     and new.status is not distinct from old.status and new.deleted_at is not distinct from old.deleted_at then
    v_merge := app.merging_customer(old.customer_id, new.customer_id);
  end if;

  if not v_recalc then                    -- a direct change, not the recalc from payments
    new.paid_cents := old.paid_cents;
    new.credited_cents := old.credited_cents;              -- #3867: Σ live credits — the recalc's only
    new.payment_status := old.payment_status;
  end if;

  -- and never brought back from removed: the contract check and the tax split saw it as gone (finding 1)
  if old.deleted_at is not null and new.deleted_at is null then
    raise exception 'a removed invoice does not come back' using errcode = 'check_violation';
  end if;
  if old.status = 'void' and not v_merge then
    raise exception 'void invoice % is immutable', old.number using errcode = '42501';
  end if;
  -- what an invoice is (a deposit, the version it bills) is the office's to change, a draft too: sales made a draft progress
  -- invoice a «deposit» of the signed version and had it paid (security-check of #1061 С-1)
  if (new.kind is distinct from old.kind or new.source_estimate_version_id is distinct from old.source_estimate_version_id)
     and auth.uid() is not null and not app.has_role(new.company_id, array['owner', 'admin', 'office']) then
    raise exception 'only the office changes what an invoice is' using errcode = '42501';
  end if;

  if not v_recalc then
    if old.status <> 'draft' and (
         new.subtotal_cents is distinct from old.subtotal_cents
      or new.discount_cents is distinct from old.discount_cents
      or new.tax_cents      is distinct from old.tax_cents
      or new.total_cents    is distinct from old.total_cents
      or new.tax_enabled    is distinct from old.tax_enabled
      or new.tax_rate_id    is distinct from old.tax_rate_id
      or new.tax_rate_bps   is distinct from old.tax_rate_bps
      or new.tax_profile_id is distinct from old.tax_profile_id
      or new.tax_mode       is distinct from old.tax_mode
      or new.include_purchase_tax_in_cost is distinct from old.include_purchase_tax_in_cost
      or new.currency       is distinct from old.currency
      or (new.customer_id   is distinct from old.customer_id and not v_merge)
      or new.job_id         is distinct from old.job_id
      or new.kind           is distinct from old.kind
      or new.source_estimate_version_id is distinct from old.source_estimate_version_id
      or new.revision       is distinct from old.revision
      or (old.sent_at is not null and new.sent_at is distinct from old.sent_at)) then
      raise exception 'invoice % is sent: its amounts do not change (void it and issue a new one)', old.number
        using errcode = '42501';
    end if;
    if new.total_cents is distinct from old.total_cents and new.total_cents < old.paid_cents then
      raise exception 'invoice % cannot be less than what is paid on it', old.number
        using errcode = 'check_violation';
    end if;
  end if;

  if new.status = 'void' and old.status <> 'void' then
    if auth.uid() is not null and not app.has_role(new.company_id, array['owner', 'admin']) then
      raise exception 'only owner/admin can void an invoice' using errcode = '42501', hint = 'invoice_void_forbidden';
    end if;
    -- #3867: a credit is no money — an invoice paid only by a credit note is voided, the credit goes back to the
    -- credit note (t43_credit_void)
    if old.paid_cents - old.credited_cents <> 0
       -- a credit of the invoice's own job's credit note is the minus itself (step 3а: the job's bill went down): voiding
       -- the invoice would give the credit back as money the client never paid — refused, as a payment.
       -- #5161: only of an invoice the change order had counted as billed — sent before its note, or credited by the approval itself (one
       -- moment with the note); one sent later took money the client did pay: voided, it gives it back to the note (t43)
       or exists (select 1 from public.credit_applications a join public.credit_notes n on n.id = a.credit_note_id
                   where a.invoice_id = old.id and a.voided_at is null and n.job_id = old.job_id
                     and ((old.sent_at > n.created_at) is not true or a.created_at = n.created_at))
       or exists (
         select 1 from public.payments p
         where p.invoice_id = old.id and p.status in ('pending', 'succeeded', 'partially_refunded')
           and p.amount_cents - p.refunded_cents > 0) then
      raise exception 'invoice % has payments; refund or move to credit before void', old.number
        using errcode = 'check_violation', hint = 'invoice_has_payments';
    end if;
    new.paid_cents := 0;
    new.credited_cents := 0;
    new.payment_status := 'unpaid';
    new.voided_at := coalesce(new.voided_at, now());
    new.voided_by := coalesce(auth.uid(), new.voided_by);
  end if;
  return new;
end;
$$;
revoke all on function app.tg_invoice_guard() from public, anon, authenticated;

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
           - coalesce((select sum(n.amount_cents - n.refunded_cents - n.applied_cents) from public.credit_notes n
                        where n.company_id = m.company_id and n.customer_id = m.customer_id and app.credit_goes_to(n, m.id)), 0)
      from mine m
     where not exists (select 1 from public.invoices f where f.company_id = m.company_id and f.job_id = m.id and f.kind = 'final'
                                                         and f.status = 'sent' and f.deleted_at is null)
  )
  select coalesce(jsonb_agg(jsonb_build_object('job_id', o.job_id, 'invoice_id', o.invoice_id, 'amount_cents', o.amount_cents)), '[]'::jsonb) from owed o;
$$;
revoke all on function public.visit_dues(uuid) from public, anon;
grant execute on function public.visit_dues(uuid) to authenticated;

create or replace function public.record_visit_payment(p_visit_id uuid, p_invoice_id uuid, p_payment_id uuid, p_method text,
                                                       p_due_date date default null, p_expected_cents bigint default null,
                                                       p_method_label text default null, p_parts jsonb default null)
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
  v_main     public.invoices;   -- the invoice of p_payment_id, for the answer
  v_rest     bigint := p_expected_cents;   -- the money for the job's rest (its final); null — none of the parts is it
  v_rest_inv public.invoices;
  r          record;
begin
  if v_uid is null then raise exception 'visit payment: sign in' using errcode = '42501'; end if;
  if p_visit_id is null or p_invoice_id is null or p_payment_id is null then
    raise exception 'visit payment: visit, invoice and payment ids are needed' using errcode = '22023';
  end if;
  -- деньги в руке — обязательны: без суммы сервер не решает за мастера (проверка #857 С2)
  if p_expected_cents is null or p_expected_cents <= 0 then
    raise exception 'visit payment: the amount in hand is needed' using errcode = '22023';
  end if;
  if p_method is null or p_method not in ('cash', 'check', 'zelle', 'venmo', 'cash_app', 'paypal', 'financing', 'other', 'card', 'ach') then
    raise exception 'visit payment: method % is not taken on a visit', p_method using errcode = '22023';
  end if;
  -- #5089: the parts of the money in hand — one payment per invoice; a part without an invoice is the job's rest
  if p_parts is not null then
    if jsonb_typeof(p_parts) <> 'array' then
      raise exception 'visit payment: the parts are a list' using errcode = '22023';
    end if;
    if jsonb_array_length(p_parts) not between 1 and 50 then
      raise exception 'visit payment: from 1 to 50 parts' using errcode = '22023';
    end if;
    select count(*) as n, count(distinct x.payment_id) as pays, count(x.invoice_id) as invs, count(distinct x.invoice_id) as uinvs,
           bool_and(coalesce(x.amount_cents > 0, false)) as pos, sum(x.amount_cents) as total, bool_or(x.payment_id = p_payment_id) as own,
           sum(x.amount_cents) filter (where x.invoice_id is null) as rest
      into r from jsonb_to_recordset(p_parts) x(payment_id uuid, invoice_id uuid, amount_cents bigint);
    if r.pays <> r.n or r.invs <> r.uinvs or r.n - r.invs > 1 or not r.pos or r.total is distinct from p_expected_cents or r.own is not true then
      raise exception 'visit payment: the parts do not make the amount in hand' using errcode = '22023';
    end if;
    v_rest := r.rest;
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
    -- the parts are written together or not at all: this one is there — all of them are
    return jsonb_build_object('status', 'replay', 'invoice_id', p.invoice_id, 'payment_id', p.id, 'amount_cents',
      case when p_parts is null then p.amount_cents
           else (select coalesce(sum(y.amount_cents), 0) from public.payments y join jsonb_to_recordset(p_parts) x(payment_id uuid) on x.payment_id = y.id
                  where y.visit_id = v.id) end);
  end if;
  -- оплата — на месте или после (мастер); отменённый или пропущенный выезд не платится никем
  if v.status in ('cancelled', 'no_show')
     or (not app.has_role(v.company_id, array['owner', 'admin', 'office']) and v.status not in ('on_site', 'completed')) then
    raise exception 'visit payment: the visit is not on site' using errcode = '22023';
  end if;
  -- #5161: the job's invoices before any note, in the order of change_order_approve_as: the final made below takes a note (t44), and a credit of
  -- the same moment holds its invoice and waits for that note
  perform 1 from public.invoices i where i.company_id = j.company_id and i.job_id = j.id order by i.id for update;
  if v_rest is not null then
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
      -- #5161: a draft sent just now took the refund not given back yet (t44, after the row was read): read again
      select * into inv from public.invoices where id = inv.id;
      v_amount := greatest(0, inv.total_cents - inv.paid_cents);
      -- #3131: the final paid in full — the oldest unpaid invoice of the job's approved change orders takes the payment
      -- (change_order_approve made it; the engine's visitParts the same). Locked after the job and the final.
      -- With the parts the phone names that invoice itself (#5089)
      if p_parts is null and v_amount = 0 and inv.status = 'sent' then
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
          -- #5161: born sent, it took the refund not given back yet (t44): what is left of it is due
          select * into inv from public.invoices where id = inv.id;
          v_amount := greatest(0, inv.total_cents - inv.paid_cents);
        exception when unique_violation then
          select * into inv from public.invoices
           where company_id = j.company_id and job_id = j.id and kind = 'final' and status <> 'void'
           for update;
          if inv.id is null then raise; end if;
          v_amount := greatest(0, inv.total_cents - inv.paid_cents);
        end;
      end if;
    end if;
    v_rest_inv := inv;

    -- деньги в руке мастера — то, что показал телефон (p_expected_cents; движок visitParts): меньше
    -- остатка — частичная оплата; больше (или остатка нет: офис закрыл счёт, пока мастер был без сети) — отказ: сервер не
    -- пишет другую сумму и не прячет лишнее (ревью #857 О1). Отказ — окончательный: у мастера в «Требует внимания»
    -- «Деньги в руке не записаны — передайте офису» (outboxRejected.ts), офис записывает оплату сам
    -- #5161: the office's record of money may take a credit's place, as on the invoice itself (tg_payment_not_above_balance); a tech's never
    if v_rest > v_amount + (case when app.is_staff(j.company_id) then coalesce(inv.credited_cents, 0) else 0 end) then
      raise exception 'visit payment: more in hand than due' using errcode = '22023';
    end if;
  end if;

  -- each part goes into its own invoice, in the order given; anything wrong with one — nothing is written (one transaction)
  for r in
    select x.payment_id, x.invoice_id, x.amount_cents
      from (select o, (w ->> 'payment_id')::uuid as payment_id, (w ->> 'invoice_id')::uuid as invoice_id, (w ->> 'amount_cents')::bigint as amount_cents
              from jsonb_array_elements(coalesce(p_parts, jsonb_build_array(jsonb_build_object('payment_id', p_payment_id, 'amount_cents', p_expected_cents)))) with ordinality q(w, o)) x
     order by x.o
  loop
    if r.invoice_id is null then
      inv := v_rest_inv;
    else
      -- a sent invoice of THIS job (a deposit, a stage, a change order's, a standalone one); the final is the rest, never named here
      select * into inv from public.invoices i
       where i.id = r.invoice_id and i.company_id = j.company_id and i.job_id = j.id and i.status = 'sent' and i.deleted_at is null
         and i.kind in ('deposit', 'progress', 'standalone')
       for update;
      if inv.id is null then
        raise exception 'visit payment: an invoice of the parts is not owed on this job' using errcode = '22023';
      end if;
      -- paid meanwhile (the office took the deposit): refused as a whole, as «more in hand than due»
      if r.amount_cents > inv.total_cents - inv.paid_cents then
        raise exception 'visit payment: more in hand than due' using errcode = '22023';
      end if;
    end if;
    insert into public.payments (id, company_id, invoice_id, customer_id, visit_id, method, method_label, amount_cents, status, idempotency_key, received_by)
    values (r.payment_id, j.company_id, inv.id, inv.customer_id, v.id, p_method, app.pay_method_label(p_method, p_method_label), r.amount_cents, 'succeeded', r.payment_id::text, v_uid);   -- the invoice's client (#857 С4)
    if r.payment_id = p_payment_id then v_main := inv; end if;
  end loop;
  if v.status = 'on_site' then
    update public.visits set status = 'completed' where id = v.id;
  end if;
  return jsonb_build_object('status', 'paid', 'invoice_id', v_main.id, 'payment_id', p_payment_id, 'amount_cents', p_expected_cents);
end;
$$;
revoke all on function public.record_visit_payment(uuid, uuid, uuid, text, date, bigint, text, jsonb) from public, anon;
grant execute on function public.record_visit_payment(uuid, uuid, uuid, text, date, bigint, text, jsonb) to authenticated;
