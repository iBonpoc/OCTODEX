-- After 20261226180000 (#5146): the made-up costs are gone, everything else is as it was.
do $$
declare v text; n bigint;
begin
  select string_agg(right(i.id::text, 1), ',' order by i.id) into v from public.catalog_items i join public.catalog_item_costs c on c.item_id = i.id
   where i.company_id = 'ca518000-0000-4000-8000-000000000001' and c.unit_cost_cents is null and c.unit_cost_millicents is null and not i.price_from_cost;
  if v is distinct from '1,2,6' then raise exception 'FAILED #5146: cleared items % (want 1,2,6)', v; end if;
  -- the real ones, the neighbour of the group (7) too: cost, tax, markup as they were; and of the cleared — the price, tax and markup
  if exists (select 1 from public.upg5146_before b join public.catalog_items i on i.id = b.id join public.catalog_item_costs c on c.item_id = b.id
              where (i.unit_price_cents, c.vendor_tax_bps, c.markup_bps, c.markup_from_company) is distinct from (b.unit_price_cents, b.vendor_tax_bps, b.markup_bps, b.markup_from_company)
                 or (right(b.id::text, 1) in ('3', '4', '5', '7') and c.unit_cost_cents is distinct from b.unit_cost_cents)) then
    raise exception 'FAILED #5146: a price, a tax, a markup or a real cost changed';
  end if;
  if (select unit_price_cents from public.upg5146_before where right(id::text, 1) = '1') <> 1902 then raise exception 'FAILED #5146: the test data is not as meant ($15 + 10.25 %% + 15 %%)'; end if;
  -- the lines: only the made-up ones of the draft (1, 2); typed (3), real (4, 5), sent (6), locked (7) stay
  select string_agg(right(lc.line_item_id::text, 1) || ':' || lc.unit_cost_cents, ',' order by lc.line_item_id) into v
    from public.estimate_line_costs lc where lc.company_id = 'ca518000-0000-4000-8000-000000000001';
  if v is distinct from '3:500,4:1500,5:1361,6:1654,7:1654' then raise exception 'FAILED #5146: line costs %', v; end if;
  if exists (select 1 from public.estimate_line_items where company_id = 'ca518000-0000-4000-8000-000000000001' and unit_price_cents <> 1902) then raise exception 'FAILED #5146: a line price changed'; end if;
  -- the group's trigger is back
  if (select tgenabled from pg_trigger where tgrelid = 'public.catalog_item_costs'::regclass and tgname = 't98_group_cost') <> 'O' then raise exception 'FAILED #5146: t98 is off'; end if;
  -- the cost a person writes later: the price with the supplier's tax and the company's markup, as for any item
  update public.catalog_item_costs set unit_cost_cents = 2000 where item_id = '05180000-0000-4000-8000-000000000001';
  select unit_price_cents into n from public.catalog_items where id = '05180000-0000-4000-8000-000000000001';
  if n <> 2536 then raise exception 'FAILED #5146: the price of a cost typed later % (want 2536 = $20 + 10.25 %% + 15 %%)', n; end if;
  raise notice 'ok #5146: made-up sample costs cleared, the rest as it was';
end;
$$;
drop table public.upg5146_before;
