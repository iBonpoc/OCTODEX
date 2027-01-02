-- #5482: the way back from migration 20261226870000. Only the items that still have exactly what it wrote: one changed by a person since is his. The
-- client's price follows by t32 (it is the one of before: cost, tax and markup are). Drafts are counted again by the app (#5461). Safe to run twice.
begin;
alter table public.catalog_item_costs disable trigger t98_group_cost;
select set_config('app.cost_source', 'supplier_tax', true);
update public.catalog_item_costs c set unit_cost_millicents = w.old_cost, vendor_tax_bps = w.old_tax_bps
  from app.list_price_tax_was w
 where w.item_id = c.item_id and w.company_id = c.company_id and c.unit_cost_millicents = w.new_cost and c.vendor_tax_bps = w.new_tax_bps;
alter table public.catalog_item_costs enable trigger t98_group_cost;
commit;
