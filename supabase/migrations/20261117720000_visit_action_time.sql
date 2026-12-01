-- #866 (X-06): the time of the signature and of «work started» is the moment of the action on the phone, not the moment
-- the offline queue reached the server (a visit signed offline at 10:00 and sent at 17:00 says 10:00). As en_route_at
-- (migration 20261105360000, П3c): the phone sends its time with the change; the server checks it.
-- Rules for everyone with a user (service role, cron and server functions are free):
--   * only the first setting is checked here (null → a time); a change of a time already set stays refused by
--     app.tg_visit_steps (t40_visit_steps, core migration) — not touched;
--   * a time the server cannot believe becomes now() instead of a refusal (a refusal would jam the offline queue): later
--     than now() + 5 min (phone clock), earlier than the visit was created, or older than 3 days (the longest an offline
--     phone is expected to hold a step). An old build sends now() itself — as before;
--   * order: the signature is never before the work started — a signature time before work_started_at becomes now().
--   The phone time can still be shaded inside that window; the status journal keeps the server time for a check.
-- Runs before t40_visit_steps (names sort). Test: supabase/tests/core_rls.sql T476.

create or replace function app.tg_visit_action_at()
returns trigger language plpgsql set search_path = '' as $$
declare
  floor_at timestamptz;
begin
  if auth.uid() is null then return new; end if;
  floor_at := greatest(case when tg_op = 'UPDATE' then old.created_at else new.created_at end, now() - interval '3 days');
  if new.work_started_at is not null and (tg_op = 'INSERT' or old.work_started_at is null)
     and (new.work_started_at > now() + interval '5 minutes' or new.work_started_at < floor_at) then
    new.work_started_at := now();
  end if;
  if new.signed_at is not null and (tg_op = 'INSERT' or old.signed_at is null) then
    if new.signed_at > now() + interval '5 minutes' or new.signed_at < floor_at
       or (new.work_started_at is not null and new.signed_at < new.work_started_at) then
      new.signed_at := now();
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_visit_action_at() from public, anon, authenticated;

drop trigger if exists t08_visit_action_at on public.visits;
create trigger t08_visit_action_at before insert or update on public.visits
  for each row execute function app.tg_visit_action_at();
