-- Two rules of the money rows (К1).
--
-- 1) expenses_insert: a new expense of sales goes to a job of their own deal (app.sales_foreign_job, #4986) or to none — the same
--    rule t12_expense_job_guard keeps when an expense changes its job, and the app keeps itself (data/salesForeign.ts).
--    The office, the tech, the subcontractor — as before (the function is false for them); expenses_update is not changed.
--    An older build's queued expense on another's job is refused (42501): a card «not recorded on the server», as any refusal;
--    so is a repeat of one already recorded there (a policy is checked before «on conflict do nothing»).
-- 2) t02_invoice_sent_at: sent_at says when the invoice went, by the server's clock (the last version — 20261222120000):
--      a draft has none; a void of a draft gives none;
--      born sent, or draft → sent — now() (the service: the date it gives, as in a restore; none given — now());
--      a sent one with a date — unchanged (t40_invoice_guard refuses a change; t30_guard_status — sent → draft);
--      an old sent one without a date — an ordinary change gives it none; a date a person sends on purpose is now() (with a void — none).
--    The trigger now fires on every change, not only of sent_at: a change of the status alone is a sending too.
--    Drafts that have a date lose it here; the date they had stays in audit_log (t90_audit is on).
-- rule16: a policy altered in place, a function by the same signature, a trigger of the same name; nothing the phones use goes away.
-- rule18: revoke all on the trigger function — nobody calls it.
-- Tests: supabase/tests/core_rls.sql T784, T785, T280, T433; upgrade/20261222150000_expense_insert_invoice_date.*.sql.

-- ---- 1. A new expense --------------------------------------------------------------------------------------------------------
alter policy expenses_insert on public.expenses
  with check (
    app.is_member(company_id)
    and (app.has_role(company_id, array['owner', 'admin', 'office'])
         or (amount_cents >= 0 and tax_cents >= 0
             -- no job: app.job_customer(null) is null, so no client either
             and (customer_id is null or customer_id = app.job_customer(job_id))
             and ((job_id is null and app.has_role(company_id, array['tech', 'sales']))
                  or (job_id is not null and (app.is_staff(company_id) or app.is_job_assignee(job_id))
                      and not app.sales_foreign_job(job_id))))));

-- ---- 2. When an invoice went ---------------------------------------------------------------------------------------------------
create or replace function app.tg_invoice_sent_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'draft' then
    new.sent_at := null;
  elsif tg_op = 'INSERT' or old.status = 'draft' then
    if new.status <> 'sent' then
      new.sent_at := null;                                   -- a void of a draft: it never went
    elsif auth.uid() is not null or new.sent_at is null then
      new.sent_at := now();
    end if;
  elsif auth.uid() is not null and old.sent_at is null and new.sent_at is not null then
    -- an old one without a date, given one; a void is not a sending
    new.sent_at := case when new.status = 'sent' then now() end;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_invoice_sent_at() from public, anon, authenticated;
drop trigger if exists t02_invoice_sent_at on public.invoices;
create trigger t02_invoice_sent_at before insert or update on public.invoices
  for each row execute function app.tg_invoice_sent_at();

-- the drafts there are: no date
do $$
declare n bigint;
begin
  update public.invoices set sent_at = null where status = 'draft' and sent_at is not null;
  get diagnostics n = row_count;
  raise notice '20261222150000: drafts with a date set to none: %', n;
end $$;
