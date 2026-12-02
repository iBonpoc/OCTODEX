-- #3131 В3б-2c: the client's page of an estimate shows the contract in parts — the estimate and each approved change order
-- of its job (spec 82 §5, §7: «один документ — две части»; «Экраны» №5 in #3131, 7354379297).
-- public.portal_estimate = 20261113020000 + two keys at the end:
--   * contract_total — the job's contract (null before the job exists, and for a deleted or cancelled job);
--   * change_orders — [{seq, number, method, approved_at, cents}] of the job's approved, not deleted change orders, by seq.
-- Only approved ones (what the client agreed to); never costs (change_order_line_costs), the signer, the reason or the
-- document — the change order's own page (/p/ of its token) shows that. A closed company returns before (as before).
-- rule 16: create or replace, same signature; the grants stay (anon reads by token, 20261110030000).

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
                                  and c.status = 'approved' and c.deleted_at is null), '[]'::jsonb));
end;
$$;
