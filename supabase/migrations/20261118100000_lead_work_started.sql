-- #4529 (story map S2, S5; docs/14-leads-spec.md §3.1): work on a lead is a conversation with the client. The first estimate
-- of a lead moves it from «new» to «contacted» (the app's «replied», «На связи») — whoever made it, from any version of the
-- app. A module does the same from its own thing (Gutters: the first drawn element of a measurement on the lead —
-- migration 20261118110000); the core never knows what the thing is.
--   app.lead_work_started(company, lead, at, via)  only from «new»; the first reply is set once (at, kind «manual»), as
--     booking an inspection does (ops visit.inspection); a line «new → replied» in the lead's history with who did it
--     (activities.actor_id = auth.uid()); t80_status_event writes status_events as for any status change.
--   t60_lead_work_started on estimates  a new estimate with a lead, or a lead given to an estimate later.
-- Nothing goes back: a deleted estimate does not make the lead «new» again (the talk was; 14 §3.1 has no manual way back).
-- A definer: a tech or a sales person who may write the estimate but not the lead's status (leads_update,
-- t12_lead_member_guard) still moves it — only a lead the caller may see (app.can_see_lead); the triggers run only after
-- the row passed its own RLS.
-- Rule 16: a new function and a new trigger, nothing renamed or dropped. Rule 18: revoke from everybody, no grant —
-- only the triggers (definer, owner's rights) call it.

create or replace function app.lead_work_started(p_company uuid, p_lead uuid, p_at timestamptz, p_via text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := current_setting('app.status_reason', true);
  v_id uuid;
  v_at timestamptz;
begin
  if p_company is null or p_lead is null then
    return;
  end if;
  -- only a lead the person may see (security check #4529 №1): a row may point at a lead of the company that is not his
  -- (an estimate's lead_id is held by the company only) — that link moves nothing. auth.uid() is still the caller here;
  -- a server job (no user) passes
  if auth.uid() is not null and not app.can_see_lead(p_lead) then
    return;
  end if;
  perform set_config('app.status_reason', 'work_started', true);
  -- the first reply: the time of the work, never in the future and never before the lead came (the time is the phone's)
  update public.leads l
     set status = 'contacted',
         first_response_at = coalesce(l.first_response_at, greatest(l.received_at, least(coalesce(p_at, now()), now()))),
         first_response_kind = coalesce(l.first_response_kind, 'manual')
   where l.id = p_lead and l.company_id = p_company and l.status = 'new' and l.deleted_at is null
  returning l.id, greatest(l.received_at, least(coalesce(p_at, now()), now())) into v_id, v_at;
  -- a reason set by a server function around this one stays its own
  perform set_config('app.status_reason', coalesce(v_reason, ''), true);
  if v_id is null then
    return;   -- not «new» (already further, closed, gone): nothing changes, a repeat writes nothing
  end if;
  insert into public.activities (company_id, subject_type, subject_id, kind, meta, at)
  values (p_company, 'lead', v_id, 'status',
          jsonb_build_object('from', 'new', 'to', 'replied', 'via', coalesce(nullif(btrim(p_via), ''), 'work')), v_at);
end;
$$;
revoke all on function app.lead_work_started(uuid, uuid, timestamptz, text) from public, anon, authenticated;

create or replace function app.tg_estimate_lead_work_started()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lead_id is not null and new.deleted_at is null
     and (tg_op = 'INSERT' or old.lead_id is distinct from new.lead_id) then
    perform app.lead_work_started(new.company_id, new.lead_id, new.created_at, 'estimate');
  end if;
  return null;
end;
$$;
revoke all on function app.tg_estimate_lead_work_started() from public, anon, authenticated;

create trigger t60_lead_work_started after insert or update of lead_id on public.estimates
  for each row execute function app.tg_estimate_lead_work_started();
