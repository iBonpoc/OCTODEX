-- #4353 (К1, from #2437 А, the director's remark on #4336): an old build's stale offline write must not turn a material
-- «as the company» into «own markup».
--
-- The case: an old build (it does not know markup_from_company) saved an item's card offline while the company's number was
-- 15 %; the owner changes the number to 18 % (t32 moves the item to 1800); the old build's queued upsert arrives later with
-- markup_bps 1500. t14 (20261118050000) read it as «the writer chose its own markup» (1500 ≠ the row's 1800 and ≠ the
-- company's 1800) and dropped the flag: the item silently became «own 15 %».
--
-- * company_cost_settings.previous_bps int[]: the company's earlier numbers, newest first, at most 10. Written only by t13
--   below (the app's grant on this table names its columns: material_markup_bps only). Before a company's row existed its
--   number was the default 1500 — so a first row other than 1500 remembers {1500}.
-- * t14 again (the body of 20261118050000, one branch more): the flag kept and another number sent — when that number is one
--   of the company's earlier ones, it is an echo of a stale card, not a choice: the flag stays and the company's number wins.
--   Any other number is the writer's own markup, as before. A price group's spread is never an echo (one price per group).
-- * The risk, accepted (#4353): a person on an old build who sets an own markup equal to an earlier company number keeps the
--   item «as the company». The new build changes «as the company» / «own» only through catalog_set_markup_from_company
--   (it turns the flag off explicitly; t14 returns before this branch).
-- * Rows already there: previous_bps = {1500} where the number is not 1500 (every company started at the default); filled
--   before t13 exists, so no trigger has to be switched off. A company that changed its number more than once since
--   20261118050000 (before this one) remembers only {1500}: its stale card at an in-between number still turns «own» —
--   both migrations go out in one window (#4353).
-- Rights (rules 18, rule16): both new functions (t13's and the reader) revoked from public, anon, authenticated; a new column
-- with a default, nothing renamed or dropped.
-- Tests: supabase/tests/core_rls.sql T666–T675; upgrade/20261118060000_company_markup_echo.{before,after}.sql.

-- ---- the company's earlier numbers ------------------------------------------------------------------------------------
alter table public.company_cost_settings add column if not exists previous_bps int[] not null default '{}';
alter table public.company_cost_settings drop constraint if exists company_cost_settings_previous_bps_check;
alter table public.company_cost_settings add constraint company_cost_settings_previous_bps_check
  check (cardinality(previous_bps) <= 10 and array_position(previous_bps, null) is null);

-- rows already there: they all started at the default. Before t13 exists (an update of this column alone fires nothing:
-- t32 follows material_markup_bps only)
update public.company_cost_settings set previous_bps = array[1500]
 where material_markup_bps is distinct from 1500 and previous_bps = '{}';

-- t13 (before t32 «follow», before t14 of the catalog — another table): the number changes → the old one is remembered
-- invoker: it reads NEW and OLD only (security check of #4353, п.3)
create or replace function app.tg_company_markup_previous()
returns trigger language plpgsql set search_path = '' as $$
declare v_old int;
begin
  if tg_op = 'INSERT' then
    -- before the row the default was in force; the client never writes this column (no grant), the server alone fills it
    new.previous_bps := case when new.material_markup_bps is distinct from 1500 then array[1500] else '{}'::int[] end;
    return new;
  end if;
  -- an update that does not change the number keeps the list as it was (whatever was sent for it)
  if new.material_markup_bps is not distinct from old.material_markup_bps then
    new.previous_bps := old.previous_bps;
    return new;
  end if;
  v_old := old.material_markup_bps;
  -- newest first, each number once, never the new one, at most 10
  new.previous_bps := (select coalesce(array_agg(x order by f), '{}'::int[])
                         from (select x, min(ord) as f from unnest(array[v_old] || old.previous_bps) with ordinality as u(x, ord)
                                where x is distinct from new.material_markup_bps group by x order by f limit 10) d);
  return new;
end;
$$;
revoke all on function app.tg_company_markup_previous() from public, anon, authenticated;
drop trigger if exists t13_company_markup_previous on public.company_cost_settings;
create trigger t13_company_markup_previous before insert or update on public.company_cost_settings
  for each row execute function app.tg_company_markup_previous();

-- the company's earlier numbers (none without a row: the default was never changed). Called by t14 below.
create or replace function app.company_markup_previous(p_company uuid)
returns int[] language sql stable security definer set search_path = '' as $$
  select coalesce((select s.previous_bps from public.company_cost_settings s where s.company_id = p_company), '{}'::int[]);
$$;
revoke all on function app.company_markup_previous(uuid) from public, anon, authenticated;

-- ---- t14: an echo of an earlier company number keeps «as the company» ------------------------------------------------
-- the body of 20261118050000 with one branch more (no other open PR changes it — checked 13.12.2026)
create or replace function app.tg_markup_from_company()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_co int;
begin
  if not new.markup_from_company then
    return new;
  end if;
  v_co := app.company_material_markup_bps(new.company_id);
  -- the flag kept, another number sent: the writer chose its own markup (an old build's card, a group's spread) — unless the
  -- number is one the company had before: a stale card of an old build, queued before the number changed (#4353). A price
  -- group's spread (t98 under app.price_group_spreading) is never an echo: a neighbour's own markup that happens to equal an
  -- earlier company number is that neighbour's choice — the group keeps one price (code review of #4353)
  if tg_op = 'UPDATE' and old.markup_from_company
     and new.markup_bps is distinct from old.markup_bps and new.markup_bps is distinct from v_co
     and not (coalesce(current_setting('app.price_group_spreading', true), '') = ''
              and coalesce(new.markup_bps = any(app.company_markup_previous(new.company_id)), false)) then
    new.markup_from_company := false;
    return new;
  end if;
  new.markup_bps := v_co;
  return new;
end;
$$;
revoke all on function app.tg_markup_from_company() from public, anon, authenticated;
