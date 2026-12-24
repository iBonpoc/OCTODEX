-- #5190 (spec 82 §15.9а): the day an invoice was paid in full, on the client's page of a change order — and which invoice its sum went to.
--   * paid_at — the latest of ALL that closed the invoice: the money and the credit applied from a credit note (a credit pays like money; it was
--     never a day before). A payment given back in full by a credit note counts too: the invoice stays closed. The phone's rule is the same
--     (apps/mobile/src/features/invoicePaidAt.ts).
--   * billed_separately (new key) — the change order went to an invoice of its own, standing or voided since. billed_invoice_id names the FINAL it
--     grew as well, and a voided one has no number here: the page could tell neither.
-- The body is that of 20261226130000 but for these two. No sum or right changes; the page before this key reads the answer as it did.
-- Rule 16: only create or replace. Rule 18: the revoke and the grant are said again.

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
                                 'refunded_cents', v_note.refunded_cents, 'applied_cents', v_note.applied_cents,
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
