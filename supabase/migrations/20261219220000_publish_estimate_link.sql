-- #4828 (founder 19.12: the link sent by SMS opened as «no longer valid», the same link copied later worked). Rule 16: only an addition.
-- The link of an estimate must be LIVE on the server before it leaves the phone: the app publishes it when the «Send» sheet
-- opens (Safari on an iPhone freezes the page the moment «Messages» opens — a queued send never reached the server in time).
-- publish_estimate_link makes (or returns) the estimate's live link WITHOUT sending anything: the status, the version, its lock
-- and «sent at» stay as they are; the send itself (send_estimate) comes after the window, as before (#1883), with the same token.
-- Rights as send_estimate: the office or the director of the estimate's company who may edit it (never a tech, never anon).
-- Decision of the director (19.12, #4828): a draft is readable by its link before «sent» — the token is 192 bits, it leaves the
-- phone only in the window the person opens; signing and paying are closed by the status.

create or replace function public.publish_estimate_link(p_estimate_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare e public.estimates; v_token text;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null for update;
  -- a salesman only on the estimate of his own deal (as the money views, 20261117560000); a deleted or missing estimate — the same refusal
  if not found or not app.is_staff(e.company_id) or not app.can_edit_estimate(e.id)
     or (app.has_role(e.company_id, array['sales']) and not app.sales_deal_estimate(e.id)) then
    raise exception 'only the office or the director sends an estimate' using errcode = '42501';
  end if;
  v_token := app.estimate_current_token(e.id);
  if e.status not in ('draft', 'sent', 'viewed') or v_token is not null then
    return v_token;                                       -- signed or closed: no new link; already live: the same one (idempotent)
  end if;
  -- the first link (a new estimate, or after a revoke): the same as send_estimate's own; the «do not service» trigger refuses here too
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into app.estimate_tokens (token, estimate_id, company_id) values (v_token, e.id, e.company_id);
  perform set_config('app.signing_estimate', e.id::text, true);
  update public.estimates set link_revoked_at = null where id = e.id and link_revoked_at is not null;
  perform set_config('app.signing_estimate', '', true);
  return v_token;
end;
$$;
revoke all on function public.publish_estimate_link(uuid) from public, anon;
grant execute on function public.publish_estimate_link(uuid) to authenticated;
