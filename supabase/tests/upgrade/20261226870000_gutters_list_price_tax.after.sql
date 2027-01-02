-- After 20261226870000 (#5482): the list's costs have the tax and the client's price follows; what was typed by hand is as it was.
do $$
declare v text;
begin
  select string_agg(format('%s:%s+%s=%s', right(i.id::text, 2), c.unit_cost_cents, coalesce(c.vendor_tax_bps::text, '-'), case when i.is_placeholder_price then 's' else i.unit_price_cents::text end), ' ' order by i.id) into v
    from public.catalog_items i join public.catalog_item_costs c on c.item_id = i.id where i.company_id = 'ca548200-0000-4000-8000-000000000001';
  if v is distinct from '01:212+1025=269 02:345+1025=380 03:300+0=300 04:300+0=300 05:693+0=s 06:120+1025=132 07:140+0=140 08:189+1025=208 09:150+1025=165 '
                     || '10:168+1025=213 11:168+1025=213 12:218+0=218 13:250+0=250 14:212+0=212 '
                     || '15:476+1025=525 16:620+0=868 17:1100+0=1100 18:198+1025=251 19:198+1025=251 '
                     || '20:192+1025=243 21:192+1025=243 22:6+1025=7 23:458+0=458 24:2700+0=9900 25:1354+0=1354 26:362+1025=459 27:362+0=416' then
    raise exception 'FAILED #5482: %', v;
  end if;
  if (select count(*) from public.catalog_cost_history where company_id = 'ca548200-0000-4000-8000-000000000001' and source = 'supplier_tax') <> 9 then raise exception 'FAILED #5482: the history has a row for each changed item'; end if;
  if exists (select 1 from public.catalog_price_recalc where company_id = 'ca548200-0000-4000-8000-000000000001') then raise exception 'FAILED #5482: a false «the price was replaced» card'; end if;
  if (select count(*) from pg_trigger where tgname in ('t98_group_cost', 't98_group_price') and tgenabled = 'O') <> 2 then raise exception 'FAILED #5482: a t98 is off'; end if;
  if (select tgenabled from pg_trigger where tgrelid = 'public.catalog_item_costs'::regclass and tgname = 't98_group_cost') <> 'O' then raise exception 'FAILED #5482: t98 is off'; end if;
  if (select string_agg(right(item_id::text, 2) || ':' || verdict, ' ' order by item_id) from app.list_price_tax_was where company_id = 'ca548200-0000-4000-8000-000000000001')
     is distinct from '01:tax 02:tax 06:tax 08:cost 10:tax 11:tax 18:cost 19:cost 26:tax' then raise exception 'FAILED #5482: what was kept for the way back'; end if;
  raise notice 'ok #5482: the list''s prices with the tax, the rest as it was';
end;
$$;
-- the way back: everything as it was; an item a person changed since is his
update public.catalog_item_costs set unit_cost_cents = 400 where item_id = '05482000-0000-4000-8000-000000000002';
\ir check_20261226870000_rollback.sql
do $$
declare v text;
begin
  select string_agg(format('%s: %s+%s=%s', right(b.id::text, 2), c.unit_cost_millicents, c.vendor_tax_bps, i.unit_price_cents), ' ' order by b.id) into v
    from public.upg5482_before b join public.catalog_items i on i.id = b.id join public.catalog_item_costs c on c.item_id = b.id
   where (i.unit_price_cents, c.unit_cost_millicents, c.vendor_tax_bps, c.markup_bps) is distinct from (b.unit_price_cents, b.unit_cost_millicents, b.vendor_tax_bps, b.markup_bps);
  if v is distinct from '02: 400000+1025=441' then raise exception 'FAILED #5482: the way back left %', v; end if;
  raise notice 'ok #5482: the way back';
end;
$$;
-- a second run never undoes what a person set since
update public.catalog_item_costs set vendor_tax_bps = 1025 where item_id = '05482000-0000-4000-8000-000000000001';
\ir check_20261226870000_rollback.sql
do $$ begin
  if (select vendor_tax_bps from public.catalog_item_costs where item_id = '05482000-0000-4000-8000-000000000001') <> 1025 then raise exception 'FAILED #5482: the second run undid a person''s tax'; end if;
end $$;
drop table public.upg5482_before;
