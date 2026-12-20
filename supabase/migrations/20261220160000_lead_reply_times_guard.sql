-- #4568 (security-check of #4530, PR #4565; К1, задание смены 64, 20.12): leads.last_inbound_at / last_outbound_at — «whose
-- turn» of a lead («Ответить» first, the list, the tab's count) — are written only by the server's triggers
-- (t61_lead_inbound, t90_lead_first_response: security definer, forward only, never into the future). Until now a member
-- (a tech on his own lead) could set any time by a direct update public.leads, past the triggers. Now no person writes them
-- (the office included — the app never sends them); a server function, a trigger (definer) and the service role pass as before.
-- app.tg_lead_member_guard = 20261117370000 + the check before the office's pass. rule 16: create or replace, same signature;
-- the trigger t12_lead_member_guard stays (it calls the function by name); revoke as before (a trigger function: nobody).
-- Note for later code (security-check of #4568): a function a person calls that moves or copies these times (e.g. merging
-- two leads) must be a security definer — as an invoker it would get this 42501.

create or replace function app.tg_lead_member_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- a server function or the service role pass (their own checks); a separate «if», so the service role never plans
  -- app.is_staff, which it may not execute (CHECKS §9 №47)
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  -- #4568: «whose turn» times of a lead are the server's — t61_lead_inbound and t90_lead_first_response move them (definers,
  -- forward only, never into the future). No person writes them, the office included: a direct update would raise or drop
  -- «Ответить» and the tab's count (the app never sends them: leadCols, lead.update — it only reads them)
  if (tg_op = 'INSERT' and (new.last_inbound_at is not null or new.last_outbound_at is not null))
     or (tg_op = 'UPDATE' and (new.last_inbound_at is distinct from old.last_inbound_at
                               or new.last_outbound_at is distinct from old.last_outbound_at)) then
    raise exception 'the lead''s reply times are written by the server' using errcode = '42501';
  end if;
  if app.is_staff(new.company_id) then
    return new;   -- the office
  end if;

  if tg_op = 'INSERT' then
    -- a lead he brings is a plain new lead: the receipt time is the server's, nothing of the intake, the marketplace,
    -- the price, a result or a link the office makes (the app sends none of these: lead.add, leadCols)
    new.received_at := now();
    if new.status <> 'new' or new.won_via is not null or new.archived_at is not null
       or new.provider is not null or new.provider_ref is not null or new.parse_status is not null
       or new.intake_event_id is not null or new.inbound_message_id is not null or new.utm is not null
       or new.duplicate_of_lead_id is not null or new.referred_by_customer_id is not null
       or new.cost_origin is not null or new.cost_refunded_cents <> 0 or new.phone_is_relay
       or new.first_response_at is not null or new.first_response_kind is not null then
      raise exception 'only the office makes a lead like this' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.assigned_to is distinct from old.assigned_to and new.assigned_to is distinct from auth.uid() then
    raise exception 'a lead is given to someone else by the office' using errcode = '42501';
  end if;
  if new.company_id is distinct from old.company_id or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at or new.created_at_device is distinct from old.created_at_device
     or new.source_id is distinct from old.source_id or new.source_ref is distinct from old.source_ref
     or new.cost_cents is distinct from old.cost_cents or new.cost_origin is distinct from old.cost_origin
     or new.cost_refunded_cents is distinct from old.cost_refunded_cents or new.currency is distinct from old.currency
     or new.customer_id is distinct from old.customer_id or new.property_id is distinct from old.property_id
     or new.referred_by_customer_id is distinct from old.referred_by_customer_id
     or new.number is distinct from old.number or new.received_at is distinct from old.received_at
     or new.won_via is distinct from old.won_via or new.archived_at is distinct from old.archived_at
     or new.duplicate_of_lead_id is distinct from old.duplicate_of_lead_id
     or new.inbound_message_id is distinct from old.inbound_message_id
     or new.referred_from_visit_id is distinct from old.referred_from_visit_id or new.utm is distinct from old.utm
     or new.provider is distinct from old.provider or new.provider_ref is distinct from old.provider_ref
     or new.parse_status is distinct from old.parse_status or new.intake_event_id is distinct from old.intake_event_id
     or new.phone_is_relay is distinct from old.phone_is_relay
     -- the first reply is set once (the app: «is first_response_at null»), never moved
     or (old.first_response_at is not null and (new.first_response_at is distinct from old.first_response_at
                                                or new.first_response_kind is distinct from old.first_response_kind)) then
    raise exception 'only the office changes this of a lead' using errcode = '42501';
  end if;
  -- making a client and archiving are the office's (his buttons: close, reopen, snooze)
  if new.status in ('won', 'archived') and new.status is distinct from old.status then
    raise exception 'only the office makes a lead won or archived' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_lead_member_guard() from public, anon, authenticated;
