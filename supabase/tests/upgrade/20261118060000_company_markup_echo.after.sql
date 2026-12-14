-- After #4353: a company's row other than 15 % remembers the default as its earlier number, a 15 % row remembers nothing;
-- the item «as the company» keeps its 18 % and price; an old build's stale card at 15 % is an echo (the flag stays).
do $$
declare r record;
begin
  if (select previous_bps from public.company_cost_settings where company_id = 'cacc0000-0000-4000-8000-000000004353') <> array[1500]
     or (select previous_bps from public.company_cost_settings where company_id = 'cacc0000-0000-4000-8000-000000004354') <> '{}'::int[] then
    raise exception 'UPG4353 the earlier numbers of the rows already there are wrong';
  end if;
  if (select unit_price_cents from public.catalog_items where id = 'cacc0000-0000-4000-8000-0000000043d1') <> 1180
     or not (select markup_from_company from public.catalog_item_costs where item_id = 'cacc0000-0000-4000-8000-0000000043d1') then
    raise exception 'UPG4353 the item «as the company» moved';
  end if;
  update public.catalog_item_costs set markup_bps = 1500 where item_id = 'cacc0000-0000-4000-8000-0000000043d1';
  if not (select markup_from_company and markup_bps = 1800 from public.catalog_item_costs where item_id = 'cacc0000-0000-4000-8000-0000000043d1') then
    raise exception 'UPG4353 a stale 15 %% after the move turned the item «own»';
  end if;
  set local session_replication_role = replica;
  for r in select c.conrelid::regclass as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.companies'::regclass loop
    execute format('delete from %s where %I in (%L, %L)', r.tbl, r.col, 'cacc0000-0000-4000-8000-000000004353', 'cacc0000-0000-4000-8000-000000004354');
  end loop;
  delete from public.companies where id in ('cacc0000-0000-4000-8000-000000004353', 'cacc0000-0000-4000-8000-000000004354');
  set local session_replication_role = origin;
end $$;
\echo 'UPG4353 earlier numbers filled, the stale echo keeps «as the company»'
