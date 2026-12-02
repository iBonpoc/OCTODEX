-- #1555, spec 78 PR-1 (K1, stage 1): the app's own error reports — no third party (founder 01.12.2026, #3312).
-- The phone cleans an error (type, code, route template, stack frames without values) and sends a batch to
-- public.report_client_errors; the server works out the person and the company, cleans again by a WHITE LIST (spec 78
-- §3.5 Б2), computes the fingerprint, folds repeats into a counter, keeps the limits (Б4) and 30 days (§3.4).
--   * schema platform (new, outside the API: config.toml [api] lists only public) — read by nobody through the API;
--     the summary for CI / the panel comes in PR-3 as a function with its own grant (§3.5 Ж7).
--   * platform.client_errors — one row per fingerprint × company × person × version × day; a repeat adds to «count».
--   * erasing (Б1): the person's rows go with the account (auth.users cascade + the profile marked deleted), a closed
--     company's rows go with it (closed_at set, or the company row deleted — cascade).
-- Rule 16: everything is new (step 1); old phones never call the function. Rule 18: the RPC for authenticated only,
-- every helper for nobody.

-- ---- 0. Schema ---------------------------------------------------------------------------------------------------------
create schema if not exists platform;
comment on schema platform is 'Platform-level service data (not published through the API); spec 45 §3';
revoke all on schema platform from public, anon, authenticated;

-- ---- 1. Table ----------------------------------------------------------------------------------------------------------
create table platform.client_errors (
  id           uuid primary key default public.uuid_generate_v7(),
  day          date not null default ((now() at time zone 'utc')::date),
  first_at     timestamptz not null default now(),
  last_at      timestamptz not null default now(),
  company_id   uuid references public.companies (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  app_version  text not null check (app_version = 'other' or app_version ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'),
  build        int check (build between 0 and 1000000),
  platform     text not null check (platform in ('ios', 'android', 'web', 'other')),
  os           text not null check (os = 'other' or os ~ '^[0-9]{1,3}(\.[0-9]{1,3}){0,2}$'),
  route        text check (char_length(route) <= 120),
  kind         text not null check (kind in ('js', 'render', 'outbox', 'sync')),
  message      text check (char_length(message) <= 300),
  stack        text check (char_length(stack) <= 4000),
  fingerprint  text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  count        bigint not null default 1 check (count >= 1)
);
create unique index client_errors_fold_uq on platform.client_errors
  (fingerprint, (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid)), user_id, app_version, day);
create index client_errors_company_idx on platform.client_errors (company_id) where company_id is not null;
create index client_errors_user_idx on platform.client_errors (user_id);
create index client_errors_last_at_idx on platform.client_errors (last_at);
-- a row never moves to another company (T59)
create trigger t11_company_id_immutable before update on platform.client_errors
  for each row execute function app.tg_company_id_immutable();
revoke all on platform.client_errors from public, anon, authenticated, service_role;
alter table platform.client_errors enable row level security;
alter table platform.client_errors force row level security;
-- no policy for an API role: nobody reads or writes it through the API (Ж4). The definer functions below run as postgres:
-- under force RLS they work even without BYPASSRLS (as push_devices / push_prefs)
create policy client_errors_select_server on platform.client_errors for select to postgres
  using (current_user not in ('authenticated', 'anon'));
create policy client_errors_insert_server on platform.client_errors for insert to postgres
  with check (current_user not in ('authenticated', 'anon'));
create policy client_errors_update_server on platform.client_errors for update to postgres
  using (current_user not in ('authenticated', 'anon')) with check (current_user not in ('authenticated', 'anon'));
create policy client_errors_delete_server on platform.client_errors for delete to postgres
  using (current_user not in ('authenticated', 'anon'));

-- the size of the table by kind of row — the ceilings of Б4 without count(*) (kept by the triggers below)
create table app.client_errors_size (
  with_company boolean primary key,
  n            bigint not null default 0
);
insert into app.client_errors_size (with_company, n) values (false, 0), (true, 0);
revoke all on app.client_errors_size from public, anon, authenticated;

create or replace function app.tg_client_errors_size()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('DELETE', 'UPDATE') then
    update app.client_errors_size s set n = greatest(s.n - g.k, 0)
      from (select (company_id is not null) as wc, count(*) as k from gone group by 1) g where s.with_company = g.wc;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update app.client_errors_size s set n = s.n + g.k
      from (select (company_id is not null) as wc, count(*) as k from came group by 1) g where s.with_company = g.wc;
  end if;
  return null;
end;
$$;
revoke all on function app.tg_client_errors_size() from public, anon, authenticated;
create trigger client_errors_size_ins after insert on platform.client_errors
  referencing new table as came for each statement execute function app.tg_client_errors_size();
create trigger client_errors_size_del after delete on platform.client_errors
  referencing old table as gone for each statement execute function app.tg_client_errors_size();
create trigger client_errors_size_upd after update on platform.client_errors
  referencing old table as gone new table as came for each statement execute function app.tg_client_errors_size();

-- ---- 2. Limits and retention (one function per value, as app.retention_years) -----------------------------------------
create or replace function app.client_errors_retention_days()
returns int language sql immutable set search_path = '' as $$ select 30 $$;
revoke all on function app.client_errors_retention_days() from public, anon, authenticated;

-- the ceilings of the table: rows with no company and rows of companies, apart (Б4)
create or replace function app.client_errors_max_rows(p_with_company boolean)
returns bigint language sql immutable set search_path = '' as $$
  select case when p_with_company then 100000 else 10000 end::bigint
$$;
revoke all on function app.client_errors_max_rows(boolean) from public, anon, authenticated;

-- ---- 3. Cleaning: the second line (the first is the white list in the RPC, Б2) ----------------------------------------
-- emails, uuids, client links, the query and the fragment of an address, quoted strings, phones and runs of 6+ digits;
-- control characters out before cutting; cut by characters
create or replace function app.scrub_error_text(p_text text, p_max int default 300)
returns text language plpgsql immutable security definer set search_path = '' as $$
declare
  t text := p_text;
begin
  if t is null then
    return null;
  end if;
  t := left(t, 20000);
  t := regexp_replace(t, '[[:cntrl:]]+', ' ', 'g');
  t := regexp_replace(t, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '<email>', 'g');
  t := regexp_replace(t, '[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}', '<id>', 'g');
  t := regexp_replace(t, '/([pf])/[A-Za-z0-9_-]+', '/\1/<t>', 'g');
  t := regexp_replace(t, '[?#][^[:space:])\]]*', '', 'g');
  t := regexp_replace(t, '"[^"]*"|''[^'']*''|`[^`]*`|«[^»]*»|“[^”]*”', '<s>', 'g');
  t := regexp_replace(t, '\(?[0-9]{3}\)?[ .-]?[0-9]{3}[ .-]?[0-9]{4}', '<n>', 'g');
  t := regexp_replace(t, '[0-9]{6,}', '<n>', 'g');
  t := btrim(regexp_replace(t, ' {2,}', ' ', 'g'));
  return nullif(left(t, greatest(coalesce(p_max, 300), 1)), '');
end;
$$;
revoke all on function app.scrub_error_text(text, int) from public, anon, authenticated;

-- a route as a template: segments [a-z0-9-], [param] or (group); anything else (an id, a number, an email, a name) → [id]
create or replace function app.client_error_route(p_route text)
returns text language plpgsql immutable security definer set search_path = '' as $$
declare
  seg text;
  v_out text := '';
  n int := 0;
begin
  if p_route is null then
    return null;
  end if;
  p_route := split_part(split_part(left(p_route, 400), '?', 1), '#', 1);
  if p_route !~ '^/' then
    return null;
  end if;
  foreach seg in array string_to_array(substr(p_route, 2), '/') loop
    continue when seg = '';
    n := n + 1;
    exit when n > 12;
    if seg ~ '^[a-z][a-z0-9-]{0,39}$' and seg !~ '[0-9]{4,}' then
      v_out := v_out || '/' || seg;
    elsif seg ~ '^\[(\.\.\.)?[A-Za-z][A-Za-z0-9]{0,29}\]$' or seg ~ '^\([a-z][a-z0-9-]{0,29}\)$' then
      v_out := v_out || '/' || seg;
    else
      v_out := v_out || '/[id]';
    end if;
  end loop;
  return left(case when v_out = '' then '/' else v_out end, 120);
end;
$$;
revoke all on function app.client_error_route(text) from public, anon, authenticated;

-- stack frames «identifier @ path:line[:column]», ASCII only; anything else is thrown away (Б2). Up to 15 frames.
create or replace function app.client_error_stack(p_stack text)
returns text[] language plpgsql immutable security definer set search_path = '' as $$
declare
  v_line text;
  frames text[] := '{}';
  m text[];
begin
  if p_stack is null then
    return frames;
  end if;
  foreach v_line in array string_to_array(left(p_stack, 8000), E'\n') loop
    exit when cardinality(frames) >= 15;
    m := regexp_match(btrim(v_line), '^([A-Za-z_$][A-Za-z0-9_$.]{0,79}|<anonymous>) @ ([A-Za-z0-9_./\[\]()-]{1,160}):([0-9]{1,7})(:[0-9]{1,7})?$');
    continue when m is null;
    frames := frames || (coalesce(app.scrub_error_text(m[1], 80), '?') || ' @ ' || coalesce(app.scrub_error_text(m[2], 160), '?')
                         || ':' || m[3] || coalesce(m[4], ''));
  end loop;
  return frames;
end;
$$;
revoke all on function app.client_error_stack(text) from public, anon, authenticated;

-- the fingerprint: kind | message | the first 3 frames WITHOUT line numbers (they move from build to build)
create or replace function app.client_error_fingerprint(p_kind text, p_message text, p_frames text[])
returns text language sql immutable security definer set search_path = '' as $$
  select encode(pg_catalog.sha256(convert_to(
           coalesce(p_kind, '') || '|' || coalesce(p_message, '') || '|'
           || coalesce((select string_agg(regexp_replace(f, ':[0-9]+(:[0-9]+)?$', ''), E'\n' order by i)
                          from unnest(p_frames[1:3]) with ordinality as x(f, i)), ''),
           'UTF8')), 'hex')
$$;
revoke all on function app.client_error_fingerprint(text, text, text[]) from public, anon, authenticated;

-- ---- 4. The intake ------------------------------------------------------------------------------------------------------
-- p_items: a JSON array of up to 20 objects {kind, message, stack, route, app_version, build, platform, os, company_id}.
-- Returns how many were taken; never says why one was not (over a limit, a bad kind, a foreign company → its company is null).
-- Never raises with anything sent (Ж2): a wrong body is «0 taken».
create or replace function public.report_client_errors(p_items jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_member  boolean;
  it        jsonb;
  v_kind    text;
  v_msg     text;
  v_frames  text[];
  v_route   text;
  v_ver     text;
  v_build   int;
  v_plat    text;
  v_os      text;
  v_cid     uuid;
  v_hint    text;
  v_fp      text;
  v_new     boolean;
  v_keys    text[];
  v_lims    int[];
  v_taken   int := 0;
begin
  if v_uid is null or p_items is null or jsonb_typeof(p_items) <> 'array' or octet_length(p_items::text) > 65536 then
    return 0;
  end if;
  -- a deleted account (or a token outliving its user) writes nothing
  if not exists (select 1 from auth.users u where u.id = v_uid)
     or exists (select 1 from public.users u where u.id = v_uid and u.deleted_at is not null) then
    return 0;
  end if;
  v_member := exists (select 1 from public.memberships m
                       where m.user_id = v_uid and m.status = 'active' and m.deleted_at is null);

  for it in select x from jsonb_array_elements(p_items) with ordinality as e(x, i) where i <= 20 order by i loop
    continue when jsonb_typeof(it) <> 'object';
    v_kind := it ->> 'kind';
    continue when v_kind is null or v_kind not in ('js', 'render', 'outbox', 'sync');

    -- white list first (Б2), the cleaning second
    v_msg := btrim(left(it ->> 'message', 400));
    if v_msg is not null and v_msg !~ '^[A-Za-z][A-Za-z0-9_]{0,40}(: [A-Za-z0-9_. ·]{0,60})?$' then
      v_msg := null;
    end if;
    v_msg := app.scrub_error_text(v_msg, 300);
    v_frames := app.client_error_stack(it ->> 'stack');
    v_route := app.client_error_route(it ->> 'route');
    v_ver := case when left(it ->> 'app_version', 20) ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$' then it ->> 'app_version' else 'other' end;
    v_build := case when left(it ->> 'build', 20) ~ '^[0-9]{1,7}$' and (it ->> 'build')::int <= 1000000
                    then (it ->> 'build')::int end;
    v_plat := case when it ->> 'platform' in ('ios', 'android', 'web') then it ->> 'platform' else 'other' end;
    v_os := case when left(it ->> 'os', 20) ~ '^[0-9]{1,3}(\.[0-9]{1,3}){0,2}$' then it ->> 'os' else 'other' end;

    -- the company: a hint taken only if I am its active member (spec 78 О3); else none
    v_cid := null;
    v_hint := left(it ->> 'company_id', 40);
    if v_hint ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and app.is_member(v_hint::uuid) then
      v_cid := v_hint::uuid;
    end if;

    -- the fingerprint is the server's; one sent is ignored (С5)
    v_fp := app.client_error_fingerprint(v_kind, v_msg, v_frames);

    v_new := not exists (select 1 from platform.client_errors c
                          where c.fingerprint = v_fp
                            and coalesce(c.company_id, '00000000-0000-0000-0000-000000000000'::uuid)
                                = coalesce(v_cid, '00000000-0000-0000-0000-000000000000'::uuid)
                            and c.user_id = v_uid and c.app_version = v_ver
                            and c.day = (now() at time zone 'utc')::date);
    -- the ceiling of the table (a new row only; a repeat grows a counter, not the table)
    continue when v_new and (select s.n from app.client_errors_size s where s.with_company = (v_cid is not null))
                            >= app.client_errors_max_rows(v_cid is not null);

    -- the limits (Б4): a hit on EVERY record taken, a repeat too
    if v_member then
      v_keys := array['client_err_user:' || v_uid];
      v_lims := array[60];
      if v_cid is not null then
        v_keys := v_keys || ('client_err_company:' || v_cid);
        v_lims := v_lims || 300;
      end if;
    else
      -- no active membership: a fresh sign-up is not a way around the limits
      v_keys := array['client_err_user:' || v_uid, 'client_err_nocompany_user:' || v_uid, 'client_err_nocompany:all'];
      v_lims := array[60, 5, 200];
    end if;
    if not exists (select 1 from platform.client_errors c where c.fingerprint = v_fp) then
      v_keys := v_keys || 'client_err_new_fingerprint:all'::text;
      v_lims := v_lims || 500;
    end if;
    continue when app.rate_take(v_keys, v_lims, interval '1 hour') is not null;

    insert into platform.client_errors as c
      (company_id, user_id, app_version, build, platform, os, route, kind, message, stack, fingerprint)
    values
      (v_cid, v_uid, v_ver, v_build, v_plat, v_os, v_route, v_kind, v_msg,
       nullif(left(array_to_string(v_frames, E'\n'), 4000), ''), v_fp)
    on conflict (fingerprint, (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid)), user_id, app_version, day)
    do update set count = c.count + 1, last_at = now(),
                  build = coalesce(excluded.build, c.build), route = coalesce(c.route, excluded.route);
    v_taken := v_taken + 1;
  end loop;
  return v_taken;
end;
$$;
revoke all on function public.report_client_errors(jsonb) from public, anon;
grant execute on function public.report_client_errors(jsonb) to authenticated;

-- ---- 5. Erasing with the account and the company (Б1) ------------------------------------------------------------------
create or replace function app.tg_client_errors_erase_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from platform.client_errors where user_id = new.id;
  return null;
end;
$$;
revoke all on function app.tg_client_errors_erase_user() from public, anon, authenticated;
create trigger client_errors_erase_user after update of deleted_at on public.users
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function app.tg_client_errors_erase_user();

create or replace function app.tg_client_errors_erase_company()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from platform.client_errors where company_id = new.id;
  return null;
end;
$$;
revoke all on function app.tg_client_errors_erase_company() from public, anon, authenticated;
create trigger client_errors_erase_company after update of closed_at on public.companies
  for each row when (old.closed_at is null and new.closed_at is not null)
  execute function app.tg_client_errors_erase_company();

-- ---- 6. Retention: 30 days, nightly ------------------------------------------------------------------------------------
create or replace function app.purge_client_errors()
returns void language sql security definer set search_path = '' as $$
  delete from platform.client_errors where last_at < now() - make_interval(days => app.client_errors_retention_days());
$$;
revoke all on function app.purge_client_errors() from public, anon, authenticated;

do $$
begin
  if to_regnamespace('cron') is not null then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = $1' using 'client-errors-purge';
    execute $q$select cron.schedule('client-errors-purge', '37 5 * * *', 'select app.purge_client_errors()')$q$;
  end if;
end;
$$;
