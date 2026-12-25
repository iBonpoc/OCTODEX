-- #5205: the client's page says what came of each invoice. It knew the total, «paid» and the due date only: a refund taken off an
-- invoice read as money paid, and the invoice's PDF with its payments could not be made for the client.
-- * app.client_invoice_money(invoice) — new, nobody's: `sent_at`; `credited` — how much of `paid` is a refund credited, not money;
--   `closed_at` — the day the last cent closed it, null when a part of `paid` has no record (as cloud/repo.ts and features/invoicePaidAt.ts);
--   `payments` — the money that came: the day, the way, the name of an «Other» way, the receipt's number, `cents` (net of what was
--   given back), `refunded`, and `refunded_note` — of it, given back through a credit note: the invoice stays closed by it
--   (app.recalc_invoice_payment); `refund_on_way` — of it, taken by Stripe and not settled by the bank; `demo` — the simulated card. So paid = Σ cents + Σ refunded_note + credited. `credits` — each standing credit, its day and sum.
--   Not money — not there: on its way (portal_estimate.pending has it), failed, returned by the bank, voided.
--   Never: who took it, the fee, the reference (a check's number), an id of a payment or of Stripe, a dispute, a mark for the office,
--   the reason, a credit note's number or id.
-- * app.portal_estimate_base — each invoice + those keys, only once the client signed, of a job not deleted and an invoice of the
--   estimate's own client; and `company_today`. The list of the invoices, the sums and every other key are as they were.
-- Rule 16: two functions, no table; the body is that of 20261226320000 plus the above. An older app does not read the new keys.
-- Rule 18: both are nobody's (public.portal_estimate calls them). Test: core_rls.sql T809.

set lock_timeout = '5s';

create function app.client_invoice_money(i public.invoices)
returns jsonb language sql stable security definer set search_path = '' as $$
  with pay as (
    select p.received_at, p.method, p.method_label, p.receipt_number, p.amount_cents, p.refunded_cents, p.id,
           -- the simulated card of a demo company (portal_pay): no money moved — the paper must say so, as the office's (#885)
           coalesce(p.reference = 'stripe-simulated', false) as demo,
           -- of what is given back — Stripe took it, the bank has not answered: it may still come back
           least(p.refunded_cents, coalesce((select sum(r.amount_cents) from public.refunds r
                                              where r.payment_id = p.id and r.company_id = p.company_id
                                                and r.status = 'pending' and r.stripe_refund_id is not null), 0)) as on_way,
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
                                                               'refund_on_way', on_way, 'demo', demo)
                                            order by received_at, id) from pay), '[]'::jsonb),
    'credits', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'cents', amount_cents) order by created_at, id) from cr), '[]'::jsonb));
$$;
revoke all on function app.client_invoice_money(public.invoices) from public, anon, authenticated;

create or replace function app.portal_estimate_base(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  e   public.estimates;
  v   public.estimate_versions;
  co  public.companies;
  a   public.estimate_approvals;
  ca  public.estimate_approvals;
  dep_paid boolean;
begin
  select * into e from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if not found or p_token is null then
    return null;
  end if;
  select * into co from public.companies where id = e.company_id;
  -- 7а-3 (S22a): the company was closed by its owner — only its name; before «expired»/«declined» (they give the phone),
  -- before sent → viewed and the notification (nobody works there any more)
  if co.closed_at is not null then
    return jsonb_build_object('status', 'closed', 'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name)));
  end if;
  if not app.estimate_link_open(e) then
    -- past "valid until" (unsigned): only who to call, nothing of the estimate (E2b, plan audit 05.11).
    -- A revoked link has no token any more, so it never reaches here (the page says "link not valid").
    return jsonb_build_object('status', 'expired',
      'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name), 'phone', co.phone));
  end if;
  if e.status = 'declined' then
    -- the company declined (E2b, security-check 05.11): only what the page shows — who declined and who to call
    return jsonb_build_object('status', 'declined',
      'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name), 'phone', co.phone));
  end if;
  select * into v from public.estimate_versions where id = coalesce(e.sent_version_id, e.current_version_id);
  select * into a from public.estimate_approvals where estimate_id = e.id and decision = 'approved' and party = 'customer' order by signed_at desc limit 1;
  select * into ca from public.estimate_approvals where estimate_id = e.id and decision = 'approved' and party = 'contractor' order by signed_at desc limit 1;
  select exists (
    select 1 from public.jobs j join public.invoices i on i.job_id = j.id
     where j.estimate_id = e.id and i.kind = 'deposit' and i.paid_cents > 0
  ) into dep_paid;

  -- first view by the client (not by an employee): sent → viewed, a notification to the contractor
  if e.status = 'sent' and not app.is_member(e.company_id) then
    update public.estimates set status = 'viewed', viewed_count = viewed_count + 1, last_viewed_at = now() where id = e.id;
    insert into public.notifications (company_id, kind, estimate_id, payload)
    select e.company_id, 'estimate.viewed', e.id,
           jsonb_build_object('customer', c.display_name, 'number', e.number)
      from public.customers c where c.id = e.customer_id;
    e.status := 'viewed';
  elsif e.status in ('viewed', 'awaiting_countersign', 'approved') and not app.is_member(e.company_id) then
    update public.estimates set viewed_count = viewed_count + 1, last_viewed_at = now() where id = e.id;
  end if;

  return jsonb_build_object(
    'number', e.number,
    'title', e.title,
    'status', e.status,
    'sent_at', v.sent_at,
    'valid_until', e.expires_at,
    'doc', app.client_doc(v.calc_inputs, v.locked_at is not null),  -- 20261106180000: never our costs
    -- #5330: one letterhead for every document of the client; the Terms are the estimate's own
    'company', app.client_letterhead(co.id) || jsonb_build_object('terms', co.estimate_settings ->> 'terms'),
    -- the client sees their own main phone and email on their document
    'customer', (select jsonb_build_object('name', cu.display_name, 'phone', pc.phone, 'email', pc.email)
                   from public.customers cu left join public.contacts pc on pc.id = cu.primary_contact_id and pc.deleted_at is null
                  where cu.id = e.customer_id),
    'property', app.client_job_place(e.property_id),
    'approval', case when a.id is null then null else jsonb_build_object(
                  'option_id', a.option_id, 'signer_name', a.signer_name, 'signed_at', a.signed_at,
                  'signature_svg', a.signature_svg, 'selection', a.selection - 'job_id' - 'invoice_id',
                  'channel', a.channel,
                  -- on site: the employee whose device the client signed on (signature record, security-check 05.11)
                  'device_user', (select u.full_name from public.users u where u.id = a.signer_user_id)) end,
    'countersign', case when ca.id is null then null else jsonb_build_object(
                  'signer_name', ca.signer_name, 'signer_title', ca.signer_title, 'his', ca.signer_his,
                  'signed_at', ca.signed_at, 'signature_svg', ca.signature_svg) end,
    'deposit_paid', dep_paid,
    -- #5205: the company's day — «overdue» is never counted by the browser's
    'company_today', (now() at time zone coalesce(co.timezone, 'America/Los_Angeles'))::date,
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'title', i.title, 'kind', i.kind,
                                                            'total', i.total_cents, 'paid', i.paid_cents, 'due_date', i.due_date)
                                           -- #5205: what came of it — only once the client signed, of a live job, and an invoice of this very client
                                           || case when e.status in ('awaiting_countersign', 'approved') and j.deleted_at is null
                                                        and i.company_id = e.company_id and j.company_id = e.company_id and i.customer_id = e.customer_id
                                                   then app.client_invoice_money(i) else '{}'::jsonb end
                                           order by i.created_at)
                            from public.invoices i join public.jobs j on j.id = i.job_id
                           where j.estimate_id = e.id and i.status = 'sent' and i.deleted_at is null), '[]'::jsonb)
  );
end;
$$;
revoke all on function app.portal_estimate_base(text) from public, anon, authenticated;  -- only the public wrapper calls it
