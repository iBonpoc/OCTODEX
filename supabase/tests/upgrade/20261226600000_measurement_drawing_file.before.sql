-- Before #5555 PR 6: a measurement with a photo, a photo of its element and its underlay; a file with no measurement; a copy (kind 'drawing') is still refused.
insert into public.companies (id, name) values ('cadd0000-0000-4000-8000-000000005555', 'Upgrade Drawing Copy Co');
insert into public.gutter_measurements (id, company_id, label) values ('9edd0000-0000-4000-8000-000000005555', 'cadd0000-0000-4000-8000-000000005555', 'Old (test)');
insert into public.gutter_measurement_elements (id, measurement_id, company_id, kind) values ('9fdd0000-0000-4000-8000-000000005555', '9edd0000-0000-4000-8000-000000005555', 'cadd0000-0000-4000-8000-000000005555', 'run');
insert into public.files (id, company_id, kind, measurement_id, element_id) values
  ('f5550000-0000-4000-8000-000000005551', 'cadd0000-0000-4000-8000-000000005555', 'photo', '9edd0000-0000-4000-8000-000000005555', null),
  ('f5550000-0000-4000-8000-000000005552', 'cadd0000-0000-4000-8000-000000005555', 'photo', '9edd0000-0000-4000-8000-000000005555', '9fdd0000-0000-4000-8000-000000005555'),
  ('f5550000-0000-4000-8000-000000005553', 'cadd0000-0000-4000-8000-000000005555', 'document', null, null);
update public.gutter_measurements set underlay = '{"photoId":"f5550000-0000-4000-8000-000000005551","corners":[[1,1],[9,1],[9,9],[1,9]],"paper":"letter"}'::jsonb where id = '9edd0000-0000-4000-8000-000000005555';
do $$
begin
  insert into public.files (company_id, kind, measurement_id) values ('cadd0000-0000-4000-8000-000000005555', 'drawing', '9edd0000-0000-4000-8000-000000005555');
  raise exception 'FAILED: before the migration a measurement held a copy already';
exception when check_violation then null;
end $$;
