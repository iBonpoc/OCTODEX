-- #5008 Ж2 (security check of #4999): app.meta_without_money looked at the top-level keys only — a sum nested in a journal
-- entry's meta ({"invoice": {"total_cents": …}}, an array of lines with prices) reached a salesman on another person's
-- deal. Now the whole meta is walked: a money key is taken out at any depth, objects and arrays inside are cleaned too.
-- The same key rule as before (20261220180000): long money words anywhere in a key, the short ones as a whole part.
-- activities_select and public.sales_foreign_activities call this function: both follow without a change of their own
-- (a nested sum now makes the entry «with money» for the policy, and the reader gives it without that sum).
-- Rule 16: the body of the function (same signature) and a new two-argument helper. Rule 18: revoke all from public, anon; execute to
-- authenticated (the policy calls it), repeated.
-- Review of this migration (security check): no unbounded recursion (a meta 1000 levels deep would stop every salesman's
-- read of the journal — «stack depth limit exceeded»), no copy of the object per key (quadratic). So: one pass per level
-- (jsonb_object_agg / jsonb_agg), and below 32 levels an object or array is dropped whole — treated as money.
create or replace function app.meta_without_money(p_meta jsonb, p_depth int)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p_meta) in ('object', 'array') and (p_depth >= 32 or p_depth < 0) then
      case jsonb_typeof(p_meta) when 'object' then '{}'::jsonb else '[]'::jsonb end
    when jsonb_typeof(p_meta) = 'object' then
      coalesce((select jsonb_object_agg(x.key, app.meta_without_money(x.value, p_depth + 1))
                  from jsonb_each(p_meta) as x
                 where x.key !~* '(cents|total|amount|price|cost|balance|deposit|discount|margin|markup)'
                   and x.key !~* '(^|_)(tax|paid|owed?|bps|ppm|rate|fees?|credit|sum)(_|$)'
                   and x.key !~ '(Tax|Paid|Owe|Bps|Ppm|Rate|Fee|Credit|Sum)'), '{}'::jsonb)
    when jsonb_typeof(p_meta) = 'array' then
      coalesce((select jsonb_agg(app.meta_without_money(x.value, p_depth + 1) order by x.ord)
                  from jsonb_array_elements(p_meta) with ordinality as x(value, ord)), '[]'::jsonb)
    else p_meta
  end;
$$;
revoke all on function app.meta_without_money(jsonb, int) from public, anon;
grant execute on function app.meta_without_money(jsonb, int) to authenticated;

-- the one-argument door the policy and the reader call (same signature as 20261220180000)
create or replace function app.meta_without_money(p_meta jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select app.meta_without_money(p_meta, 0);
$$;
revoke all on function app.meta_without_money(jsonb) from public, anon;
grant execute on function app.meta_without_money(jsonb) to authenticated;
