-- #5275 (the rest of #5146, 20261226180000): an estimate template keeps the cost of its lines beside it (estimate_template_line_costs). One saved
-- from an estimate with a made-up cost of a Gutters sample handed it to every new estimate, since the item itself has none now
-- (features/estimateTemplate.ts, fromTemplate).
--  - Only a material line on an item still a sample (is_placeholder_price), made by the module (attributes.part), with no cost of its own.
--  - Only a cost that is one of the module's sample prices for the item's unit (the list of 20261226180000), as it is or with the item's supplier
--    tax: the item lost its made-up cost, so there is nothing else to compare with. $0 too, as in the drafts there: it is what the module wrote
--    for the parts «inside the foot». A cost typed that is exactly the sample is not told from it: «no cost» is said, never a wrong profit.
--  - Any other cost stays, and every template's document (prices, names) is not touched. The line's item is read from the document.
-- Data only: no column, no function (rule 16 — an older phone reads «no cost», as for any line without one). A phone reads this table whole on
-- every pull, so the templates' row_version stays: an open builder does not hear «changed on another phone».
-- rule16: small (tens of templates per company). No table lock: a cost typed at the same moment changes the row, and the delete checks the
-- row's cost again after it.
do $$
declare
  n int;
begin
  perform set_config('lock_timeout', '5s', true);
  delete from public.estimate_template_line_costs k
   using public.estimate_templates t, public.catalog_items i left join public.catalog_item_costs c on c.item_id = i.id and c.company_id = i.company_id,
         lateral jsonb_path_query(t.doc, 'lax $.options[*].lines[*]') l,
         lateral unnest(case lower(btrim(i.unit))
                          when 'ft' then array[0, 500, 800, 900, 1000]
                          when 'ea' then array[0, 25, 500, 600, 800, 1500]
                          when 'lb' then array[0]
                          else array[]::int[]
                        end) sample
   where t.id = k.template_id and t.company_id = k.company_id
     and l ->> 'id' = k.line_id and l ->> 'group' = 'material'
     and i.company_id = k.company_id and i.id::text = lower(l ->> 'catalogItemId')
     and i.kind = 'material' and i.is_placeholder_price and nullif(btrim(i.attributes ->> 'part'), '') is not null
     and c.unit_cost_millicents is null
     and k.unit_cost_millicents in (sample * 1000, app.item_price_millicents(sample * 1000, c.vendor_tax_bps, 0) * 1000);
  get diagnostics n = row_count;
  raise notice 'sample costs cleared: % template lines', n;
end;
$$;
