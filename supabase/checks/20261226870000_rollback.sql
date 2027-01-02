-- #5482: the way back from migration 20261226870000. Only the items that still have exactly what it wrote: one changed by a person since is his. Run it
-- once: what came back is taken off the list and a second run leaves it alone; what did not come back stays on the list (said at the end). The client's price follows by t32. Drafts are counted again by the
-- app (#5461). At the end: what did NOT come back (changed since, or its supplier has a tax, which the server keeps on his items: t13).
begin;
do $$
begin
  perform set_config('lock_timeout', '5s', true);
  for n in 1..50 loop
    begin
      lock table public.catalog_items, public.catalog_item_costs in share row exclusive mode nowait;
      exit;
    exception when lock_not_available then
      if n = 50 then raise; end if;
      perform pg_sleep(0.2);
    end;
  end loop;
  alter table public.catalog_item_costs disable trigger t98_group_cost;
  alter table public.catalog_items disable trigger t98_group_price;
  perform set_config('app.cost_source', 'supplier_tax', true);
  update public.catalog_item_costs c set unit_cost_millicents = w.old_cost, vendor_tax_bps = w.old_tax_bps
    from app.list_price_tax_was w
   where w.item_id = c.item_id and w.company_id = c.company_id and c.unit_cost_millicents = w.new_cost and c.vendor_tax_bps = w.new_tax_bps;
  perform set_config('app.cost_source', '', true);
  alter table public.catalog_item_costs enable trigger t98_group_cost;
  alter table public.catalog_items enable trigger t98_group_price;
  delete from app.list_price_tax_was w using public.catalog_item_costs c
   where w.item_id = c.item_id and c.unit_cost_millicents = w.old_cost and c.vendor_tax_bps is not distinct from w.old_tax_bps;
end;
$$;
commit;
select i.name, w.verdict, w.old_cost, w.old_tax_bps, c.unit_cost_millicents as cost_now, c.vendor_tax_bps as tax_now
  from app.list_price_tax_was w join public.catalog_items i on i.id = w.item_id join public.catalog_item_costs c on c.item_id = w.item_id order by i.name;
