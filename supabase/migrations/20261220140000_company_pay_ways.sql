-- #4858 PR1 (К1, этап 0 — 7887217393 в #4858, «да» руководителя 20.12): the company's ways to be paid — Zelle, Venmo,
-- Cash App, PayPal, check, «Other» — in its settings, on the client's page and when a payment is recorded.
-- * payments.method (and refunds.method, which copies it) take 'venmo', 'cash_app', 'paypal' as well; a new column
--   payments.method_label keeps the company's own name of an «Other» way («Binance»): only with method = 'other', 1–40
--   characters, no control characters; immutable like the method (t42_payment_label_guard).
-- * record_visit_payment / record_estimate_deposit: the same bodies (20261117840000 / 20261117560000) + the new methods and
--   p_method_label default null (a new signature: the old one is dropped in the same statement batch so an older app's
--   call by name still resolves to exactly one function).
-- * companies.payment_settings.methods — the list [{id, kind, handle, label, on}] in the company's order; its shape is
--   checked (app.pay_ways_ok in a CHECK). The old keys zelle / check_payable_to stay (rule 16: old apps read them; the
--   new app writes them too, as a mirror — step 2 drops them after 1.0).
-- * public.portal_estimate = 20261117970000 + 'pay_ways': the switched-on ways of the company (kind, label, handle) for a
--   signed estimate only (its page shows the invoices; not for a cancelled job); a company without the list — from the
--   old keys (the same Zelle / «checks payable to» the invoice PDF and SMS already give the client). Text the client sees
--   has no control or invisible direction characters (U+200B–200F, 202A–202E, 2066–2069, FEFF) — security-check of PR1.
-- rule 16: everything added; the two functions re-created under the same names.

-- ---- 1. Methods -----------------------------------------------------------------------------------------------------
alter table public.payments drop constraint payments_method_check,
  add constraint payments_method_check
  check (method in ('card', 'ach', 'tap_to_pay', 'cash', 'check', 'zelle', 'venmo', 'cash_app', 'paypal', 'financing', 'other'));
alter table public.refunds drop constraint refunds_method_check,
  add constraint refunds_method_check
  check (method in ('card', 'ach', 'tap_to_pay', 'cash', 'check', 'zelle', 'venmo', 'cash_app', 'paypal', 'financing', 'other'));

alter table public.payments add column method_label text
  constraint payments_method_label_check
  check (method_label is null or (method = 'other' and char_length(method_label) <= 40 and char_length(btrim(method_label)) >= 1
                                   and method_label !~ '[[:cntrl:]\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]'));

-- the name of an «Other» way as the doors store it: trimmed, one line, ≤ 40; nothing for any other method
create function app.pay_method_label(p_method text, p_label text)
returns text language sql immutable set search_path = '' as $$
  select case when p_method = 'other'
              then nullif(btrim(left(btrim(regexp_replace(coalesce(p_label, ''), '[[:cntrl:]\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+', ' ', 'g')), 40)), '') end;
$$;
revoke all on function app.pay_method_label(text, text) from public, anon, authenticated;

create function app.tg_payment_label_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.method_label is distinct from old.method_label then
    raise exception 'payment % is immutable except status (use void/refund)', old.id using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function app.tg_payment_label_guard() from public, anon, authenticated;
create trigger t42_payment_label_guard before update on public.payments
  for each row execute function app.tg_payment_label_guard();

-- ---- 2. The company's list ------------------------------------------------------------------------------------------
-- [{id: text 1–40 unique, kind: zelle|venmo|cash_app|paypal|check|other, handle: text ≤ 120 | null, label: text 1–40 only
--   for other, on: boolean}], ≤ 12 ways, no other keys, no control characters
create function app.pay_ways_ok(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 12
     and not exists (
       select 1 from jsonb_array_elements(p) w
        where not (jsonb_typeof(w) = 'object'
                   and not exists (select 1 from jsonb_object_keys(w) k where k not in ('id', 'kind', 'handle', 'label', 'on'))
                   and coalesce(jsonb_typeof(w -> 'id'), '') = 'string' and char_length(w ->> 'id') between 1 and 40
                   and coalesce(w ->> 'kind', '') in ('zelle', 'venmo', 'cash_app', 'paypal', 'check', 'other')
                   and coalesce(jsonb_typeof(w -> 'on'), '') = 'boolean'
                   and (coalesce(jsonb_typeof(w -> 'handle'), 'null') = 'null'
                        or (jsonb_typeof(w -> 'handle') = 'string' and char_length(w ->> 'handle') <= 120
                            and (w ->> 'handle') !~ '[[:cntrl:]\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]'))
                   and case when w ->> 'kind' = 'other'
                            then coalesce(jsonb_typeof(w -> 'label'), '') = 'string'
                                 and char_length(w ->> 'label') <= 40 and char_length(btrim(w ->> 'label')) >= 1
                                 and (w ->> 'label') !~ '[[:cntrl:]\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]'
                            else coalesce(jsonb_typeof(w -> 'label'), 'null') = 'null' end))
     and (select count(distinct w ->> 'id') from jsonb_array_elements(p) w) = jsonb_array_length(p);
$$;
-- in a CHECK: every role that writes companies needs EXECUTE (CHECKS §9 №47)
revoke all on function app.pay_ways_ok(jsonb) from public, anon;
grant execute on function app.pay_ways_ok(jsonb) to authenticated, service_role;

alter table public.companies add constraint companies_pay_ways_check
  check (payment_settings is null or jsonb_typeof(payment_settings) <> 'object' or not (payment_settings ? 'methods')
         or app.pay_ways_ok(payment_settings -> 'methods'));

-- a text the client sees: no control or invisible direction characters, one line, trimmed, cut; empty → null
create function app.pay_text(p text, n int)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:]\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+', ' ', 'g')), n)), '');
$$;
revoke all on function app.pay_text(text, int) from public, anon, authenticated;

-- what the client sees: the switched-on ways, in order — kind, label (Other), handle; never the id. A company without the
-- list (before the new app saved it) — from the old keys: Zelle, then the check.
create function app.pay_ways_public(s jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(s) = 'object' and jsonb_typeof(s -> 'methods') = 'array' then
      coalesce((select jsonb_agg(jsonb_build_object('kind', w ->> 'kind', 'label', app.pay_text(w ->> 'label', 40), 'handle', app.pay_text(w ->> 'handle', 120))
                                 order by o)
                  from jsonb_array_elements(s -> 'methods') with ordinality x(w, o)
                 where w -> 'on' = 'true'::jsonb
                   and (w ->> 'kind' = 'other' or app.pay_text(w ->> 'handle', 120) is not null)), '[]'::jsonb)
    when jsonb_typeof(s) = 'object' then
      (select coalesce(jsonb_agg(x.w order by x.o), '[]'::jsonb)
         from (values (1, case when app.pay_text(s ->> 'zelle', 120) is not null
                               then jsonb_build_object('kind', 'zelle', 'label', null, 'handle', app.pay_text(s ->> 'zelle', 120)) end),
                      (2, case when app.pay_text(s ->> 'check_payable_to', 120) is not null
                               then jsonb_build_object('kind', 'check', 'label', null, 'handle', app.pay_text(s ->> 'check_payable_to', 120)) end)) x(o, w)
        where x.w is not null)
    else '[]'::jsonb end;
$$;
revoke all on function app.pay_ways_public(jsonb) from public, anon, authenticated;

-- ---- 3. The doors that record a payment ------------------------------------------------------------------------------
drop function public.record_visit_payment(uuid, uuid, uuid, text, date, bigint);
create function public.record_visit_payment(p_visit_id uuid, p_invoice_id uuid, p_payment_id uuid, p_method text,
                                                       p_due_date date default null, p_expected_cents bigint default null,
                                                       p_method_label text default null)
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
  if p_method is null or p_method not in ('cash', 'check', 'zelle', 'venmo', 'cash_app', 'paypal', 'financing', 'other', 'card', 'ach') then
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
  insert into public.payments (id, company_id, invoice_id, customer_id, visit_id, method, method_label, amount_cents, status, idempotency_key, received_by)
  values (p_payment_id, j.company_id, inv.id, inv.customer_id, v.id, p_method, app.pay_method_label(p_method, p_method_label), v_amount, 'succeeded', p_payment_id::text, v_uid);   -- the invoice's client (#857 С4)
  if v.status = 'on_site' then
    update public.visits set status = 'completed' where id = v.id;
  end if;
  return jsonb_build_object('status', 'paid', 'invoice_id', inv.id, 'payment_id', p_payment_id, 'amount_cents', v_amount);
end;
$$;
revoke all on function public.record_visit_payment(uuid, uuid, uuid, text, date, bigint, text) from public, anon;
grant execute on function public.record_visit_payment(uuid, uuid, uuid, text, date, bigint, text) to authenticated;

drop function public.record_estimate_deposit(uuid, uuid, text);
create function public.record_estimate_deposit(p_estimate_id uuid, p_payment_id uuid, p_method text, p_method_label text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  e public.estimates;
  v_job uuid;
  i public.invoices;
  p public.payments;
begin
  -- rights first, one answer for «not found» and «not yours»
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null;
  if e.id is null or v_me is null or not app.has_role(e.company_id, array['owner', 'admin', 'office', 'sales'])
     or (app.has_role(e.company_id, array['sales']) and not app.sales_deal_estimate(e.id)) then   -- #2075: sales — his deal only
    raise exception 'only the office takes a deposit' using errcode = '42501';
  end if;
  if p_payment_id is null then
    raise exception 'a payment needs its id' using errcode = '22023';
  end if;
  -- offline replay: the same payment again is the same payment — only a payment of THIS company on the deposit invoice of
  -- THIS estimate counts; an id taken elsewhere is refused (22023), never a silent «done», never a hint about another company
  select * into p from public.payments where company_id = e.company_id and (id = p_payment_id or idempotency_key = p_payment_id::text) limit 1;
  if p.id is not null then
    if not exists (select 1 from public.invoices i2 join public.jobs j2 on j2.id = i2.job_id
                    where i2.id = p.invoice_id and i2.kind = 'deposit' and j2.estimate_id = e.id) then
      raise exception 'this payment id is taken' using errcode = '22023';
    end if;
    return jsonb_build_object('payment_id', p.id, 'invoice_id', p.invoice_id, 'repeat', true, 'already_paid', false);
  end if;
  if exists (select 1 from public.payments where id = p_payment_id or idempotency_key = p_payment_id::text) then
    raise exception 'this payment id is taken' using errcode = '22023';   -- the same answer as above: nothing about whose
  end if;
  if p_method is null or p_method not in ('card', 'cash', 'check', 'zelle', 'venmo', 'cash_app', 'paypal', 'ach', 'other') then
    raise exception 'unknown payment method' using errcode = '22023';
  end if;

  select id into v_job from public.jobs where estimate_id = e.id and deleted_at is null;
  if v_job is null then
    -- the signature makes the job, and its op is ahead in the same queue (the queue goes strictly in order): no job here
    -- means the signature never got through or the estimate was approved the old way: waiting will not make the job. A
    -- «later» (transient) is never dropped, so it would hold the whole queue forever; a refusal is counted (MAX_TRIES) and
    -- then dropped, the phone reloads the truth and the estimate shows its deposit as due again (review of #247)
    raise exception 'the deposit was not recorded: the estimate is not signed on the server' using errcode = 'P0001';
  end if;
  select * into i from public.invoices
   where job_id = v_job and kind = 'deposit' and status <> 'void' order by created_at limit 1 for update;
  if i.id is null then
    raise exception 'no deposit is due on this estimate' using errcode = '22023';
  end if;
  -- not the office (sales, 17 / T73): only the deposit the signature made — the estimate approved, the invoice of its
  -- signed version (the client's last approval — security-check of #1061 С-1), for exactly the deposit the client signed. A deposit invoice sales put in themselves, or of any other
  -- sum, is refused (security-check of #1061 В-1: an own «deposit» of $99 999 was paid by this function)
  if not app.has_role(e.company_id, array['owner', 'admin', 'office'])
     and (e.status <> 'approved'
          or not exists (
               select 1 from (
                 select x.version_id, (x.selection ->> 'deposit')::bigint as dep from public.estimate_approvals x
                  where x.estimate_id = e.id and x.party = 'customer' and x.decision = 'approved'
                  order by x.signed_at desc limit 1) a
                where a.version_id = i.source_estimate_version_id and a.dep = i.total_cents)) then
    raise exception 'only the office takes this deposit' using errcode = '42501';
  end if;
  -- a payment of this invoice still on its way (the client's ACH on /p/): the balance is not lowered until it lands — a
  -- payment now would pay the deposit twice (code review of #1061 Б1); the phone shows it as on its way
  if exists (select 1 from public.payments where invoice_id = i.id and status = 'pending') then
    raise exception 'a payment of this deposit is on its way' using errcode = '22023';
  end if;
  if i.balance_cents <= 0 then
    -- paid already (the client on the page, another phone): no second payment
    -- already_paid: the phone's own payment of this op is not on the server (the store drops it on refresh)
    return jsonb_build_object('payment_id', null, 'invoice_id', i.id, 'repeat', false, 'already_paid', true);
  end if;

  insert into public.payments (id, company_id, invoice_id, customer_id, method, method_label, amount_cents, status, idempotency_key, received_by)
  values (p_payment_id, i.company_id, i.id, i.customer_id, p_method, app.pay_method_label(p_method, p_method_label), i.balance_cents, 'succeeded', p_payment_id::text, v_me);   -- the invoice's client
  return jsonb_build_object('payment_id', p_payment_id, 'invoice_id', i.id, 'repeat', false, 'already_paid', false);
end;
$$;
revoke all on function public.record_estimate_deposit(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.record_estimate_deposit(uuid, uuid, text, text) to authenticated;

-- ---- 4. The client's page ---------------------------------------------------------------------------------------------
create or replace function public.portal_estimate(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  r jsonb;
  v_id uuid;
  v_company uuid;
begin
  r := app.portal_estimate_base(p_token);
  if r is null then
    return null;
  end if;
  select id, company_id into v_id, v_company from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if r ->> 'status' = 'closed' then
    return r || jsonb_build_object('doc_language', app.estimate_doc_language(v_id));
  end if;
  -- #1304: the company's default Terms by language — the page shows them only for an estimate without its own
  -- (features/estimateTerms termsForClient: the client's language → en → the old single text)
  -- a signed estimate without its own Terms (made before #1304) keeps what it showed then — the old single text
  -- (company.terms), never a newer default in another language (security-check of #1304)
  if r ? 'doc' and coalesce(r ->> 'status', '') not in ('approved', 'awaiting_countersign') and coalesce(jsonb_typeof(r -> 'approval'), 'null') = 'null' then
    r := jsonb_set(r, '{company,terms_by_lang}',
           coalesce((select app.estimate_terms_by_lang(co.estimate_settings) from public.companies co where co.id = v_company), '{}'::jsonb));
  end if;
  return r || jsonb_build_object(
    'doc_language', app.estimate_doc_language(v_id),
    'simulated_pay', app.company_simulates_payments(v_company),
    -- the company's Stripe account takes charges; the page then shows the real Payment Element
    'online_pay', exists (select 1 from public.stripe_accounts s where s.company_id = v_company and s.charges_enabled)
                  and exists (select 1 from public.estimates e where e.id = v_id and app.estimate_link_open(e)),
    -- ACH on its way per invoice of this estimate: not money yet, but the client must not pay it twice
    'pending', coalesce((select jsonb_object_agg(x.invoice_id, x.cents)
                           from (select p.invoice_id, sum(p.amount_cents) as cents
                                   from public.payments p join public.invoices i on i.id = p.invoice_id
                                   join public.jobs j on j.id = i.job_id
                                  where j.estimate_id = v_id and p.status = 'pending' and p.deleted_at is null
                                    and i.deleted_at is null and i.status = 'sent'
                                  group by p.invoice_id) x), '{}'::jsonb),
    -- #3131 В3б-2c: the contract in parts — the approved change orders of the estimate's job, oldest first, and the job's
    -- contract (the estimate's part = contract − their sum, as the phone's contractParts). Only what the client agreed to
    -- and may see: number, №, when and how it was agreed, its amount — no costs, no signer, no draft / sent / declined ones.
    -- A deleted or cancelled job shows neither (the change order's own page says «link no longer valid» then, 930000).
    'contract_total', (select j.contract_total_cents from public.jobs j
                        where j.estimate_id = v_id and j.deleted_at is null and j.status <> 'cancelled'),
    'change_orders', coalesce((select jsonb_agg(jsonb_build_object('seq', c.seq, 'number', c.number, 'method', c.approval_method,
                                                                    'approved_at', c.approved_at, 'cents', c.amount_cents)
                                                 order by c.seq)
                                 from public.change_orders c join public.jobs j on j.id = c.job_id
                                where j.estimate_id = v_id and j.deleted_at is null and j.status <> 'cancelled'
                                  and c.status = 'approved' and c.deleted_at is null), '[]'::jsonb),
    -- #4858: how the client may pay the invoices of a signed estimate — the company's switched-on ways (no ids)
    -- (a cancelled job's page shows no invoices — and no ways, as contract_total)
    'pay_ways', case when r ->> 'status' in ('approved', 'awaiting_countersign')
                          and not exists (select 1 from public.jobs j where j.estimate_id = v_id and j.deleted_at is null and j.status = 'cancelled')
                     then (select app.pay_ways_public(co.payment_settings) from public.companies co where co.id = v_company)
                end);
end;
$$;
