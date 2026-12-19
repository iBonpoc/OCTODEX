-- After #3371 PR-C: nothing changes for a company that writes — the page may sign; memberships carry the guard.
do $$ begin
  if not app.company_sign_open('cacc0000-0000-4000-8000-000000003371') then
    raise exception 'upgrade: a company that writes signs by its links';
  end if;
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.memberships'::regclass and t.tgname = 't00_tariff_guard') then
    raise exception 'upgrade: memberships carry the tariff guard';
  end if;
end $$;
\echo 'upgrade 20261118180000_unpaid_portal ok'
