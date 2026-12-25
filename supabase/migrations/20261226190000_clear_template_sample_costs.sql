-- #5275 (the rest of #5146, 20261226180000): an estimate template keeps the cost of its lines beside it (estimate_template_line_costs). One saved
-- from an estimate with a made-up cost of a Gutters sample still holds it: the template's editor shows it, and a new estimate takes it when the
-- item is gone from the price list (features/estimateTemplate.ts: templateForEdit, fromTemplate).
--  - Only a material line on an item still a sample (is_placeholder_price), made by the module (attributes.part), with no cost of its own; a
--    deleted item too.
--  - Only a cost that is the sample price of that very part (apps/mobile: gutters/canvas/testRates.ts by the part's section; the numbers here are
--    of the past and never change), as it is or with the item's supplier tax: the item lost its made-up cost, there is nothing else to compare with.
--    The parts «inside the foot» (hangers, screws, sealant) had $0: it goes too, as from the drafts there. A typed cost that is exactly the part's
--    sample is not told from it: «no cost» is said, never a wrong profit. Any other cost stays, a sample of another part too.
--  - No template's document (prices, names) is touched. The line's item is read from the document.
-- Data only: no column, no function (rule 16 — an older phone reads «no cost», as for any line without one). A phone reads this table whole on
-- every pull, so the templates' row_version stays: an open editor does not hear «changed on another phone». A phone that renames or archives a
-- template before its next pull may send the old cost back: accepted, a one-off.
-- rule16: small (tens of templates per company). The templates are locked first, in one order: a save of a template (it takes its row, then its
-- costs) waits for the end instead of a deadlock, and a cost typed at the same moment is seen.
do $$
declare
  n int;
begin
  perform set_config('lock_timeout', '5s', true);
  perform 1 from public.estimate_templates order by id for no key update;
  delete from public.estimate_template_line_costs k
   using public.estimate_templates t, public.catalog_items i left join public.catalog_item_costs c on c.item_id = i.id and c.company_id = i.company_id,
         lateral jsonb_path_query(t.doc, 'lax $.options[*].lines[*]') l,
         lateral unnest(case when lower(btrim(i.unit)) = 'ft' then
                          case i.attributes ->> 'part' when 'gutter' then array[1000] when 'downspout' then array[900] when 'rain_chain' then array[900]
                               when 'guard_run' then array[800] when 'guard' then array[800] when 'drain' then array[500] else array[0] end
                          else
                          case when i.attributes ->> 'part' in ('end_cap', 'miter', 'strip_miter', 'slip_joint', 'expansion_joint') then array[1500]
                               when i.attributes ->> 'part' in ('extension', 'splash_block', 'flex', 'drain_adapter', 'splash_pan') then array[800]
                               when i.attributes ->> 'part' in ('downspout', 'elbow', 'offset') then array[600]
                               when i.attributes ->> 'part' in ('splash_guard', 'end_outlet', 'outlet', 'reducer', 'funnel', 'conductor_head', 'y_funnel',
                                                                'leader_head', 'diverter', 'eave_box', 'wye', 'rain_chain_adapter') then array[500]
                               when i.attributes ->> 'part' = 'anchor' then array[0, 25] -- $0 before #4704
                               else array[0] end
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
