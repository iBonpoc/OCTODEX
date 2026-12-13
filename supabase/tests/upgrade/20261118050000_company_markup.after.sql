-- After #2437 А: the old rows stay «own markup» (flag false), their prices do not move, no settings row is made; the
-- company's number reads 15 % and changing it moves nothing of these rows.
do $$
declare r record;
begin
  if exists (select 1 from public.catalog_item_costs where company_id = 'cacc0000-0000-4000-8000-000000002437' and markup_from_company) then
    raise exception 'UPG2437 an old row became «as the company»';
  end if;
  if (select string_agg(unit_price_cents::text, ',' order by id) from public.catalog_items where company_id = 'cacc0000-0000-4000-8000-000000002437') <> '1100,1000' then
    raise exception 'UPG2437 an old price moved';
  end if;
  if exists (select 1 from public.company_cost_settings where company_id = 'cacc0000-0000-4000-8000-000000002437')
     or app.company_material_markup_bps('cacc0000-0000-4000-8000-000000002437') <> 1500 then
    raise exception 'UPG2437 the company''s number is not the default 15 %%';
  end if;
  insert into public.company_cost_settings (company_id, material_markup_bps) values ('cacc0000-0000-4000-8000-000000002437', 2500);
  if (select string_agg(unit_price_cents::text, ',' order by id) from public.catalog_items where company_id = 'cacc0000-0000-4000-8000-000000002437') <> '1100,1000' then
    raise exception 'UPG2437 the company''s number moved an «own» price';
  end if;
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I = %L', r.tbl, r.col, 'cacc0000-0000-4000-8000-000000002437');
  end loop;
  delete from public.companies where id = 'cacc0000-0000-4000-8000-000000002437';
  set local session_replication_role = origin;
end $$;
\echo 'UPG2437 old markups stay their own, prices unchanged'
