-- #5205: the client's invoice says how each refund went, where a credit comes from and what is still to be given to him.
-- app.client_invoice_money (the body of 20261226400000 plus, every other key as it was):
--   payments[].refunds[] + `method` — the refund's own way (public.refunds.method), never the reason, who, an id or a key;
--   credits[] + `co_seq` (the number of the change order the credit is of) and `job` (its job's title, only when it is another job of the same client);
--   + `credit_left` {refund, next, open} — what is left of the job's open credit notes: goes back as money, comes off the next invoice, not decided.
-- Rule 16: one function, no table; an app that does not know the keys does not read them. Rule 18: nobody's, repeated. Test: core_rls.sql T817.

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
           (select jsonb_agg(jsonb_build_object('at', r.created_at, 'cents', r.amount_cents, 'on_way', r.status = 'pending',
                                               -- how: as the refund says; one made in Stripe's own dashboard says nothing — Stripe gives it back the way it came
                                               'method', coalesce(r.method, case when r.stripe_refund_id is not null then p.method end)) order by r.created_at, r.id)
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
    -- where it comes from: the change order that gave it and its job, when that is another job of this same client
    select a.created_at, a.amount_cents, a.id, c.seq as co_seq, case when n.job_id is distinct from i.job_id then j.title end as job
      from public.credit_applications a
      left join public.credit_notes n on n.id = a.credit_note_id and n.company_id = i.company_id and n.customer_id = i.customer_id
      left join public.change_orders c on c.id = n.change_order_id and c.company_id = i.company_id
      left join public.jobs j on j.id = n.job_id and j.company_id = i.company_id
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
    'credits', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'cents', amount_cents, 'co_seq', co_seq, 'job', job) order by created_at, id) from cr), '[]'::jsonb),
    -- what the client has not got yet of his job's reductions, by what the office chose. A refund Stripe has not taken is not given yet.
    -- Never more than the money received above the job's price (given back in Stripe's own dashboard, a payment that failed) — then null:
    -- not known, the page promises nothing. An invoice outside the job's price — null
    'credit_left', case when i.kind in ('deposit', 'progress', 'final') then (
      select case when coalesce(sum(x.cents), 0) = 0 or coalesce(sum(x.cents), 0) <= app.job_credit_balance(i.company_id, i.job_id) + coalesce(sum(x.unsent), 0) - max(x.price)
                  then jsonb_build_object('refund', coalesce(sum(x.cents) filter (where x.pay_back), 0),
                                          'next', coalesce(sum(x.cents) filter (where x.auto_credit and not x.pay_back), 0),
                                          'open', coalesce(sum(x.cents) filter (where not x.auto_credit and not x.pay_back), 0)) end
        from (select n.amount_cents - n.refunded_cents - n.applied_cents + u.cents as cents, u.cents as unsent, n.pay_back, n.auto_credit, j.contract_total_cents as price
                from public.credit_notes n
                join public.jobs j on j.id = n.job_id and j.company_id = n.company_id
                cross join lateral (select coalesce(sum(r.amount_cents), 0)::bigint as cents from public.refunds r
                                     where r.credit_note_id = n.id and r.company_id = n.company_id and r.status = 'pending' and r.stripe_refund_id is null) u
               where n.job_id = i.job_id and n.company_id = i.company_id and n.customer_id = i.customer_id) x) end);
$$;
revoke all on function app.client_invoice_money(public.invoices) from public, anon, authenticated;
