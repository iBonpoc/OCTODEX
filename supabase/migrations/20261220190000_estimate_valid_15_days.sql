-- #4989 п.1 (founder 20.12.2026: «если я отправил клиенту estimate, то estimate действует 15 дней»): an estimate sent by
-- a company that never set «Смета действует, дней» (estimate_settings.valid_days) is valid 15 days, not 7. The company's own
-- setting still wins; an estimate already sent keeps its expires_at (written when sent). The app's default — the same 15
-- (seed, companyMap, estimateSign).
-- Rule 16: only the body of the trigger function app.tg_estimate_send_and_guard (the last version, 20261115130000, taken
-- from the database after every migration before this one) with the one changed number. Rule 18: a trigger function —
-- nobody's to call (revoke repeated).
CREATE OR REPLACE FUNCTION app.tg_estimate_send_and_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_days int; v_tz text; v_merge boolean := false;
begin
  -- security-check 05.11: the two signing statuses are set only by the signing functions — never by a direct
  -- insert or update from the app or the page. Two conditions together: the call runs inside a security definer
  -- function (current_user is its owner, not authenticated / anon) AND that function marked this very estimate
  -- (app.signing_estimate). The flag alone is settable by anyone; the role alone lets any other definer through.
  if (tg_op = 'INSERT' and new.status <> 'draft' and current_user in ('authenticated', 'anon')) then
    raise exception 'a new estimate starts as a draft' using errcode = '42501';
  end if;
  if new.status in ('awaiting_countersign', 'approved')
     and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and (current_user in ('authenticated', 'anon')
          or coalesce(current_setting('app.signing_estimate', true), '') <> new.id::text) then
    raise exception 'only a signature moves an estimate to % (portal_accept / sign_estimate_on_site / countersign_estimate)', new.status
      using errcode = '42501';
  end if;
  -- #1600: «sent» and the sent version are set only by send_estimate (a definer, it marks the estimate) — never by the
  -- app's own update: what the client signs (portal_accept takes sent_version_id) is the version the office sent
  if current_user in ('authenticated', 'anon') then
    -- the app's own update moves an estimate only back to a draft (cloud/ops.ts «estimate.save» of a sent one);
    -- «sent» is send_estimate's, «viewed» the client page's, «expired» / «declined» the server's
    if tg_op = 'UPDATE' and new.status is distinct from old.status and new.status <> 'draft' then
      raise exception 'an estimate is sent by send_estimate (the app sets only «draft»)' using errcode = '42501';
    end if;
    -- a signed estimate (waiting for the company, or approved) changes status only through the server's functions
    -- (reopen_estimate, decline_countersign): never a quiet «draft» that drops the client's signature
    if tg_op = 'UPDATE' and new.status is distinct from old.status and old.status in ('awaiting_countersign', 'approved') then
      raise exception 'a signed estimate is reopened or declined by the server (reopen_estimate / decline_countersign)' using errcode = '42501';
    end if;
    if (tg_op = 'INSERT' and new.sent_version_id is not null)
       or (tg_op = 'UPDATE' and new.sent_version_id is distinct from old.sent_version_id) then
      raise exception 'the sent version is set by send_estimate' using errcode = '42501';
    end if;
  end if;
  -- the versions an estimate points at are its own (any caller): never another estimate's locked version
  if new.sent_version_id is not null and (tg_op = 'INSERT' or new.sent_version_id is distinct from old.sent_version_id)
     and not exists (select 1 from public.estimate_versions v
                      where v.id = new.sent_version_id and v.company_id = new.company_id and v.estimate_id = new.id) then
    raise exception 'the sent version is a version of this estimate' using errcode = '42501';
  end if;
  if new.current_version_id is not null and (tg_op = 'INSERT' or new.current_version_id is distinct from old.current_version_id)
     and not exists (select 1 from public.estimate_versions v
                      where v.id = new.current_version_id and v.company_id = new.company_id and v.estimate_id = new.id) then
    raise exception 'the current version is a version of this estimate' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.customer_id is distinct from old.customer_id and current_user not in ('authenticated', 'anon')
     and new.status is not distinct from old.status then
    -- the client merge (merge_customers, S3d): a signed estimate moves to the kept client and nothing else changes
    v_merge := app.merging_customer(old.customer_id, new.customer_id);
  end if;
  if tg_op = 'UPDATE' and (current_user in ('authenticated', 'anon')
                           or coalesce(current_setting('app.signing_estimate', true), '') <> new.id::text) then
    -- what the client signed is frozen: the client, the place, the lead and the versions (security-check 05.11)
    if old.status in ('awaiting_countersign', 'approved')
       and (case when v_merge then old.customer_id else new.customer_id end, new.property_id, new.lead_id, new.sent_version_id, new.current_version_id)
           is distinct from (old.customer_id, old.property_id, old.lead_id, old.sent_version_id, old.current_version_id) then
      raise exception 'a signed estimate keeps its client, property, lead and versions' using errcode = '42501';
    end if;
    -- the link (token, valid until, revoke) changes only through send_estimate / revoke_estimate_link
    if (new.public_token, new.link_revoked_at) is distinct from (old.public_token, old.link_revoked_at)
       or (new.expires_at is distinct from old.expires_at and not (new.status = 'sent' and old.status in ('draft', 'expired'))) then
      raise exception 'the client link changes only through send_estimate / revoke_estimate_link' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'INSERT' and new.public_token is not null and current_user in ('authenticated', 'anon') then
    raise exception 'the client link is made by send_estimate' using errcode = '42501';
  end if;
  -- every send of a new version gets a fresh "valid until" (founder: extend = send again with a new date)
  if tg_op = 'UPDATE' and new.status = 'sent' and old.status is distinct from 'sent' and old.status in ('draft', 'expired') then
    select coalesce(nullif(estimate_settings ->> 'valid_days', '')::int, 15), timezone into v_days, v_tz
      from public.companies where id = new.company_id;
    new.expires_at := (now() at time zone coalesce(v_tz, 'America/Los_Angeles'))::date + greatest(v_days, 1);
  end if;
  return new;
end;
$function$;
revoke all on function app.tg_estimate_send_and_guard() from public, anon, authenticated;
