-- #3360: the old form now asks for a captcha, the old webhook does not; the old form still opens
do $$
begin
  if not (select captcha_required from public.intake_endpoints where id = 'c4770000-0000-4000-8000-0000000000c3') then
    raise exception 'T477 upgrade: an existing form asks for a captcha';
  end if;
  if (select captcha_required from public.intake_endpoints where id = 'c4770000-0000-4000-8000-0000000000c4') then
    raise exception 'T477 upgrade: an existing webhook does not';
  end if;
  if (app.intake_form_info(repeat('5', 64)) ->> 'company') is distinct from 'T477 upgrade co' then
    raise exception 'T477 upgrade: the old form still opens';
  end if;
end $$;
-- cleanup: every row of the test company, children first, without triggers (as 20261108233000)
do $$
declare r record;
begin
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'c4770000-0000-4000-8000-0000000000c1');
  end loop;
  delete from public.companies where id = 'c4770000-0000-4000-8000-0000000000c1';
  set local session_replication_role = origin;
end $$;
\echo 'upgrade 20261117730000_intake_captcha_on ok'
