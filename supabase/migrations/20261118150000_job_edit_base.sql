-- #795 PR-3 (К1): a job's edit made on an older copy (the offline queue, another phone) never silently writes over another
-- phone's edit — the same way as the client's (#795 PR-2, migration 20261118140000), not by row_version: jobs.row_version
-- moves with the server's own writes (a visit's status, job_done, the contract total recounted on every line, change orders,
-- a merge of clients) — comparing it would refuse edits nobody overlapped. The phone sends what it edited FROM:
--   * update_job_checked(id, set, was): the job's own fields (description, type, tax, category); a field another phone
--     changed meanwhile → 40001 row_version_conflict, nothing written. A field it does not change is not compared.
--   * set_job_tags with p_base: the tags the phone had; the server's set now must be it (or already the new one).
-- The write is the caller's own (security invoker) and names only the changed columns: the jobs triggers that fire «on update
-- of» a column (t13 tax rights, t16 category, t18 money, t19 the floor of the total) answer with their own codes, as for a
-- direct update — never as a conflict. Absent `was` / base (an older build) — as before, no check.
-- rule16: step 1 — the 2-argument set_job_tags stays for older builds (their queued ops); a later PR removes it.

-- ---- 1. A job's fields, each checked against the value it was edited from ---------------------------------------------
create or replace function public.update_job_checked(p_job_id uuid, p_set jsonb, p_was jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  c_cols constant text[] := array['description', 'job_type_id', 'tax_enabled', 'tax_rate_bps', 'tax_rate_ppm', 'service_category_id'];
  v_row jsonb;
  v_company uuid;
  v_k text;
  v_now text;
  v_sets text[] := '{}';
begin
  if jsonb_typeof(p_set) is distinct from 'object' or (p_was is not null and jsonb_typeof(p_was) <> 'object') then
    raise exception 'update_job_checked: bad arguments' using errcode = '22023';
  end if;
  for v_k in select jsonb_object_keys(p_set) union select jsonb_object_keys(coalesce(p_was, '{}'::jsonb)) loop
    if not v_k = any (c_cols) then
      raise exception 'update_job_checked: not a job field' using errcode = '22023';
    end if;
  end loop;
  -- each value its column's JSON type (a number never compared as «825.0» against «825»; an object never written as text)
  for v_k in select k from jsonb_object_keys(p_set) k loop
    -- (the case in brackets: plpgsql's IF takes the first THEN it meets)
    if jsonb_typeof(p_set -> v_k) <> 'null' and jsonb_typeof(p_set -> v_k) <> (case v_k when 'tax_enabled' then 'boolean'
         when 'tax_rate_bps' then 'number' when 'tax_rate_ppm' then 'number' else 'string' end) then
      raise exception 'update_job_checked: bad value' using errcode = '22023';
    end if;
  end loop;
  -- the row under the caller's RLS for update (jobs_update: staff); none — the same words whether it is gone or not theirs.
  -- «for no key update» — the lock the update itself takes (security-check №1): lines, visits, tags of the job never wait
  select to_jsonb(x), x.company_id into v_row, v_company from public.jobs x where x.id = p_job_id for no key update;
  if v_company is null then raise exception 'job not found' using errcode = 'P0002'; end if;
  -- the tax is the office's (t13): said before the check (security-check №2) — sales with an old value hear «only the
  -- office», not «changed on another phone», and never repeat an edit that cannot go
  -- only a tax column that changes (as t13): one sent unchanged (the basis points with ppm) never refuses an edit
  if exists (select 1 from unnest(array['tax_enabled', 'tax_rate_bps', 'tax_rate_ppm']) k
              where p_set ? k and (p_set ->> k) is distinct from (v_row ->> k))
     and not app.has_role(v_company, array['owner', 'admin', 'office']) then
    raise exception 'only the office changes the tax of a job' using errcode = '42501';
  end if;
  if p_was is not null then
    for v_k in select jsonb_object_keys(p_was) loop
      continue when not p_set ? v_k;
      v_now := v_row ->> v_k;
      if v_now is distinct from p_was ->> v_k and v_now is distinct from p_set ->> v_k then
        raise exception 'update_job_checked: the job was changed on another phone' using errcode = '40001', hint = 'row_version_conflict';
      end if;
    end loop;
  end if;
  -- the write: only the columns named, a listed name only (format %I), the value as a parameter
  for v_k in select k from jsonb_object_keys(p_set) k loop
    v_sets := v_sets || format('%I = ($1 ->> %L)::%s', v_k, v_k,
      case v_k when 'tax_enabled' then 'boolean' when 'tax_rate_bps' then 'int' when 'tax_rate_ppm' then 'int'
               when 'job_type_id' then 'uuid' when 'service_category_id' then 'uuid' else 'text' end);
  end loop;
  if array_length(v_sets, 1) > 0 then
    execute format('update public.jobs set %s where id = $2', array_to_string(v_sets, ', ')) using p_set, p_job_id;
  end if;
end;
$$;
revoke all on function public.update_job_checked(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.update_job_checked(uuid, jsonb, jsonb) to authenticated;

-- ---- 2. A job's tags, checked against the set the phone had -------------------------------------------------------------
create or replace function public.set_job_tags(p_job_id uuid, p_tag_ids uuid[], p_base uuid[])
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_company uuid;
  v_now uuid[];
  v_base uuid[];
  v_new uuid[];
begin
  -- the 2-argument save's own answers first: none / another company — «not found», not a conflict
  select company_id into v_company from public.jobs where id = p_job_id;
  if v_company is null then raise exception 'job not found' using errcode = 'P0002'; end if;
  if not app.is_staff(v_company) then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(cardinality(p_tag_ids), 0) > 100 or coalesce(cardinality(p_base), 0) > 100 then
    raise exception 'set_job_tags: too many tags' using errcode = '22023';
  end if;
  -- two saves of the same job's tags wait for each other (the check and the write of one never split by the other)
  perform pg_advisory_xact_lock(hashtextextended('tags:job:' || p_job_id::text, 0));
  if p_base is not null then
    -- sets: the order and repeats do not matter
    select coalesce(array_agg(distinct t.tag_id order by t.tag_id), '{}') into v_now from public.job_tags t where t.job_id = p_job_id;
    select coalesce(array_agg(distinct x order by x), '{}') into v_base from unnest(p_base) x;
    select coalesce(array_agg(distinct x order by x), '{}') into v_new from unnest(coalesce(p_tag_ids, '{}')) x;
    if v_now is distinct from v_base and v_now is distinct from v_new then
      raise exception 'set_job_tags: the tags were changed on another phone' using errcode = '40001', hint = 'row_version_conflict';
    end if;
  end if;
  perform public.set_job_tags(p_job_id, p_tag_ids);
end;
$$;
revoke all on function public.set_job_tags(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.set_job_tags(uuid, uuid[], uuid[]) to authenticated;
