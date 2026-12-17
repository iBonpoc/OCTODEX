-- After #611: the old job stays as it was; nobody but the server inserts a job; UPDATE by columns is untouched.
do $$ begin
  if not exists (select 1 from public.jobs where id = 'cacc0000-0000-4000-8000-0000000006e1' and title = 'UPG611 old job') then
    raise exception 'upgrade: the old job must stay';
  end if;
  if has_table_privilege('authenticated', 'public.jobs', 'INSERT') or has_table_privilege('anon', 'public.jobs', 'INSERT')
     or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'jobs' and policyname = 'jobs_insert') then
    raise exception 'upgrade: jobs — no insert right, no policy jobs_insert (rule 16 step 2)';
  end if;
  if not has_column_privilege('authenticated', 'public.jobs', 'description', 'UPDATE')
     or has_column_privilege('authenticated', 'public.jobs', 'contract_total_cents', 'UPDATE') then
    raise exception 'upgrade: jobs — update by columns stays';
  end if;
end $$;
-- the rows live in their own company, no main test counts it
\echo 'upgrade 20261118160000_jobs_revoke_insert ok'
