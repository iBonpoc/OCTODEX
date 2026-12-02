-- #3727 (found at #3724 / PR #3726, 02.12.2026): the client pays an estimate's invoice on /p/ with no account. Someone logged
-- in on the same site who is not of the estimate's company (only a client here) paid by the link: his id went into the
-- company's records (payments.created_by and updated_by, the receipt, activities.actor_id, status_events, audit_log) — a
-- false «who did it» and another account's id in the company's data. Now both JWT claims are cleared for the call
-- (set_config local: until the end of PostgREST's transaction), after the member check (#2020: a member is refused as
-- before, with his identity), as portal_accept (#3724, 20261117900000) and the change order's page (#3131, 20261117890000).
-- Body: 20261117270000_portal_pay_onsite_by_link.sql (the latest), one block added. Rule 16: the same signature.
-- Test: core_rls.sql T556–T559.
create or replace function public.portal_pay_simulated(p_token text, p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  e    public.estimates;
  inv  public.invoices;
  amt  bigint;
  v_cust text;
begin
  select * into e from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if not found or p_token is null then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  if app.company_closed(e.company_id) then
    raise exception 'company closed' using errcode = '42501';
  end if;
  if not app.estimate_link_open(e) then
    raise exception 'this link is closed' using errcode = '42501';
  end if;
  -- #2020: by the link the client pays, not the company's own people
  if app.is_member(e.company_id) then
    raise exception 'a company member does not pay by the client''s link' using errcode = '42501', hint = 'member_portal_pay';
  end if;
  -- #3727: the client pays with no account — no id of someone logged in to another company in this one's records
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  if not app.company_simulates_payments(e.company_id) then
    raise exception 'card payments are not available yet' using errcode = '42501';
  end if;
  select i.* into inv from public.invoices i join public.jobs j on j.id = i.job_id
   where i.id = p_invoice_id and j.estimate_id = e.id and i.status = 'sent' and i.deleted_at is null
   for update of i;
  if not found then
    raise exception 'invoice does not belong to this estimate' using errcode = '22023';
  end if;
  amt := inv.total_cents - inv.paid_cents;
  if amt > 0 then
    insert into public.payments (company_id, invoice_id, customer_id, method, amount_cents, status, idempotency_key, reference)
    values (e.company_id, inv.id, inv.customer_id, 'card', amt, 'succeeded', 'sim-' || inv.id || '-' || inv.paid_cents, 'stripe-simulated');
    select display_name into v_cust from public.customers where id = inv.customer_id;
    insert into public.notifications (company_id, kind, estimate_id, job_id, invoice_id, payload)
    values (e.company_id, case when inv.kind = 'deposit' then 'deposit.paid' else 'invoice.paid' end, e.id, inv.job_id, inv.id,
            jsonb_build_object('customer', v_cust, 'number', inv.number, 'deposit', amt, 'total', amt, 'simulated', true));
  end if;
  return public.portal_estimate(p_token);
end;
$$;
revoke all on function public.portal_pay_simulated(text, uuid) from public, anon;
grant execute on function public.portal_pay_simulated(text, uuid) to anon, authenticated;
