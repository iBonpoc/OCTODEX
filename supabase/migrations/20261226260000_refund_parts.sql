-- #5161 part 3 (spec 82 §15.9а): the money of a reduced order given back in parts, and what the client's pages know of it.
-- 1. credit_notes.refund_sent_cents: of refunded_cents — what went by Stripe to the card or the bank account. The rest was handed over (cash,
--    a check, …: the office's own record). Stripe never tells that the money has arrived, so the app says «sent», not «returned».
--    credit_notes.pay_back: the office gives the rest back as money. Its door is credit_note_pay_back; a refund that did not go through sets
--    it; only the office takes it off (here or by choosing «to the next invoice»). Nothing else reads it yet (part 4 does).
-- 2. portal_change_order: the same of its own note, and what became of the notes of the job's other change orders.
--    portal_estimate: Σ the job's credit notes (#5139).
-- 3. An invoice a change order makes for itself is titled «Change order #N», as everywhere since #5310. The titles already sent stay.
-- 4. An invoice's refusal in words.
-- No sum and no right that exists changes. The bodies are the last ones, the changes are marked #5161.
-- rule16: columns with a default and new keys of the answers; older phones and pages read as before

-- first of all: no refund changes while the notes are filled in, else one that changes right now could be missed. The order is that of
-- t45_credit_refund (the refund, then the note). A refund that has read the note and not written itself yet may meet the change of the
-- table: Postgres then rolls one of the two back whole. Five seconds at most, then the release is run again
set local lock_timeout = '5s';
do $$ begin lock table public.refunds in share row exclusive mode; end $$;

alter table public.credit_notes add column refund_sent_cents bigint not null default 0;
alter table public.credit_notes add constraint credit_notes_refund_sent_check
  check (refund_sent_cents >= 0 and refund_sent_cents <= refunded_cents);
alter table public.credit_notes add column pay_back boolean not null default false;
alter table public.credit_notes add constraint credit_notes_one_choice_check check (not (auto_credit and pay_back));

-- ---- 1. The note's sums, the office's choice --------------------------------------------------------------------------
create or replace function app.credit_note_sync(p_cn uuid)
returns public.credit_notes language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; v_ref bigint; v_app bigint; v_sent bigint;
begin
  -- #5161: the note first, then its refunds and credits are counted: two changes of one moment by payments of two invoices (each holds its
  -- own invoice only) no longer write a sum counted before the other. «no key»: a refund being written holds the note's key already
  perform 1 from public.credit_notes where id = p_cn for no key update;
  -- #5161: v_sent — the ones that went by Stripe
  select coalesce(sum(r.amount_cents), 0), coalesce(sum(r.amount_cents) filter (where app.refund_is_stripe(p)), 0)
    into v_ref, v_sent
    from public.refunds r join public.payments p on p.id = r.payment_id
   where r.credit_note_id = p_cn and r.status in ('pending', 'succeeded');
  select coalesce(sum(a.amount_cents), 0) into v_app from public.credit_applications a
   where a.credit_note_id = p_cn and a.voided_at is null;
  update public.credit_notes
     set refunded_cents = v_ref, applied_cents = v_app, refund_sent_cents = v_sent,
         status = case when amount_cents - v_ref - v_app > 0 then 'open' else 'closed' end,
         updated_at = now(), row_version = row_version + 1
   where id = p_cn and (refunded_cents, applied_cents, refund_sent_cents) is distinct from (v_ref, v_app, v_sent)
  returning * into n;
  if n.id is null then select * into n from public.credit_notes where id = p_cn; end if;
  return n;
end;
$$;
revoke all on function app.credit_note_sync(uuid) from public, anon, authenticated;

create or replace function app.credit_note_json(n public.credit_notes)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'number', n.number, 'job_id', n.job_id, 'customer_id', n.customer_id,
                            'amount_cents', n.amount_cents, 'tax_cents', n.tax_cents, 'refunded_cents', n.refunded_cents,
                            'applied_cents', n.applied_cents, 'remaining_cents', n.amount_cents - n.refunded_cents - n.applied_cents,
                            'refund_sent_cents', n.refund_sent_cents, 'pay_back', n.pay_back,   -- #5161
                            'auto_credit', n.auto_credit, 'status', n.status);
$$;
revoke all on function app.credit_note_json(public.credit_notes) from public, anon, authenticated;

create or replace function app.tg_credit_refund()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.credit_note_id is null then return null; end if;
  -- one order of locks: the payment's invoice, then the note (security-check Ж-г)
  perform 1 from public.invoices i where i.id = (select p.invoice_id from public.payments p where p.id = new.payment_id) for update;
  perform app.credit_note_sync(new.credit_note_id);
  -- the office: «Возврат CN-… не прошёл — вернуть чеком или зачесть» (С19.k; wave 3)
  if tg_op = 'UPDATE' and new.status in ('failed', 'canceled') and old.status not in ('failed', 'canceled') then
    -- #5161: this money was meant to go back as money — it still is, until the office chooses again:
    -- «to the next invoice» is off, or the next invoice would take what the client was told is sent to him
    update public.credit_notes set pay_back = true, auto_credit = false, updated_at = now(), row_version = row_version + 1
     where id = new.credit_note_id and not pay_back;
    perform app.credit_note_notice((select x from public.credit_notes x where x.id = new.credit_note_id), 'credit_note.refund_failed',
                                   new.amount_cents, null);
  end if;
  return null;
end;
$$;
revoke all on function app.tg_credit_refund() from public, anon, authenticated;

create or replace function public.credit_note_auto(p_credit_note_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  n      public.credit_notes;
  v_sum  bigint := 0;
begin
  select * into n from public.credit_notes where id = p_credit_note_id;
  if n.id is null or v_user is null or not app.has_role(n.company_id, array['owner', 'admin', 'office'])
     or exists (select 1 from public.companies c where c.id = n.company_id and c.closed_at is not null) then
    raise exception 'credit note: no such credit note' using errcode = '42501';
  end if;
  if p_on is null then raise exception 'credit note: on or off' using errcode = '22023'; end if;
  if p_on and n.status <> 'open' then
    raise exception 'credit_note_closed' using errcode = 'check_violation';
  end if;
  -- the credits first (they lock the invoices, then the note), the switch after
  if p_on then v_sum := app.credit_note_autoapply(n.id); end if;
  -- #5161: «to the next invoice» takes «give it back as money» off — the office's other choice
  update public.credit_notes set auto_credit = p_on, pay_back = pay_back and not p_on, updated_at = now(), row_version = row_version + 1
   where id = n.id and (auto_credit is distinct from p_on or (p_on and pay_back));
  -- the client: «Будет зачтено в следующий счёт» (or what it took now) — once: a second «on» that changed nothing writes none
  -- (security-check Ж1)
  if p_on and (found or v_sum > 0) then perform app.credit_note_mail(n.id, v_user); end if;
  select * into n from public.credit_notes where id = n.id;
  return jsonb_build_object('applied_cents', v_sum, 'credit_note', app.credit_note_json(n));
end;
$$;
revoke all on function public.credit_note_auto(uuid, boolean) from public, anon;
grant execute on function public.credit_note_auto(uuid, boolean) to authenticated;

-- «Give it back as money»: on — the rest waits for a refund (and «to the next invoice» is off); off — it waits for the choice again.
-- Owner/admin/office, as credit_note_auto. A mark only: no money moves, the client gets no letter.
create or replace function public.credit_note_pay_back(p_credit_note_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes;
begin
  select * into n from public.credit_notes where id = p_credit_note_id;
  if n.id is null or auth.uid() is null or not app.has_role(n.company_id, array['owner', 'admin', 'office'])
     or exists (select 1 from public.companies c where c.id = n.company_id and c.closed_at is not null) then
    raise exception 'credit note: no such credit note' using errcode = '42501';
  end if;
  if p_on is null then raise exception 'credit note: on or off' using errcode = '22023'; end if;
  select * into n from public.credit_notes where id = p_credit_note_id for update;   -- only once the person may
  if p_on and n.status <> 'open' then
    raise exception 'credit_note_closed' using errcode = 'check_violation';
  end if;
  update public.credit_notes set pay_back = p_on, auto_credit = auto_credit and not p_on, updated_at = now(), row_version = row_version + 1
   where id = n.id and (pay_back is distinct from p_on or (p_on and auto_credit));
  select * into n from public.credit_notes where id = n.id;
  return jsonb_build_object('credit_note', app.credit_note_json(n));
end;
$$;
revoke all on function public.credit_note_pay_back(uuid, boolean) from public, anon;
grant execute on function public.credit_note_pay_back(uuid, boolean) to authenticated;

-- the notes with a refund already sent by Stripe
select app.credit_note_sync(n.id) from public.credit_notes n
 where exists (select 1 from public.refunds r join public.payments p on p.id = r.payment_id
                where r.credit_note_id = n.id and r.company_id = n.company_id and r.status in ('pending', 'succeeded') and app.refund_is_stripe(p));
-- the notes whose last refund did not go through
update public.credit_notes n set pay_back = true, updated_at = now(), row_version = row_version + 1
 where n.status = 'open' and not n.auto_credit   -- «to the next invoice» chosen already: it stands
   and (select r.status from public.refunds r where r.credit_note_id = n.id and r.company_id = n.company_id
         order by r.created_at desc, r.id desc limit 1) in ('failed', 'canceled');

-- ---- 2. The client's pages ----------------------------------------------------------------------------------------------
-- of a note: what went to an invoice outside its own job's sum (a standalone one, another job's) — as the app's moneyBack counts
create or replace function app.credit_note_out_cents(p_cn uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(a.amount_cents), 0)::bigint
    from public.credit_applications a
    join public.credit_notes n on n.id = a.credit_note_id
    join public.invoices i on i.id = a.invoice_id
   where a.credit_note_id = p_cn and a.voided_at is null
     and not (i.job_id is not distinct from n.job_id and i.kind in ('deposit', 'progress', 'final') and i.status <> 'void' and i.deleted_at is null);
$$;
revoke all on function app.credit_note_out_cents(uuid) from public, anon, authenticated;

create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text; inv public.invoices; v_inv jsonb;
        v_note public.credit_notes; v_cn jsonb;
        v_job jsonb; v_was jsonb;
begin
  if p_token is null or char_length(p_token) not between 20 and 128 then return null; end if;
  select * into t from app.change_order_of_token(p_token);
  if t.co_id is null then return null; end if;
  select * into co from public.change_orders where id = t.co_id;
  select * into c from public.companies where id = co.company_id;
  select * into j from public.jobs where id = co.job_id;
  -- the client's language (rule 7), as it was when this change order was answered, else first sent (#5062)
  v_lang := app.doc_language(co.company_id, (select cu.id from public.customers cu where cu.id = j.customer_id and cu.deleted_at is null), null,
                             coalesce(co.approved_at, co.declined_at, (select min(k.created_at) from app.change_order_tokens k where k.change_order_id = co.id)));
  if c.closed_at is not null then
    return jsonb_build_object('status', 'closed', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name)));
  end if;
  -- an ended link, a deleted change order, a cancelled or deleted job: nothing of the document (security-check п.4);
  -- a closed job: a change order still waiting for the client (sent) is no longer open to sign or decline (#3736)
  if t.revoked or co.deleted_at is not null or j.deleted_at is not null or j.status = 'cancelled'
     or (j.status = 'closed' and co.status = 'sent') then
    return jsonb_build_object('status', 'revoked', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
  end if;
  select e.number into v_est from public.estimates e where e.id = j.estimate_id;
  -- #3866 (spec 82 §14.3 Ф4, Ф5): the change order's own new invoice (not the final it grew) — what the page prints of it
  -- and, while it is owed, the estimate's live link where the client pays it (stripe_pay_open takes the estimate's token);
  -- a void, deleted or paid one — no link
  if co.status = 'approved' and co.billed_invoice_id is not null then
    select * into inv from public.invoices i
     where i.id = co.billed_invoice_id and i.company_id = co.company_id and i.kind = 'progress'
       and i.status = 'sent' and i.deleted_at is null;
    if inv.id is not null then
      v_inv := jsonb_build_object('title', inv.title, 'total_cents', inv.total_cents, 'due_date', inv.due_date,
                                  'paid', inv.paid_cents >= inv.total_cents,
                                  -- the estimate's page only while its own link is open (not deleted, not revoked or past
                                  -- «valid until»: stripe_pay_open checks the same) and it is this client's (security-check)
                                  'pay_token', case when inv.paid_cents < inv.total_cents
                                                     and exists (select 1 from public.estimates e
                                                                  where e.id = j.estimate_id and e.company_id = co.company_id
                                                                    and e.customer_id = j.customer_id and e.deleted_at is null
                                                                    and app.estimate_link_open(e))
                                                    then app.estimate_current_token(j.estimate_id) end);
    end if;
  end if;
  -- #3867 (spec 82 §15.7): the credit note of this change order — «Вам причитается $X», then what became of it: refunded,
  -- credited (to which invoices of this client), «в следующий счёт». Never a payment's details beyond its kind.
  if co.status = 'approved' then
    select * into v_note from public.credit_notes x where x.change_order_id = co.id and x.company_id = co.company_id;
    if v_note.id is not null then
      v_cn := jsonb_build_object('number', v_note.number, 'amount_cents', v_note.amount_cents, 'tax_cents', v_note.tax_cents,
                                 'refunded_cents', v_note.refunded_cents, 'applied_cents', v_note.applied_cents,
                                 -- #5161: of the refund — sent by Stripe; of the credit — to an invoice outside this job's sum; given back as money
                                 'refund_sent_cents', v_note.refund_sent_cents, 'applied_out_cents', app.credit_note_out_cents(v_note.id),
                                 'pay_back', v_note.pay_back,
                                 'remaining_cents', v_note.amount_cents - v_note.refunded_cents - v_note.applied_cents, 'auto_credit', v_note.auto_credit,
                                 'applied_to', coalesce((select jsonb_agg(distinct i.number) from public.credit_applications a
                                                           join public.invoices i on i.id = a.invoice_id
                                                          where a.credit_note_id = v_note.id and a.voided_at is null and i.number is not null), '[]'::jsonb));
    end if;
  end if;
  -- #5161: what became of the notes of the job's OTHER change orders — sums only, no number or id of a note
  select jsonb_build_object(
           'credit_notes_refunded_cents', coalesce(sum(n.refunded_cents), 0),
           'credit_notes_sent_cents', coalesce(sum(n.refund_sent_cents), 0),
           'credit_notes_applied_cents', coalesce(sum(n.applied_cents), 0),
           'credit_notes_applied_out_cents', coalesce(sum(app.credit_note_out_cents(n.id)), 0),
           -- «to the next invoice» is chosen for all of what is left
           'credit_notes_left_next', coalesce(bool_and(n.auto_credit) filter (where n.status = 'open'), false),
           -- … or to give all of it back as money
           'credit_notes_left_pay_back', coalesce(bool_and(n.pay_back) filter (where n.status = 'open'), false))
    into v_was
    from public.credit_notes n join public.change_orders x on x.id = n.change_order_id and x.company_id = n.company_id
   where x.job_id = j.id and n.company_id = co.company_id and x.id <> co.id and x.status = 'approved' and x.deleted_at is null;
  -- #4918 PR В (CA B&P §7159): the contract as this change order changes it — the job's contract today, its approved change
  -- orders, the contract's invoices (the payment schedule) and the credit notes of the earlier change orders. Amounts only:
  -- never a cost, a markup, a note of the office or an id; a draft invoice has no number yet (null).
  v_job := jsonb_build_object(
    'contract_total_cents', j.contract_total_cents,
    -- the company's day (as the approval counts «overdue»): the page never takes the browser's day
    'company_today', (now() at time zone coalesce(c.timezone, 'UTC'))::date,
    'this_seq', co.seq,
    'change_orders', coalesce((select jsonb_agg(jsonb_build_object('seq', x.seq, 'number', x.number, 'cents', x.amount_cents,
                                                                    'approved_at', x.approved_at) order by x.seq)
                                 from public.change_orders x
                                where x.job_id = j.id and x.company_id = co.company_id and x.status = 'approved' and x.deleted_at is null), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object(
                                   'number', case when i.status = 'sent' then nullif(i.number, '') end,
                                   'kind', i.kind, 'total_cents', i.total_cents, 'paid_cents', i.paid_cents,
                                   'credited_cents', i.credited_cents, 'due_date', i.due_date,
                                   'paid_at', case when i.paid_cents >= i.total_cents and i.total_cents > 0
                                                   then greatest(
                                                     (select max(p.received_at) from public.payments p
                                                       where p.invoice_id = i.id and p.company_id = i.company_id
                                                         and p.status in ('succeeded', 'partially_refunded', 'refunded') and p.deleted_at is null),
                                                     (select max(a.created_at) from public.credit_applications a
                                                       where a.invoice_id = i.id and a.company_id = i.company_id and a.voided_at is null)) end,
                                   'sent', i.status = 'sent',
                                   -- what is on its way (an ACH not settled yet): the page holds and credits by the sum
                                   'pending_cents', coalesce((select sum(p.amount_cents) from public.payments p
                                                               where p.invoice_id = i.id and p.company_id = i.company_id
                                                                 and p.status = 'pending' and p.deleted_at is null), 0))
                                 order by i.sent_at nulls last, i.created_at, i.id)
                            from public.invoices i
                           where i.job_id = j.id and i.company_id = co.company_id and i.kind in ('deposit', 'progress', 'final')
                             and i.status <> 'void' and i.deleted_at is null), '[]'::jsonb),
    -- the credit notes of the job's OTHER change orders (this one's own is credit_note above) — as the app's payWay counts
    'credit_notes_cents', coalesce((select sum(n.amount_cents) from public.credit_notes n
                                      join public.change_orders x on x.id = n.change_order_id and x.company_id = n.company_id
                                     where x.job_id = j.id and n.company_id = co.company_id and x.id <> co.id
                                       and x.status = 'approved' and x.deleted_at is null), 0),
    -- this change order's own invoice («a separate invoice INV-…»): its number while it stands (not void, not deleted)
    'billed_separately', co.status = 'approved' and exists (select 1 from public.invoices b
                               where b.id = co.billed_invoice_id and b.company_id = co.company_id and b.kind <> 'final'),
    'billed_invoice_number', (select nullif(b.number, '') from public.invoices b
                               where b.id = co.billed_invoice_id and b.company_id = co.company_id
                                 and b.status <> 'void' and b.deleted_at is null)) || v_was;
  return jsonb_build_object(
    'credit_note', v_cn,
    'status', co.status, 'number', co.number, 'reason', nullif(btrim(app.co_text_clean(co.reason, true)), ''),
    -- only what the page prints, by a list (never a cost, a markup or a note of the office, whatever the phone wrote)
    'lines', coalesce((select jsonb_agg((select coalesce(jsonb_object_agg(e.key, case
                                            -- #3785: a row saved before the checks (20261117950000, 960000) is printed clean
                                            when jsonb_typeof(e.value) = 'string' and e.key in ('name', 'unit')
                                              then to_jsonb(btrim(app.co_text_clean(e.value #>> '{}', false)))
                                            when jsonb_typeof(e.value) = 'string' and e.key = 'description'
                                              then to_jsonb(app.co_text_clean(e.value #>> '{}', true))
                                            else e.value end), '{}'::jsonb) from jsonb_each(l) e
                                          where e.key in ('id', 'name', 'description', 'quantity', 'unit', 'unitPriceCents', 'taxable'))
                                        order by n)
                         from jsonb_array_elements(case when jsonb_typeof(co.doc -> 'lines') = 'array' then co.doc -> 'lines' else '[]'::jsonb end)
                              with ordinality x(l, n)), '[]'::jsonb),
    'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents,
    'estimate_number', v_est, 'job_title', j.title, 'doc_language', v_lang,
    'approved_at', co.approved_at, 'declined_at', co.declined_at,
    -- how it was approved (manual — the office by word; on_site — at the job; portal — on this page) and whether the client
    -- has signed (on_site / portal, or a signature added after the office's «yes»): never the signature or the name (#3797)
    'approval_method', case when co.status = 'approved' then co.approval_method end,
    'signed', co.status = 'approved' and exists (select 1 from public.change_order_approvals a
                                                 where a.change_order_id = co.id and a.company_id = co.company_id and a.decision = 'approved' and a.signature_svg is not null),
    'invoice', v_inv,
    'job_total', v_job,
    'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;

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
    -- #5139, #5161: the job's credit notes, one sum: the invoices bill that much again, the page says so under the job's sum. Only for a
    -- signed estimate, of a job that is not cancelled or deleted (as contract_total); no number, id or state of a note
    'credit_notes_total', case when r ->> 'status' in ('approved', 'awaiting_countersign')
                               then (select sum(n.amount_cents)::bigint from public.credit_notes n join public.jobs j on j.id = n.job_id
                                      where j.estimate_id = v_id and n.company_id = v_company and j.deleted_at is null and j.status <> 'cancelled') end,
    -- #4858: how the client may pay the invoices of a signed estimate — the company's switched-on ways (no ids)
    -- (a cancelled job's page shows no invoices — and no ways, as contract_total)
    'pay_ways', case when r ->> 'status' in ('approved', 'awaiting_countersign')
                          and not exists (select 1 from public.jobs j where j.estimate_id = v_id and j.deleted_at is null and j.status = 'cancelled')
                     then (select app.pay_ways_public(co.payment_settings) from public.companies co where co.id = v_company)
                end);
end;
$$;
revoke all on function public.portal_estimate(text) from public, anon, authenticated;
grant execute on function public.portal_estimate(text) to anon, authenticated;

-- ---- 3. The title of a change order's own invoice -----------------------------------------------------------------------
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
  v_due_days integer;
  v_lang text;
  v_est text;
  v_title text;
  v_email text;
  v_mail text;
  v_touched boolean;
  v_signer text;
  v_headers jsonb;
  v_ip inet;
  v_ua text;
  -- #3867 (spec 82 §15.5): the credit note of a minus beyond what is left to bill and unpaid on the final
  cn public.credit_notes;
  v_credit bigint := 0;
  v_cn_tax bigint := 0;
  v_left bigint;
  v_take bigint;
  r record;
  v_fin_old_total bigint;
  v_fin_old_tax bigint;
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
                                'invoice_id', co.billed_invoice_id, 'signature_added', true)
                              || app.credit_note_of_change_order(co.id, not p_portal and app.is_staff(co.company_id));
    end if;
    return jsonb_build_object('status', 'replay', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                              'invoice_id', co.billed_invoice_id,
                              'already_signed', p_method in ('on_site', 'portal'))
                              || app.credit_note_of_change_order(co.id, not p_portal and app.is_staff(co.company_id));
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
  -- #3867: a payment on its way (ACH) of the final holds the floor too — its money, if it comes, is the credit note's
  select coalesce(sum(case when i.kind = 'final'
                           then least(i.paid_cents + coalesce((select sum(p.amount_cents) from public.payments p
                                                                where p.invoice_id = i.id and p.status = 'pending'), 0), i.total_cents)
                           else i.total_cents end), 0)
    into v_floor
    from public.invoices i
   where i.company_id = j.company_id and i.job_id = j.id and i.kind in ('deposit', 'progress', 'final')
     and i.status = 'sent' and i.deleted_at is null;
  -- #3867 (spec 82 §15.5): below what is billed is no longer refused — the rest R is a credit note (step 3); only a minus
  -- larger than the whole job is (the old code: old builds know it, rule 16)
  if v_next < 0 then
    raise exception 'change order: the job''s sum would be below what is billed' using errcode = '22023', hint = 'change_order_below_billed';
  end if;
  -- the job's earlier credit notes already took the contract below what is billed by their sum: only this minus is credited
  v_credit := greatest(0, v_floor - coalesce((select sum(n.amount_cents) from public.credit_notes n
                                               where n.company_id = j.company_id and n.job_id = j.id), 0) - v_next);

  -- 5) the final's total (spec 82 §14.3, #3865): it grows only when the client has seen it and paid nothing on it, nothing is
  --    on its way and it is not overdue (Ф3), or it is a draft (Ф6); a final paid in part, with a payment on its way,
  --    overdue (Ф4) or paid in full (Ф5) is never grown — a new invoice of the change order; a negative one takes from the
  --    final, never below what is paid on it (as before)
  select * into fin from public.invoices
   where company_id = j.company_id and job_id = j.id and kind = 'final' and status <> 'void' and deleted_at is null;
  v_today := (now() at time zone coalesce((select c.timezone from public.companies c where c.id = j.company_id), 'UTC'))::date;
  perform set_config('app.invoice_recalc', 'on', true);
  if fin.id is not null and co.amount_cents <> 0 then
    v_paid := least(fin.paid_cents, fin.total_cents);
    v_touched := fin.status = 'sent'
      and (v_paid > 0
           or exists (select 1 from public.payments p where p.invoice_id = fin.id and p.status = 'pending')
           or (fin.due_date is not null and fin.due_date < v_today));
    if fin.status = 'sent' and v_paid >= fin.total_cents then
      if co.amount_cents > 0 then v_kind := 'new'; end if;
    elsif co.amount_cents > 0 and v_touched then
      v_kind := 'new';
    else
      v_fin_total := case when co.amount_cents > 0 then fin.total_cents + co.amount_cents
                          -- #3867: never below what is paid and on its way (the rest is the credit note)
                          else greatest(least(fin.total_cents, v_paid + coalesce((select sum(p.amount_cents) from public.payments p
                                                                                   where p.invoice_id = fin.id and p.status = 'pending'), 0)),
                                        fin.total_cents + co.amount_cents) end;
      v_kind := 'final';
      v_invoice := fin.id;
      v_fin_old_total := fin.total_cents;
      v_fin_old_tax := fin.tax_cents;
      update public.invoices
         set total_cents = v_fin_total,
             tax_cents = least(tax_cents, v_fin_total),
             subtotal_cents = greatest(0, v_fin_total - least(tax_cents, v_fin_total) + discount_cents),
             -- review К1 п.3: a sum that did not move (a payment on its way holds it) is no new revision
             revision = revision + case when status = 'sent' and total_cents <> v_fin_total then 1 else 0 end
       where id = fin.id returning * into fin;
    end if;
  end if;

  -- 5а) #3867: the credit note of the rest (before the job's new sum: tg_job_total_floor counts it), its tax in proportion
  --     to the change order's (half up, the engine's creditNoteTaxCents)
  if v_credit > 0 then
    v_cn_tax := case when co.amount_cents < 0 and co.tax_cents < 0
                     then least(v_credit, floor(v_credit::numeric * (-co.tax_cents) / (-co.amount_cents) + 0.5)::bigint) else 0 end;
    insert into public.credit_notes (company_id, customer_id, job_id, property_id, change_order_id, number, amount_cents, tax_cents)
    values (j.company_id, j.customer_id, j.id, j.property_id, co.id, app.next_document_number(j.company_id, 'credit_note', 'CN'),
            v_credit, v_cn_tax)
    returning * into cn;
  end if;

  -- 6) the job: the change orders' sums and the contract (t18 counts a job of lines as lines + co_total_cents — the same)
  update public.jobs
     set co_total_cents = co_total_cents + co.amount_cents,
         co_tax_cents = co_tax_cents + co.tax_cents,
         contract_total_cents = v_next
   where id = j.id returning * into j;

  -- 7) the final's tax again, from the contract's new tax (a sent final of its own amounts only, as t41)
  if v_kind = 'final' and fin.status = 'sent' and fin.discount_cents = 0 and v_credit > 0 then
    -- #3867: the contract is below what is billed by the credit note — the split's «never more than the contract» does not
    -- hold here; the final gives up the change order's tax in proportion to its own reduction (the credit note the rest)
    v_share := least(fin.total_cents, greatest(0, v_fin_old_tax - case when co.amount_cents < 0 and co.tax_cents < 0
        then floor((v_fin_old_total - fin.total_cents)::numeric * (-co.tax_cents) / (-co.amount_cents) + 0.5)::bigint else 0 end));
    update public.invoices set tax_cents = v_share, subtotal_cents = total_cents - v_share, tax_enabled = v_share > 0
     where id = fin.id returning * into fin;
  elsif v_kind = 'final' and fin.status = 'sent' and fin.discount_cents = 0 then
    v_share := case when fin.total_cents > 0 then app.invoice_tax_split(fin.company_id, j.id, fin.id, fin.total_cents) else 0 end;
    if v_share is not null then
      update public.invoices set tax_cents = v_share, subtotal_cents = total_cents - v_share, tax_enabled = v_share > 0
       where id = fin.id returning * into fin;
    end if;
  end if;
  perform set_config('app.invoice_recalc', '', true);

  -- Ф4, Ф5 (#3866): a new invoice of the change order's amount — due the day of approval + the company's «Срок оплаты
  -- счетов» (payment_settings.invoice_due_days: 0 «при получении», 15, 30; junk — 0), titled in the client's language
  -- «Изменение заказа №N к смете EST-…» (#5161), sent at once (rule 5: no countdown; the sheet says so before the tap); the client's
  -- letter waits in email_outbox (П1b sends it); t41 splits its tax as it is sent
  if v_kind = 'new' then
    v_due_days := coalesce((select case when (c.payment_settings ->> 'invoice_due_days') ~ '^[0-9]{1,2}$'
                                        then least((c.payment_settings ->> 'invoice_due_days')::int, 90) end
                              from public.companies c where c.id = j.company_id), 0);
    v_lang := coalesce((select p.preferred_language from public.customers cu join public.contacts p on p.id = cu.primary_contact_id
                         where cu.id = j.customer_id and cu.deleted_at is null and p.deleted_at is null),
                       (select c.doc_language from public.companies c where c.id = j.company_id), 'en');
    if v_lang not in ('en', 'es', 'ru') then v_lang := 'en'; end if;
    v_est := (select e.number from public.estimates e where e.id = j.estimate_id);
    v_title := case v_lang
      when 'ru' then 'Изменение заказа №' || co.seq || coalesce(' к смете ' || nullif(v_est, ''), '')
      when 'es' then 'Orden de cambio n.º ' || co.seq || coalesce(' del presupuesto ' || nullif(v_est, ''), '')
      else 'Change order #' || co.seq || coalesce(' to estimate ' || nullif(v_est, ''), '') end;
    insert into public.invoices (company_id, customer_id, job_id, kind, status, title, subtotal_cents, total_cents, due_date, sent_at)
    values (j.company_id, j.customer_id, j.id, 'progress', 'sent', left(v_title, 200), co.amount_cents, co.amount_cents,
            v_today + v_due_days, now())
    returning * into inv;
    v_invoice := inv.id;
    -- the client's letter (never rolls the approval back: any error of the queue is caught, as the signed copy, §9.3)
    begin
      v_email := app.clean_email((select coalesce(ce.address, p.email)
                                    from public.customers cu
                                    join public.contacts p on p.id = cu.primary_contact_id and p.deleted_at is null
                                    left join lateral (select x.address from public.contact_emails x
                                                        where x.contact_id = p.id and x.deleted_at is null and app.clean_email(x.address) is not null
                                                        order by x.is_primary desc, x.position, x.created_at limit 1) ce on true
                                   where cu.id = j.customer_id and cu.deleted_at is null));
      perform pg_advisory_xact_lock(hashtext('email_outbox_limit'));
      v_mail := case when v_email is null then 'skipped_no_email'
                     when app.email_over_limit(j.company_id) then 'rate_limited'
                     else 'queued' end;
      insert into public.email_outbox (company_id, estimate_id, invoice_id, change_order_id, kind, lang, status, requested_by)
      values (j.company_id, null, inv.id, co.id, 'change_order_invoice', v_lang, v_mail, null);
    exception when others then
      v_mail := 'failed_to_queue';
      raise warning 'email_outbox: the change order''s invoice not queued for % (%)', co.id, sqlstate;
    end;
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
                             'invoice_id', v_invoice, 'invoice', v_kind, 'mail', v_mail,
                             'invoice_revision', case when v_kind = 'final' then fin.revision end,
                             'credit_note_id', cn.id));   -- no sum: a tech reads the job's journal (security-check Ж-б)

  -- 9) the final's payment status last (it sets and resets the recalc flag itself)
  if v_kind = 'final' then perform app.recalc_invoice_payment(fin.id); end if;

  -- 10) #3867 step 3а: the credit note pays the job's sent, unpaid deposit / progress invoices at once, the oldest first
  --     (what a payment on its way covers is not taken); what is left waits for the office's choice
  if cn.id is not null then
    v_left := cn.amount_cents;
    for r in select i.id, i.total_cents - i.paid_cents
                          - coalesce((select sum(p.amount_cents) from public.payments p
                                       where p.invoice_id = i.id and p.status = 'pending'), 0) as owes
               from public.invoices i
              where i.company_id = j.company_id and i.job_id = j.id and i.kind in ('deposit', 'progress')
                and i.status = 'sent' and i.deleted_at is null
              order by i.created_at, i.id loop
      exit when v_left <= 0;
      v_take := least(v_left, r.owes);
      if v_take > 0 then
        perform app.credit_apply_row(cn.id, r.id, v_take, null);
        v_left := v_left - v_take;
      end if;
    end loop;
    select * into cn from public.credit_notes where id = cn.id;
    -- the office: «Кредит-нота CN-… $X — вернуть или зачесть?» (wave 3); nothing left — no question
    if cn.status = 'open' then
      perform app.credit_note_notice(cn, 'credit_note.created', cn.amount_cents - cn.refunded_cents - cn.applied_cents, null);
    end if;
  end if;

  return jsonb_build_object('status', 'approved', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                            'invoice', v_kind, 'invoice_id', v_invoice,
                            -- the sums only to the office side (spec §15.5: a tech never sees them; the client — on /p/, wave 3)
                            'credit_note_id', case when not p_portal and app.is_staff(co.company_id) then cn.id end,
                            'credit_cents', case when not p_portal and app.is_staff(co.company_id) then v_credit else 0 end);
end;
$$;
revoke all on function app.change_order_approve_as(uuid, text, text, boolean, bigint, bigint, text) from public, anon, authenticated;

-- ---- 4. The invoice's refusal in words ----------------------------------------------------------------------------------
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
       -- the invoice would give the credit back as money the client never paid — refused, as a payment
       or exists (select 1 from public.credit_applications a join public.credit_notes n on n.id = a.credit_note_id
                   where a.invoice_id = old.id and a.voided_at is null and n.job_id = old.job_id)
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
