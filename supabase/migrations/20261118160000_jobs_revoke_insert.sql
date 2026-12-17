-- rule16: step 2 (INSERT into public.jobs by the app and the policy jobs_insert; step 1 — 20261107040000_jobs_write_rights, from that build the app inserts no job)
-- #611 (К1, этап 0 — #611 комментарий руководителя 17.12.2026): a job is made only by the server — create_job, execute_estimate
-- and the other security definer functions (their owner bypasses the table rights and RLS, so they are not touched here).
-- Before: authenticated kept `insert` on public.jobs and the policy jobs_insert (owner, admin, office, sales) only for old
-- builds that inserted the job of lead.book / lead.visit / estimate.deposit themselves. The app has not inserted a job since
-- 07.11 (apps/mobile/src/cloud/ops.ts: jobs — select and update only; the old queued ops replay without a job). A build older
-- than that with such an op still queued gets 42501 → a refusal (outboxRetry.classify), the op is dropped after its tries and
-- the phone reloads the server's data (the visit is not booked, the deposit shows as due again) — never written past the checks.
-- UPDATE stays by columns (20261107040000, 20261112210000); app.tg_job_write_guard stays as it is: its INSERT branch is now
-- reachable only by trusted roles (it lets them through), its UPDATE branch still guards the columns the app may change.
-- anon had no right on jobs (core: revoke all … from anon, authenticated); revoking it again changes nothing and says so.
-- Test: core_rls.sql T765–T768.

revoke insert on public.jobs from anon, authenticated;
drop policy if exists jobs_insert on public.jobs;
