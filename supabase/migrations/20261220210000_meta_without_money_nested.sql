-- #5008 Ж2 (security check of #4999): app.meta_without_money looked at the top-level keys only — a sum nested in a journal
-- entry's meta ({"invoice": {"total_cents": …}}, an array of lines with prices) reached a salesman on another person's
-- deal. Now the whole meta is walked: a money key is taken out at any depth, objects and arrays inside are cleaned too.
-- What is not caught: a sum without a key (`[["Gutter", 1200]]`) — the server writes none such into meta (its triggers
-- write named keys), and a staff member's own free meta is the office's words (as the free text of an estimate).
-- Review of the director (security check, 20.12): the policy called a SQL function per NODE of the meta (with
-- `set search_path` it is not inlined): 200k keys — 2.9 s, an array of 1M numbers — 12 s, 300k objects — 34 s, per row,
-- for every salesman's read of the journal; and any staff member or tech may write a meta of any size. So:
--   (а) the size of a meta is bounded: 32 KB of text (check added NOT VALID, then validated: the live table has none
--       bigger — checked by the director on 20.12 before the merge);
--   (б) the policy and the reader ask ONE boolean per row — app.meta_has_money: a jsonpath walk inside the database (C),
--       bounded to the first 32 levels (rows from before the check may be of any depth: an unbounded `$.**` stops
--       with «stack depth limit exceeded» on a meta 16 000 levels deep); an object or array below 32 levels counts as
--       money, as the cleaning drops it. The
--       cleaning function (one pass per level, below 32 levels dropped) runs only in the reader's select list, only for
--       rows that have money.
-- The key rule (both the function and the jsonpath — T5008 checks they agree key by key): long money words anywhere in a
-- key (any case), the short ones as a whole part (snake_case) or a camelCase part.
-- A list of words, so not every money word (profit, revenue, payout, budget, …) nor a look-alike letter in a key is caught:
-- it covers the keys the server and the app write; a new money key in meta — add it here (and to T5008).
-- activities_select (20261220180000) and public.sales_foreign_activities ask the boolean instead of comparing the meta with
-- its cleaned copy. Rule 16: function bodies (same signatures), a new function, a policy body, a new check (added NOT VALID, then validated).
-- Rule 18: revoke all from public, anon; execute to authenticated (the policy calls them).

-- ---- (а) the size of a journal entry's meta ------------------------------------------------------------------------------
-- rule16: small (added NOT VALID — no scan under a write lock; VALIDATE below scans under SHARE UPDATE EXCLUSIVE: the
-- phones' writes go on meanwhile; the live table is 5 rows)
alter table public.activities drop constraint if exists activities_meta_size;
-- the text size, not pg_column_size: that is the stored (compressed) size — a big meta copied from a stored row would pass
alter table public.activities add constraint activities_meta_size check (meta is null or octet_length(meta::text) <= 32768) not valid;
-- the live table checked before this (director, 20.12: 5 rows, max 88 bytes, none over 32 KB): validated here, so no old
-- row is left unbounded (an update of such a row would fail; its cleaning in the reader would be slow)
alter table public.activities validate constraint activities_meta_size;

-- ---- the cleaning (the reader's select list only) ------------------------------------------------------------------------
create or replace function app.meta_without_money(p_meta jsonb, p_depth int)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p_meta) in ('object', 'array') and (p_depth >= 32 or p_depth < 0) then
      case jsonb_typeof(p_meta) when 'object' then '{}'::jsonb else '[]'::jsonb end
    when jsonb_typeof(p_meta) = 'object' then
      coalesce((select jsonb_object_agg(x.key, app.meta_without_money(x.value, p_depth + 1))
                  from jsonb_each(p_meta) as x
                 where x.key !~* '(cents|total|amount|price|cost|balance|deposit|discount|margin|markup|payment|refund|wage|hourly|dollar|commission)'
                   and x.key !~* '(^|_)(tax|paid|owed?|bps|ppm|rate|fees?|credit|sum|tips?|vat|usd)(_|$)'
                   and x.key !~ '(Tax|Paid|Owe|Bps|Ppm|Rate|Fee|Credit|Sum|Tip|Vat|Usd)'), '{}'::jsonb)
    when jsonb_typeof(p_meta) = 'array' then
      coalesce((select jsonb_agg(app.meta_without_money(x.value, p_depth + 1) order by x.ord)
                  from jsonb_array_elements(p_meta) with ordinality as x(value, ord)), '[]'::jsonb)
    else p_meta
  end;
$$;
revoke all on function app.meta_without_money(jsonb, int) from public, anon;
grant execute on function app.meta_without_money(jsonb, int) to authenticated;

-- the one-argument door the reader calls (same signature as 20261220180000)
create or replace function app.meta_without_money(p_meta jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select app.meta_without_money(p_meta, 0);
$$;
revoke all on function app.meta_without_money(jsonb) from public, anon;
grant execute on function app.meta_without_money(jsonb) to authenticated;

-- ---- (б) one boolean per row: is there money in the meta -----------------------------------------------------------------
-- = (app.meta_without_money(p_meta) is distinct from p_meta), without walking the meta node by node in SQL.
create or replace function app.meta_has_money(p_meta jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    jsonb_path_exists(p_meta, 'strict $.**{0 to 31} ? (@.type() == "object").keyvalue() ? (@.key like_regex "(cents|total|amount|price|cost|balance|deposit|discount|margin|markup|payment|refund|wage|hourly|dollar|commission)" flag "i" || @.key like_regex "(^|_)(tax|paid|owed?|bps|ppm|rate|fees?|credit|sum|tips?|vat|usd)(_|$)" flag "i" || @.key like_regex "(Tax|Paid|Owe|Bps|Ppm|Rate|Fee|Credit|Sum|Tip|Vat|Usd)")')
    or jsonb_path_exists(p_meta, 'strict $.**{32} ? (@.type() == "object" || @.type() == "array")'),
    false);
$$;
revoke all on function app.meta_has_money(jsonb) from public, anon;
grant execute on function app.meta_has_money(jsonb) to authenticated;

-- the policy (body of 20261220180000 with the boolean; the rest as it was)
alter policy activities_select on public.activities
  using ((app.is_staff(company_id)
          and not (app.has_role(company_id, array['sales']) and app.meta_has_money(meta)
                   and app.sales_foreign_subject(company_id, subject_type, subject_id)))
         or (subject_type = 'lead' and app.can_see_lead(subject_id)
             and exists (select 1 from public.leads l where l.id = subject_id and l.company_id = activities.company_id))
         or (subject_type in ('job', 'customer') and app.tech_sees_activity_subject(company_id, subject_type, subject_id)));

-- the reader (body of 20261220180000 with the boolean; the cleaning only for the rows it gives)
create or replace function public.sales_foreign_activities(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select a.id::text, jsonb_set(to_jsonb(a), '{meta}', coalesce(app.meta_without_money(a.meta), 'null'::jsonb))
    from public.activities a
   where a.company_id = p_company_id and a.deleted_at is null
     and app.has_role(p_company_id, array['sales'])
     and app.meta_has_money(a.meta)
     and app.sales_foreign_subject(p_company_id, a.subject_type, a.subject_id)
   order by 1;
$$;
revoke all on function public.sales_foreign_activities(uuid) from public, anon;
grant execute on function public.sales_foreign_activities(uuid) to authenticated;
