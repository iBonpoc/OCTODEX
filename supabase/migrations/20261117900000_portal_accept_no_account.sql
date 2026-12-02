-- #3724 (security-check of #3723, 02.12.2026): the client signs an estimate on /p/ with no account. Someone logged in on the
-- same site who is NOT of the estimate's company (only a client here — T379) signs by the link: his id was written into the
-- company's records (activities.actor_id default auth.uid(), updated_by of the estimate and the job, status_events,
-- audit_log) — a false «who did it» and another account's id in the company's data. Now, for the client's channel and a
-- non-member, both JWT claims are cleared for the call (set_config local: until the end of PostgREST's transaction), the
-- same as the change order's page (#3131, PR #3723). A member keeps his claims, so #2020 (member_portal_sign) refuses him as
-- before; on site (the company's tech, the right to sign) keeps them too.
-- Body: 20261117270000_portal_pay_onsite_by_link.sql (the latest), one block added. Rule 16: the same signature.
-- Test: core_rls.sql T550–T555.
create or replace function public.portal_accept(p_token text, p_option_id uuid, p_addon_ids uuid[], p_signer text, p_svg text, p_consent boolean, p_channel text DEFAULT 'portal'::text, p_job_id uuid DEFAULT NULL::uuid, p_visit_id uuid DEFAULT NULL::uuid, p_invoice_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare v_id uuid; v_company uuid; v_status text;
begin
  select id, company_id, status into v_id, v_company, v_status from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if not found or p_token is null then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  -- on site by the token (an old app): only someone who reads this estimate, as accept_on_site (#2020);
  -- a signature already made goes on to the «repeat» answer as before (an old phone's queue, rule 16)
  if p_channel = 'on_site' and v_status not in ('awaiting_countersign', 'approved')
     and not (app.is_staff(v_company) or app.can_read_estimate(v_id)) then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  -- #3724: the client by the link acts with no account — no id of someone logged in to another company in this one's records
  if p_channel is distinct from 'on_site' and not app.is_member(v_company) then
    perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  end if;
  perform app.estimate_client_accept(v_id, p_token, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, p_channel, p_job_id, p_invoice_id);
  return public.portal_estimate(p_token);
end;
$$;
revoke all on function public.portal_accept(text, uuid, uuid[], text, text, boolean, text, uuid, uuid, uuid) from public, anon;
grant execute on function public.portal_accept(text, uuid, uuid[], text, text, boolean, text, uuid, uuid, uuid) to anon, authenticated;
