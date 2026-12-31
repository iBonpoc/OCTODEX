-- After #5555 PR 6: the old files and the underlay are as they were, the wide check is validated, a copy is let in, an element still names its measurement.
insert into public.files (company_id, kind, measurement_id) values ('cadd0000-0000-4000-8000-000000005555', 'drawing', '9edd0000-0000-4000-8000-000000005555');
do $$
begin
  if (select count(*) from public.files where id in ('f5550000-0000-4000-8000-000000005551', 'f5550000-0000-4000-8000-000000005552', 'f5550000-0000-4000-8000-000000005553') and deleted_at is null and row_version = 1) <> 3
     or (select underlay ->> 'photoId' from public.gutter_measurements where id = '9edd0000-0000-4000-8000-000000005555') is distinct from 'f5550000-0000-4000-8000-000000005551'
     or not exists (select 1 from pg_constraint where conrelid = 'public.files'::regclass and conname = 'files_measurement_kind_check' and convalidated)
     or not exists (select 1 from pg_constraint where conrelid = 'public.files'::regclass and conname = 'files_element_measurement_check')
     or exists (select 1 from pg_constraint where conrelid = 'public.files'::regclass and conname = 'files_measurement_shape_check') then
    raise exception 'FAILED: #5555 upgrade — old files untouched, the wide check in place of the narrow one';
  end if;
  -- no old row breaks the check that is not scanned
  if exists (select 1 from public.files where element_id is not null and measurement_id is null) then
    raise exception 'FAILED: #5555 upgrade — a file of an element without its measurement';
  end if;
end $$;
update public.gutter_measurements set underlay = null where id = '9edd0000-0000-4000-8000-000000005555';
delete from public.files where company_id = 'cadd0000-0000-4000-8000-000000005555';
delete from public.gutter_measurements where company_id = 'cadd0000-0000-4000-8000-000000005555';
\echo '#5555 upgrade: a measurement holds the copy of its photo, old files untouched ok'
