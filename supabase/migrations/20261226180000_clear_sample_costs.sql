-- #5146 (founder 23.12: «Вот у них нет себестоимости… Но написано только, что без цены»; the leader's «да» 24.12): the cost a build before
-- #5273 made up for a Gutters material with no row in the price list — the sample price (or $0) — is taken away; since #5273 none is made.
--  - Only an item still a sample (is_placeholder_price: anything a person types takes the mark off), made by the module (attributes.part),
--    whose cost is one of the module's sample prices for its unit (apps/mobile: gutters/canvas/testRates.ts; the numbers here are of the
--    past and never change). A real cost, a supplier's tax, the markup («as the company» too) and the client's price stay.
--  - Then the lines of draft estimates on those items, only where the line's cost is that item's made-up one. A typed cost stays; a sent,
--    signed or locked estimate is not touched; no price of a line changes. The line's item is read from the document (`calc_inputs`): the app
--    never fills estimate_line_items.catalog_item_id.
-- Data only: no column, no function (rule 16 — an older phone reads «no cost», as for any item without one).
-- rule16: small (an update of the sample items only — tens per company; both price list tables are locked first, to the end of the
-- transaction: a cost typed at the same moment is seen or waits, never wiped. The phones write the two in either order, so both are taken at
-- once or not at all (nowait, again in 0.2 s, up to 10 s): no deadlock. Not taken — the migration fails whole and is run again)
do $$
declare
  v_items int;
  v_lines int;
begin
  perform set_config('lock_timeout', '5s', true);
  for n in 1..50 loop
    begin
      lock table public.catalog_items, public.catalog_item_costs in share row exclusive mode nowait;
      exit;
    exception when lock_not_available then -- what was taken of the two is given back
      if n = 50 then raise; end if;
      perform pg_sleep(0.2);
    end;
  end loop;
  create temporary table made_up on commit drop as
  select i.id as item_id, i.company_id,
         app.item_price_millicents(c.unit_cost_millicents, c.vendor_tax_bps, 0) as line_cost_cents
    from public.catalog_items i
    join public.catalog_item_costs c on c.item_id = i.id and c.company_id = i.company_id
   where i.kind = 'material' and i.is_placeholder_price
     and nullif(btrim(i.attributes ->> 'part'), '') is not null
     and case lower(btrim(i.unit))
           when 'ft' then c.unit_cost_millicents in (0, 500000, 800000, 900000, 1000000)
           when 'ea' then c.unit_cost_millicents in (0, 25000, 500000, 600000, 800000, 1500000)
           when 'lb' then c.unit_cost_millicents = 0
           else false
         end;

  -- the lines first, while the item's made-up cost is known
  delete from public.estimate_line_costs lc
   using public.estimate_line_items li, public.estimate_options o, public.estimate_versions v, public.estimates e, made_up m,
         lateral jsonb_path_query(v.calc_inputs, 'lax $.options[*].lines[*]') d
   where li.id = lc.line_item_id and li.company_id = lc.company_id
     and o.id = li.option_id and v.id = o.version_id and e.id = v.estimate_id
     and d ->> 'id' = li.id::text and d ->> 'catalogItemId' = m.item_id::text and m.company_id = li.company_id
     and e.status = 'draft' and v.locked_at is null and v.sent_at is null
     and li.line_group = 'material' and lc.unit_cost_cents = m.line_cost_cents;
  get diagnostics v_lines = row_count;

  -- without t98: one item's change goes to its whole price group, and an old group may hold a neighbour with a real cost of its own (#5182)
  alter table public.catalog_item_costs disable trigger t98_group_cost;
  perform set_config('app.cost_source', 'module', true);
  update public.catalog_item_costs c set unit_cost_millicents = null
    from made_up m where m.item_id = c.item_id and m.company_id = c.company_id;
  get diagnostics v_items = row_count;
  perform set_config('app.cost_source', '', true);
  alter table public.catalog_item_costs enable trigger t98_group_cost;

  raise notice 'sample costs cleared: % items, % draft lines', v_items, v_lines;
end;
$$;
