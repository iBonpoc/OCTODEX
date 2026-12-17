-- #4530 (crm review #4498; docs/specs/20 §3): a missed call from the client is an incoming event of the lead. Until the
-- company has its own number (founder 17.12: after launch, #4552) a person marks it — «Клиент звонил — не взяли»: an
-- activity kind = call, direction = in, meta.outcome = no_answer (old app versions show it as a call «Не ответил» —
-- no new value they do not know, rule 16). An incoming call of a lead (kind = call only: a repeated intake, also «in», is
-- not this task's) moves leads.last_inbound_at (read by the app's «whose turn»: «Ответить» comes first again), never back,
-- never into the future (the time is the phone's); a lead in the trash or an event written already deleted — nothing.
-- Nothing else: the status, the first reply, call_attempts and the «no answer» push stay as they are
-- (app.tg_lead_first_response takes only outgoing events).
-- A definer, so the trigger does not depend on the caller's update rights on the lead (activities_insert — staff or
-- app.can_see_lead — has passed before an AFTER trigger runs; the lead is found by the event's own company). Rule 16: a new function and trigger only. Rule 18: for nobody.

create or replace function app.tg_lead_inbound()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.subject_type = 'lead' and new.kind = 'call' and new.direction = 'in' and new.deleted_at is null then
    update public.leads l
       set last_inbound_at = least(new.at, now())
     where l.id = new.subject_id and l.company_id = new.company_id and l.deleted_at is null
       and (l.last_inbound_at is null or l.last_inbound_at < least(new.at, now()));
  end if;
  return null;
end;
$$;
revoke all on function app.tg_lead_inbound() from public, anon, authenticated;

create trigger t61_lead_inbound after insert on public.activities
  for each row execute function app.tg_lead_inbound();
