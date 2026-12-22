-- #2009 (К1): the journal of an expense's changes, and which columns of it a person outside the office changes.
--
-- 1) t90_audit on public.expenses — as on invoices, payments and refunds: every insert and update is a row of audit_log, «was → now»
--    (docs/04-domain-model.md §0 «Аудит»), with who did it. The Trash writes deleted_at, so a deletion and a return are rows too.
--    Read by the owner and the admin of the company only (audit_log_select, unchanged); append-only (t01_append_only, unchanged).
-- 2) t12_expense_job_guard: sales move their expense to a job of their own deal (app.sales_foreign_job, #4986), as the app does
--    (data/salesForeign.ts). The tech — as before. Only a CHANGE of job_id is checked.
-- 3) t13_expense_columns: outside the office (owner, admin, office) an expense changes in what its screen edits — the sum, the
--    vendor, the category, the job (deletion — public.trash_items, as before). The app's writes stay as they are:
--    expense.add is «insert … on conflict do nothing» in every build, so a repeat updates nothing; the receipt goes in that same insert.
-- 4) an expense in the Trash is changed by nobody through the table; public.trash_restore returns it, as before.
-- The server's own functions (merge_customers, the Trash) run as their owner: 3 and 4 do not limit them (as t03, t08).
-- rule16: nothing renamed or dropped; no build of the app in people's hands updates an expense.
-- rule18: revoke all on the trigger functions — nobody calls them.
-- Tests: supabase/tests/core_rls.sql T2009, T207, T433; upgrade/20261222140000_expense_audit.*.sql.

-- ---- 1. The journal --------------------------------------------------------------------------------------------------------
drop trigger if exists t90_audit on public.expenses;
create trigger t90_audit after insert or update on public.expenses
  for each row execute function app.tg_audit();

-- ---- 2. Onto which job (20261114100000 + sales) ------------------------------------------------------------------------------
create or replace function app.tg_expense_job_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.job_id is not null and new.job_id is distinct from old.job_id and auth.uid() is not null
     and ((not app.is_staff(new.company_id) and not app.is_job_assignee(new.job_id))
          or app.sales_foreign_job(new.job_id)) then
    raise exception 'an expense goes only to a job of your own' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_expense_job_guard() from public, anon, authenticated;

-- ---- 3, 4. Which columns, and not in the Trash ---------------------------------------------------------------------------------
create or replace function app.tg_expense_columns()
returns trigger language plpgsql set search_path = '' as $$
declare
  -- what the screen edits, and what t10_service_fields writes itself
  v_free constant text[] := array['amount_cents', 'vendor', 'category', 'job_id', 'updated_at', 'updated_by', 'row_version'];
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if old.deleted_at is not null then
    raise exception 'an expense in the Trash is not changed' using errcode = '42501';
  end if;
  if not app.has_role(new.company_id, array['owner', 'admin', 'office'])
     and (to_jsonb(new) - v_free) is distinct from (to_jsonb(old) - v_free) then
    raise exception 'only the office changes this of an expense' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_expense_columns() from public, anon, authenticated;
drop trigger if exists t13_expense_columns on public.expenses;
create trigger t13_expense_columns before update on public.expenses
  for each row execute function app.tg_expense_columns();
