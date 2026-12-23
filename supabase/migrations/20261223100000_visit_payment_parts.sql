-- #5089, #5095: a payment on a visit takes everything the job owes, and the tech sees the true sum.
--
-- * public.visit_dues(company) — new, read only: what is to take on the jobs of the caller's visits. A tech reads no credit note and
--   no payment taken by others, so his phone counted «К оплате» wrong (a credit note — too little; the client's ACH on its way — a
--   second time). The server gives the ready sums: per sent invoice — its balance less the money on its way; per job without a
--   final — what is left to bill, net of the credit notes (below 0 — billed above the job, nothing to take). The notes and the payments themselves stay closed.
-- * public.record_visit_payment = 20261220140000 + p_parts (default null): [{payment_id, amount_cents, invoice_id?}] — one payment per
--   invoice, all or nothing; without invoice_id — the job's rest (the final, or a new one), as before. Without p_parts — the same
--   as before to the letter: an older app and its queue.
-- rule16: one more optional argument under the same name (the old signature is dropped in the same transaction, so a call by name still
--   finds exactly one function); a new function; nothing the phones use goes away.

create function public.visit_dues(p_company_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    -- as jobs_select lets a tech read a job: a live visit of his on it
    select j.id, j.company_id, j.contract_total_cents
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
      from mine m
     where not exists (select 1 from public.invoices f where f.company_id = m.company_id and f.job_id = m.id and f.kind = 'final'
                                                         and f.status = 'sent' and f.deleted_at is null)
  )
  select coalesce(jsonb_agg(jsonb_build_object('job_id', o.job_id, 'invoice_id', o.invoice_id, 'amount_cents', o.amount_cents)), '[]'::jsonb) from owed o;
$$;
revoke all on function public.visit_dues(uuid) from public, anon;
grant execute on function public.visit_dues(uuid) to authenticated;

drop function public.record_visit_payment(uuid, uuid, uuid, text, date, bigint, text);
create function public.record_visit_payment(p_visit_id uuid, p_invoice_id uuid, p_payment_id uuid, p_method text,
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
    if v_rest > v_amount then
      raise exception 'visit payment: more in hand than due (% > %)', v_rest, v_amount using errcode = '22023';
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
        raise exception 'visit payment: more in hand than due (% > %)', r.amount_cents, greatest(0, inv.total_cents - inv.paid_cents) using errcode = '22023';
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
