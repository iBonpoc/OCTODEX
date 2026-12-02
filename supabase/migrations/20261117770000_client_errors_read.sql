-- #1555, spec 78 PR-3 (§5, §3.5 Б3/Ж7): reading the app's error reports before the panel (stage 6).
--   * platform.errors_summary(p_days) — the groups WITH their texts (message, route, the first frames): for Studio and the
--     future panel only. The texts passed the white list of PR-1, still nobody reads them through the API.
--   * platform.errors_counts(p_days) — the same groups with NUMBERS only: fingerprint, kind, the newest version and build,
--     records, companies, people, first and last seen. The daily CI task reads this one: the repository is public, so the
--     task never shows anything the app sent (Б3) — no message, stack, route, company or person.
-- People are counted only on rows with a company (a newcomer's rows are not «people» — Б3). Both functions: no grant to any
-- API role (rule 18); CI runs the query as the database owner through the Management API with the release key.
-- Rule 16: new functions only.

create or replace function platform.errors_summary(p_days int default 7)
returns table (
  fingerprint text, kind text, message text, route text, top_frames text,
  records bigint, companies bigint, people bigint, first_at timestamptz, last_at timestamptz,
  app_version text, build int
) language sql stable security definer set search_path = '' as $$
  with g as (
    select e.*, row_number() over (partition by e.fingerprint order by e.last_at desc, e.id desc) as rn
      from platform.client_errors e
     where e.last_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 30))
  )
  select g.fingerprint,
         max(g.kind),
         max(g.message) filter (where g.rn = 1),
         max(g.route) filter (where g.rn = 1),
         max(array_to_string((string_to_array(g.stack, E'\n'))[1:3], E'\n')) filter (where g.rn = 1),
         sum(g.count)::bigint,
         count(distinct g.company_id)::bigint,
         count(distinct g.user_id) filter (where g.company_id is not null)::bigint,
         min(g.first_at), max(g.last_at),
         max(g.app_version) filter (where g.rn = 1),
         max(g.build) filter (where g.rn = 1)
    from g
   group by g.fingerprint
   order by count(distinct g.company_id) desc, sum(g.count) desc, max(g.last_at) desc
   limit 200
$$;
revoke all on function platform.errors_summary(int) from public, anon, authenticated, service_role;

create or replace function platform.errors_counts(p_days int default 7)
returns table (
  fingerprint text, kind text, app_version text, build int,
  records bigint, companies bigint, people bigint, first_at timestamptz, last_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select s.fingerprint, s.kind, s.app_version, s.build, s.records, s.companies, s.people, s.first_at, s.last_at
    from platform.errors_summary(p_days) s
$$;
revoke all on function platform.errors_counts(int) from public, anon, authenticated, service_role;
