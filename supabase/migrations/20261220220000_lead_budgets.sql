-- #4994 (К1): the budget a client named for a lead — only to whom the lead's money belongs.
-- The founder's rule В4 (#2116/#2121): sales see the sums of their own estimates and leads only. Sales see every lead of the
-- company (#2075: they work all leads and calls), so the budget moves out of `leads` into a satellite with its own RLS — as
-- the lead's cost did (`lead_costs`, 20261104100000; a column revoke would break `select *` of older builds, .claude/rules/db.md).
--   * public.lead_budgets: owner / admin / office read every budget; anyone else — the budget of a lead that is his
--     (not a subcontractor): assigned to him, or assigned to nobody and made by him — the rule of a salesman's deal
--     (app.sales_deal_estimate, t00_sales_lead_owner, 20261117560000): a lead passed to another is no longer his.
--   * Every build keeps writing `leads.budget_cents` (insert and update; the offline queue is unchanged). The trigger
--     t45_lead_budget moves the value into the satellite and leaves the column empty, so `leads` never shows a budget.
--     What a write means: a number > 0 — the budget; 0 — «no budget» (clear it; the app sends 0 from now on, leadCols.ts);
--     null — nothing (keep). The lead's request form sends `budget_cents = null` on every save when it shows no budget
--     (LeadParts.tsx): an older build shows none any more (it reads the empty column), so its null must not wipe the
--     budget the office set (rule 16) — nor can sales clear another's this way. A write by one who may not see the budget
--     (sales on another's lead) is dropped; the other fields of the same save are kept and the queue does not stop.
--   * The budgets already there move into the satellite; `leads` is updated with its own triggers off (no updated_at /
--     row_version bump: every phone would download every lead again).
-- Older builds read `leads.budget_cents` and see no budget from now on (only web for now; phones — #4698).
-- rule16: the column `leads.budget_cents` stays (step 2 — a separate PR, once no build reads it).

-- ---- 1. The satellite ----------------------------------------------------------------------------------------------------
create table if not exists public.lead_budgets (
  lead_id      uuid primary key,
  company_id   uuid not null references public.companies (id),
  budget_cents bigint not null check (budget_cents >= 0),
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  deleted_at timestamptz, row_version bigint not null default 1,
  -- deferred: the trigger writes it BEFORE the new lead's row is in `leads` (checked at the end of the transaction)
  foreign key (company_id, lead_id) references public.leads (company_id, id) deferrable initially deferred
);
create index if not exists lead_budgets_company_id_lead_id_fk_idx on public.lead_budgets (company_id, lead_id);
select app.attach_standard_triggers('public.lead_budgets');
-- the company's tariff guard, as on every table of a company (20261118170000; T772)
create trigger t00_tariff_guard before insert or update or delete on public.lead_budgets
  for each row execute function app.tg_tariff_guard();
alter table public.lead_budgets enable row level security;
alter table public.lead_budgets force row level security;

-- Who sees the budget of a lead. Definer: `leads` is under RLS, and a policy subquery on it would see less (db.md).
-- The cheap role check first; then the lead's own person (the rule of a salesman's deal).
create or replace function app.can_see_lead_budget(p_company_id uuid, p_lead_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.has_role(p_company_id, array['owner', 'admin', 'office'])
      or (app.is_member(p_company_id) and not app.has_role(p_company_id, array['subcontractor'])
          and exists (select 1 from public.leads l
                       where l.id = p_lead_id and l.company_id = p_company_id
                         and (l.assigned_to = auth.uid() or (l.assigned_to is null and l.created_by = auth.uid()))));
$$;
revoke all on function app.can_see_lead_budget(uuid, uuid) from public, anon, authenticated;
grant execute on function app.can_see_lead_budget(uuid, uuid) to authenticated;

create policy lead_budgets_select on public.lead_budgets for select to authenticated
  using (app.can_see_lead_budget(company_id, lead_id));
-- No insert / update / delete for the app: only the trigger below writes (one way in, the same rule for every build).
revoke all on public.lead_budgets from public, anon, authenticated;
grant select on public.lead_budgets to authenticated;
-- the trigger runs as postgres: under force RLS it works even without BYPASSRLS (as push_prefs, 20261107110000)
create policy lead_budgets_select_server on public.lead_budgets for select to postgres
  using (current_user not in ('authenticated', 'anon'));
create policy lead_budgets_insert_server on public.lead_budgets for insert to postgres
  with check (current_user not in ('authenticated', 'anon'));
create policy lead_budgets_update_server on public.lead_budgets for update to postgres
  using (current_user not in ('authenticated', 'anon')) with check (current_user not in ('authenticated', 'anon'));
create policy lead_budgets_delete_server on public.lead_budgets for delete to postgres
  using (current_user not in ('authenticated', 'anon'));

-- ---- 2. Every write of leads.budget_cents goes to the satellite ----------------------------------------------------------
-- BEFORE INSERT, and BEFORE UPDATE only when the statement sets budget_cents (UPDATE OF fires on the column being in SET,
-- even with the same value: the column is always empty, so a 0 or a number is always a change to look at).
-- Definer: the app has no right to write the satellite itself. Who may: the server (no user), owner / admin / office, and
-- the lead's own person (the rule above; for a change — as the lead was before it), and for a NEW lead the one making
-- it. Anyone else (sales on another's lead): the budget part of the write is dropped, the rest is saved.
-- INSERT fires BEFORE its ON CONFLICT (db.md): an «insert» with the id of a lead that is already there (the app's
-- `upsert … ignoreDuplicates`, a replay of the offline queue, or anyone sending another's id — of his company or not)
-- writes no budget; a DO UPDATE then comes as an UPDATE with its real OLD and a NEW without the budget (EXCLUDED is
-- already emptied here) — null, so the budget is kept. A new lead's budget never overwrites a row.
create or replace function app.tg_lead_budget()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_own boolean;
  v_may boolean;
begin
  if new.budget_cents is null then      -- nothing to write (an older build's empty form, a DO UPDATE of an upsert)
    return new;
  end if;
  if new.budget_cents < 0 then          -- the column's own check would not see it (emptied below)
    raise exception 'a budget is not negative' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' and new.budget_cents = 0 then   -- a new lead without a budget
    new.budget_cents := null;
    return new;
  end if;
  if tg_op = 'INSERT' and exists (select 1 from public.leads l where l.id = new.id) then
    new.budget_cents := null;
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- a new lead: the one making it writes the budget the client named, whoever it is assigned to (a new lead goes to the
    -- company's default person — app/features/leadAssignee.ts); writing is no leak: he reads it only if the lead is his
    v_own := new.created_by = v_uid;
  else
    v_own := old.assigned_to = v_uid or (old.assigned_to is null and old.created_by = v_uid);
  end if;
  v_may := v_uid is null
        or app.has_role(new.company_id, array['owner', 'admin', 'office'])
        or (coalesce(v_own, false) and app.is_member(new.company_id) and not app.has_role(new.company_id, array['subcontractor']));
  if v_may then
    if tg_op = 'INSERT' then
      insert into public.lead_budgets (lead_id, company_id, budget_cents)
      values (new.id, new.company_id, new.budget_cents)
      on conflict (lead_id) do nothing;
    elsif new.budget_cents = 0 then
      delete from public.lead_budgets where lead_id = new.id and company_id = new.company_id;
    else
      insert into public.lead_budgets (lead_id, company_id, budget_cents)
      values (new.id, new.company_id, new.budget_cents)
      on conflict (lead_id) do update set budget_cents = excluded.budget_cents, deleted_at = null
        where public.lead_budgets.company_id = excluded.company_id;
    end if;
  end if;
  new.budget_cents := null;
  return new;
end;
$$;
revoke all on function app.tg_lead_budget() from public, anon, authenticated;

drop trigger if exists t45_lead_budget on public.leads;
create trigger t45_lead_budget before insert or update of budget_cents on public.leads
  for each row execute function app.tg_lead_budget();

-- ---- 3. The budgets already there ---------------------------------------------------------------------------------------
-- rule16: small (an update of only the leads that have a budget — a few per company; DISABLE TRIGGER takes a lock on
-- `leads` held to the end of the migration's transaction — short; the phones' writes wait for it, none fails; in one
-- block, all or nothing)
do $$
begin
  insert into public.lead_budgets (lead_id, company_id, budget_cents, created_at, created_by)
  select id, company_id, budget_cents, created_at, created_by from public.leads where budget_cents > 0
  on conflict (lead_id) do nothing;
  alter table public.leads disable trigger user;
  update public.leads set budget_cents = null where budget_cents is not null;
  alter table public.leads enable trigger user;
  if exists (select 1 from public.leads where budget_cents is not null) then
    raise exception 'leads.budget_cents still has values — they must all be in lead_budgets';
  end if;
end;
$$;
