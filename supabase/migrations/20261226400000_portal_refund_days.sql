-- #5205: the day of each refund on the client's page and in the invoice's PDF — the client looks for it in the bank.
-- app.client_invoice_money: + `payments[].refunds` — [{at, cents, on_way}], the refunds that are off this payment, oldest first: done, or
-- taken by Stripe and not settled by the bank. One made before the refunds had rows of their own has no day: `refunded` is then more than
-- their sum, and the page says that part without a day. Rows that give more than `refunded` are not told (never a sum the payment has not).
-- Never: who gave it back, why, an id, a key. Every other key is as it was (the body of 20261226380000 plus the above).
-- Rule 16: one function, no table; an app that does not know the key does not read it. Rule 18: nobody's, repeated. Test: core_rls.sql T810.

set lock_timeout = '5s';

create or replace function app.client_invoice_money(i public.invoices)
returns jsonb language sql stable security definer set search_path = '' as $$
  with pay as (
    select p.received_at, p.method, p.method_label, p.receipt_number, p.amount_cents, p.refunded_cents, p.id,
           -- the simulated card of a demo company (portal_pay): no money moved — the paper must say so, as the office's (#885)
           coalesce(p.reference = 'stripe-simulated', false) as demo,
           -- of what is given back — Stripe took it, the bank has not answered: it may still come back
           least(p.refunded_cents, coalesce((select sum(r.amount_cents) from public.refunds r
                                              where r.payment_id = p.id and r.company_id = p.company_id
                                                and r.status = 'pending' and r.stripe_refund_id is not null), 0)) as on_way,
           -- each refund that is off the payment, by its day: done, or taken by Stripe and not settled by the bank
           (select jsonb_agg(jsonb_build_object('at', r.created_at, 'cents', r.amount_cents, 'on_way', r.status = 'pending') order by r.created_at, r.id)
              from public.refunds r
             where r.payment_id = p.id and r.company_id = p.company_id
               and (r.status = 'succeeded' or (r.status = 'pending' and r.stripe_refund_id is not null))
            having sum(r.amount_cents) <= p.refunded_cents) as days,
           -- what the recalc counts as still closing the invoice (the same sum as there)
           least(p.refunded_cents, coalesce((select sum(r.amount_cents) from public.refunds r
                                              where r.payment_id = p.id and r.company_id = p.company_id and r.credit_note_id is not null
                                                and (r.status = 'succeeded' or (r.status = 'pending' and r.stripe_refund_id is not null))), 0)) as by_note
      from public.payments p
     where p.invoice_id = i.id and p.company_id = i.company_id and p.deleted_at is null
       and p.status in ('succeeded', 'partially_refunded', 'refunded')
  ), cr as (
    select a.created_at, a.amount_cents, a.id from public.credit_applications a
     where a.invoice_id = i.id and a.company_id = i.company_id and a.voided_at is null
  )
  select jsonb_build_object(
    'sent_at', i.sent_at,
    'credited', i.credited_cents,
    -- the parts give all of «paid»; an old invoice marked paid by hand has a part nobody dated — no day rather than a wrong one
    'closed_at', case when i.paid_cents >= i.total_cents and i.total_cents > 0
                           and coalesce((select sum(amount_cents) from pay), 0) + coalesce((select sum(amount_cents) from cr), 0) >= i.paid_cents
                      then greatest((select max(received_at) from pay), (select max(created_at) from cr)) end,
    'payments', coalesce((select jsonb_agg(jsonb_build_object('at', received_at, 'method', method, 'method_label', method_label,
                                                               'receipt_number', receipt_number, 'cents', amount_cents - refunded_cents,
                                                               'refunded', refunded_cents, 'refunded_note', by_note,
                                                               'refund_on_way', on_way, 'refunds', coalesce(days, '[]'::jsonb), 'demo', demo)
                                            order by received_at, id) from pay), '[]'::jsonb),
    'credits', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'cents', amount_cents) order by created_at, id) from cr), '[]'::jsonb));
$$;
revoke all on function app.client_invoice_money(public.invoices) from public, anon, authenticated;
