-- After #4665: the existing company has the plan nobody pays for (active / manual) and still writes; nobody is refused.
do $$ begin
  if not exists (select 1 from public.company_plans where company_id = 'cacc0000-0000-4000-8000-000000004665'
                   and status = 'active' and source = 'manual' and plan_key = 'company' and read_only_since is null) then
    raise exception 'upgrade: the existing company must get the plan active / manual';
  end if;
  if exists (select 1 from public.companies c where not app.company_writable(c.id)) then
    raise exception 'upgrade: after the migration no company is refused';
  end if;
end $$;
update public.customers set display_name = 'UPG4665 Client edited' where id = 'cacc0000-0000-4000-8000-0000000046c1';
-- the rows live in their own company, no main test counts it
\echo 'upgrade 20261118170000_company_plans ok'
