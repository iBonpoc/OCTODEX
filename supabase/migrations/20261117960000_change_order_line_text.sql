-- #3764 (security-check of #3754, 02.12.2026; the decision of the leader, shift 21): a change order line's `name` and
-- `description` are shown to the client on /p/ and in the PDF of a document the client signs. Characters that turn or hide
-- text there are refused (change_order_bad_doc), as the unit (20261117950000) and the decline reason (20261117890000):
--   * name — control characters (C0 and C1: U+0001–001F, U+007F–009F — listed, not [[:cntrl:]], so the locale of the
--     database never changes the rule and the phone's mirror is the same), U+061C, U+200B, U+200E–200F, U+2028–202E, U+2060, U+2066–2069, U+FEFF;
--   * description — the same, but a line break, a carriage return and a tab stay (a description has lines);
--   * U+200C / U+200D (zero-width non-joiner / joiner) stay in both: emoji sequences and some scripts need them.
-- A description, when present, is text or null. Old builds sending such a character get the refusal card (rule 6), rare.
-- Body: 20261117950000 (#3763, the latest app.change_order_count), one condition added. The same signature and revoke.
-- Test: core_rls.sql T573–T576.
create or replace function app.change_order_count(p_doc jsonb, p_tax_enabled boolean, p_ppm integer,
                                                  out doc jsonb, out costs jsonb, out amount bigint, out tax bigint)
language plpgsql immutable set search_path = '' as $$
declare
  l jsonb; q numeric; p numeric; amt bigint; sub bigint := 0; taxable bigint := 0; ids text[] := '{}'; id text;
  lines jsonb := '[]'::jsonb; c jsonb := '[]'::jsonb; inc boolean;
  cost_keys text[] := array['unitCostCents', 'unitCostMillicents', 'unitMaterialCostCents', 'purchaseTaxBps', 'markupBps', 'lineCostCents', 'costCents'];
begin
  if jsonb_typeof(p_doc) is distinct from 'object' or jsonb_typeof(p_doc -> 'lines') is distinct from 'array'
     or jsonb_array_length(p_doc -> 'lines') not between 1 and 200 or octet_length(p_doc::text) > 262144 then
    raise exception 'change order: a document with 1–200 lines is needed' using errcode = '22023', hint = 'change_order_bad_doc';
  end if;
  for l in select x.value from jsonb_array_elements(p_doc -> 'lines') x loop
    id := l ->> 'id';
    if jsonb_typeof(l) is distinct from 'object' or id is null or char_length(id) not between 1 and 64 or id = any (ids)
       or jsonb_typeof(l -> 'name') is distinct from 'string' or char_length(l ->> 'name') > 500
       or jsonb_typeof(l -> 'unitPriceCents') is distinct from 'number'
       or coalesce(jsonb_typeof(l -> 'quantity'), '') not in ('number', 'string')
       or (l ? 'taxable' and jsonb_typeof(l -> 'taxable') not in ('boolean', 'null'))
       -- #3754: the unit — none, null, or a short text («ea», «sq ft», «lin ft»): no control, zero-width, line-separator or
       -- direction characters (the class of 20261117950000, C0 and C1 listed instead of [[:cntrl:]] — #3764) — the client
       -- signs what the page shows
       or (l ? 'unit' and jsonb_typeof(l -> 'unit') <> 'null'
           and (jsonb_typeof(l -> 'unit') <> 'string' or char_length(l ->> 'unit') > 16
                or (l ->> 'unit') ~ ('[' || chr(1) || '-' || chr(31) || chr(127) || '-' || chr(159) || chr(1564) || chr(8203) || '-' || chr(8207) || chr(8288) || chr(65279)
                                      || chr(8232) || '-' || chr(8238) || chr(8294) || '-' || chr(8297) || ']')))
       -- #3764: the name and the description the client reads — nothing that turns or hides text (the description keeps
       -- its line breaks and tabs); U+200C / U+200D stay (emoji, scripts)
       or (l ->> 'name') ~ ('[' || chr(1) || '-' || chr(31) || chr(127) || '-' || chr(159) || chr(1564) || chr(8203) || chr(8206) || '-' || chr(8207)
                            || chr(8232) || '-' || chr(8238) || chr(8288) || chr(8294) || '-' || chr(8297) || chr(65279) || ']')
       or (l ? 'description' and jsonb_typeof(l -> 'description') not in ('string', 'null'))
       or coalesce(l ->> 'description', '') ~ ('[' || chr(1) || '-' || chr(8) || chr(11) || chr(12) || chr(14) || '-' || chr(31)
                            || chr(127) || '-' || chr(159) || chr(1564) || chr(8203) || chr(8206) || '-' || chr(8207) || chr(8232) || '-' || chr(8238)
                            || chr(8288) || chr(8294) || '-' || chr(8297) || chr(65279) || ']') then
      raise exception 'change order: a bad line' using errcode = '22023', hint = 'change_order_bad_doc';
    end if;
    ids := ids || id;
    begin
      q := trim(l ->> 'quantity')::numeric;
      p := (l ->> 'unitPriceCents')::numeric;
    exception when others then
      raise exception 'change order: a bad quantity or price' using errcode = '22023', hint = 'change_order_bad_doc';
    end;
    -- the quantity: no more than 4 decimals; whole cents; numeric(14,4) / 1e15 cents at most (as app.doc_line_amount)
    if q is null or p is null or q <> round(q, 4) or abs(q) >= 1e10 or p <> trunc(p) or abs(p) >= 1e15 or abs(q * p) >= 1e15 then
      raise exception 'change order: a bad quantity or price' using errcode = '22023', hint = 'change_order_bad_doc';
    end if;
    amt := round(q * p)::bigint;                           -- half away from zero (the engine's lineTotal)
    if coalesce(l -> 'clientVisible' = 'false'::jsonb, false) and p <> 0 then
      raise exception 'change order: a hidden line has no price' using errcode = '22023', hint = 'change_order_bad_doc';
    end if;
    inc := not coalesce(l -> 'isOptional' = 'true'::jsonb, false) or coalesce(l -> 'selected' = 'true'::jsonb, false);
    if inc then
      sub := sub + amt;
      if coalesce(l -> 'taxable' = 'true'::jsonb, false) then taxable := taxable + amt; end if;
    end if;
    if exists (select 1 from jsonb_object_keys(l) k where k = any (cost_keys)) then
      c := c || jsonb_build_object('line_id', id,
                                   'unit_cost_cents', case when jsonb_typeof(l -> 'unitCostCents') = 'number' then round((l ->> 'unitCostCents')::numeric) end,
                                   'unit_material_cost_cents', case when jsonb_typeof(l -> 'unitMaterialCostCents') = 'number' then round((l ->> 'unitMaterialCostCents')::numeric) end,
                                   'purchase_tax_bps', case when jsonb_typeof(l -> 'purchaseTaxBps') = 'number' then round((l ->> 'purchaseTaxBps')::numeric) end);
    end if;
    -- no cost in the document the tech and sales read — any key shaped as a cost (…CostCents, …CostMillicents, cost…, markup…,
    -- purchaseTax…, lineCost…), not only the known ones (security-check п.3); purchaseUnit / priceFromCost stay (re-check)
    lines := lines || jsonb_build_array((select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                                           from jsonb_each(l) e where e.key !~ '(^cost|Cost(Cents|Millicents)$|^markup|^purchaseTax|^lineCost)'));
  end loop;
  tax := case when p_tax_enabled then round(taxable::numeric * coalesce(p_ppm, 0) / 1000000)::bigint else 0 end;
  amount := sub + tax;
  doc := jsonb_build_object('lines', lines,
                            'tax', jsonb_build_object('enabled', p_tax_enabled, 'ratePpm', coalesce(p_ppm, 0),
                                                      'rateBps', round(coalesce(p_ppm, 0) / 100.0)::int, 'mode', 'added_on_top'));
  costs := c;
end;
$$;
revoke all on function app.change_order_count(jsonb, boolean, integer) from public, anon, authenticated;
