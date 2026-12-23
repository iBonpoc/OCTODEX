-- #5139, #5144 (spec 82 §15.9а): the credit notes on the client's pages, and a refund still on its way.
-- 1. credit_notes.refund_pending_cents: of refunded_cents — what has not reached the client yet. Written by app.credit_note_sync only (the
--    one writer of a note's sums); read with the note (its policy: the office side, sales of the deal; a tech reads none).
-- 2. portal_change_order: a credited invoice's day of payment is no longer told early (the credit was counted twice); what is left of
--    the earlier change orders' notes; of a refund — the part on its way.
-- 3. portal_estimate: Σ the job's credit notes.
-- Sums, rights and the rule of what is left do not change. Rule 16: additions only.
-- rule16: a column with a default and new keys of an answer; older phones and pages read as before

-- first of all: no refund changes while the notes are filled in (the order of t45_credit_refund — the refund, then the note), else one that
-- settles right now could stay «on its way». The office's refund by a note takes them the other way round (the note, then the refund): at
-- that very moment one of the two is rolled back whole. No queue is held: five seconds, then the release is run again
set local lock_timeout = '5s';
do $$ begin lock table public.refunds in share row exclusive mode; end $$;

alter table public.credit_notes add column refund_pending_cents bigint not null default 0;
alter table public.credit_notes add constraint credit_notes_refund_pending_check
  check (refund_pending_cents >= 0 and refund_pending_cents <= refunded_cents);

-- ---- 1. The one writer of a credit note's sums (the body of 20261118020000) ---------------------------------------------
create or replace function app.credit_note_sync(p_cn uuid)
returns public.credit_notes language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; v_ref bigint; v_app bigint; v_pend bigint;
begin
  select coalesce(sum(r.amount_cents), 0), coalesce(sum(r.amount_cents) filter (where r.status = 'pending'), 0)
    into v_ref, v_pend from public.refunds r
   where r.credit_note_id = p_cn and r.status in ('pending', 'succeeded');
  select coalesce(sum(a.amount_cents), 0) into v_app from public.credit_applications a
   where a.credit_note_id = p_cn and a.voided_at is null;
  update public.credit_notes
     set refunded_cents = v_ref, applied_cents = v_app, refund_pending_cents = v_pend,
         status = case when amount_cents - v_ref - v_app > 0 then 'open' else 'closed' end,
         updated_at = now(), row_version = row_version + 1
   where id = p_cn and (refunded_cents, applied_cents, refund_pending_cents) is distinct from (v_ref, v_app, v_pend)
  returning * into n;
  if n.id is null then select * into n from public.credit_notes where id = p_cn; end if;
  return n;
end;
$$;
revoke all on function app.credit_note_sync(uuid) from public, anon, authenticated;

-- the notes with a refund on its way now
select app.credit_note_sync(n.id) from public.credit_notes n
 where exists (select 1 from public.refunds r where r.credit_note_id = n.id and r.company_id = n.company_id and r.status = 'pending');

-- ---- 2. The change order's page (the body of 20261222120000) ----------------------------------------------------------
create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text; inv public.invoices; v_inv jsonb;
        v_note public.credit_notes; v_cn jsonb;
        v_job jsonb;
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
                                 'refunded_cents', v_note.refunded_cents,
                                 -- #5144: of it, still on its way to the client
                                 'refund_pending_cents', v_note.refund_pending_cents, 'applied_cents', v_note.applied_cents,
                                 'remaining_cents', v_note.amount_cents - v_note.refunded_cents - v_note.applied_cents, 'auto_credit', v_note.auto_credit,
                                 'applied_to', coalesce((select jsonb_agg(distinct i.number) from public.credit_applications a
                                                           join public.invoices i on i.id = a.invoice_id
                                                          where a.credit_note_id = v_note.id and a.voided_at is null and i.number is not null), '[]'::jsonb));
    end if;
  end if;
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
                                   -- #5139: paid_cents holds the credit already (app.recalc_invoice_payment) — never counted twice
                                   'paid_at', case when i.paid_cents >= i.total_cents and i.total_cents > 0
                                                   then (select max(p.received_at) from public.payments p
                                                          where p.invoice_id = i.id and p.company_id = i.company_id
                                                            and p.status in ('succeeded', 'partially_refunded') and p.deleted_at is null) end,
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
    -- #5139: what is left of them for the client — neither refunded (or on its way) nor credited
    'credit_notes_left_cents', coalesce((select sum(n.amount_cents - n.refunded_cents - n.applied_cents) from public.credit_notes n
                                           join public.change_orders x on x.id = n.change_order_id and x.company_id = n.company_id
                                          where x.job_id = j.id and n.company_id = co.company_id and x.id <> co.id
                                            and x.status = 'approved' and x.deleted_at is null), 0),
    -- … and «в следующий счёт» is chosen for all of what is left
    'credit_notes_left_next', coalesce((select bool_and(n.auto_credit) from public.credit_notes n
                                          join public.change_orders x on x.id = n.change_order_id and x.company_id = n.company_id
                                         where x.job_id = j.id and n.company_id = co.company_id and x.id <> co.id and n.status = 'open'
                                           and x.status = 'approved' and x.deleted_at is null), false),
    -- this change order's own invoice («a separate invoice INV-…»): its number while it stands (not void, not deleted)
    'billed_invoice_number', (select nullif(b.number, '') from public.invoices b
                               where b.id = co.billed_invoice_id and b.company_id = co.company_id
                                 and b.status <> 'void' and b.deleted_at is null));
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

-- ---- 3. The estimate's page (the body of 20261220140000) --------------------------------------------------------------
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
    -- #5139 (#5161): the job's credit notes, one sum: the invoices bill that much again, the page says so under the job's sum. Only for
    -- a signed estimate, of a job that is not cancelled or deleted (as contract_total); no number, id or state of a note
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
