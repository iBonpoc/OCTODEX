-- #5571 PR 2: a line with a price the client does not see by name (the key `bundled: true` of a line in the document). It stays in the subtotal, the
-- discount, the tax, the deposit and the invoice; the client reads «Other materials», «Other labor» or «Other services» with the sum.
-- * app.client_doc_lines — the body of app.client_doc (20261113020000) as it was, a line also says `bundled`. Inside the database only: it has the names.
-- * app.client_option, app.client_doc — what the client reads: the bundled lines of one section and group are one line {"rest": true, quantity 1, the sum of
--   the rounded amounts}: the group keeps the tax, the sum is the same to a cent; a sum of 0 — no line. A section where the client sees no line of its own
--   keeps its place without its words («Wages» says what is hidden; the page never drew it); its bundled lines stand in the section above it when the client
--   sees that one (its subtotal is the company's to a cent), else in no section.
-- * app.version_lines_mismatch (20261112210000) — the send check compares the lines themselves (client_doc_lines), and refuses one that is bundled and
--   optional at once (side «bundled and optional», the same hint estimate_lines_mismatch).
-- * app.estimate_doc_no_prices (20261226230000) — a technician without prices sees the mark.
-- Any value of `bundled` but false and null hides the name: a name is never shown because of a broken mark. estimate_line_items, app.estimate_option_totals:
-- nothing changes (client_visible stays true). A document without the key: the same answer as before but for the words of the sections nobody saw.
-- A template refuses the key as any other it does not know (PR 4). Rule 16: one function split, the signatures kept, nothing dropped; the builds of today do not
-- write the key and read a `rest` line as an ordinary one. Rule 18: the new functions are closed to everyone. Tests: core_rls.sql T833,
-- upgrade/20261226660000_*, packages/estimating-engine/test/clientLines.test.ts (the same examples, fixtures/clientLines.json).

set lock_timeout = '5s';

create function app.client_doc_lines(p jsonb, p_signed boolean)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'object' then
    app.jsonb_scalars(p, array['note'])
    -- #1304: the estimate's own Terms (a snapshot frozen by sending) — only a string; none = an estimate made before #1304
    || case when jsonb_typeof(p -> 'terms') = 'string' then jsonb_build_object('terms', p -> 'terms') else '{}'::jsonb end
    || jsonb_build_object('options', coalesce((
         select jsonb_agg(
                  app.jsonb_scalars(o.value, array['id', 'name', 'recommended'])
                  -- РС-6: the option's sections as the client reads them (app.client_sections)
                  || case when jsonb_typeof(o.value -> 'sections') = 'array' then jsonb_build_object('sections', app.client_sections(o.value -> 'sections')) else '{}'::jsonb end
                  || jsonb_build_object('lines', coalesce((
                       select jsonb_agg(app.jsonb_scalars(l.value,
                                array['id', 'name', 'description', 'group', 'quantity', 'unit', 'unitPriceCents', 'optional', 'selected'])
                              -- a sectionId: a string of at most 64 characters, or no link (the phone the same)
                              || case when jsonb_typeof(l.value -> 'sectionId') = 'string' and (l.value ->> 'sectionId') <> ''
                                           and length(l.value ->> 'sectionId') <= 64
                                      then jsonb_build_object('sectionId', l.value ->> 'sectionId') else '{}'::jsonb end
                              || case when l.value -> 'bundled' not in ('false'::jsonb, 'null'::jsonb) then '{"bundled": true}'::jsonb else '{}'::jsonb end
                              order by l.ordinality)
                         from jsonb_array_elements(case when jsonb_typeof(o.value -> 'lines') = 'array' then o.value -> 'lines' else '[]'::jsonb end)
                              with ordinality l
                        where jsonb_typeof(l.value) = 'object'
                          -- a line hidden from the client goes whole (also «false» as a string or 0) — only at $0, as the
                          -- engine counts it (РС-6): a priced line marked hidden is a visible one (the client's total holds it)
                          and not (coalesce(lower(l.value ->> 'clientVisible'), 'true') in ('false', '0')
                                   and ((coalesce(p_signed, false) and coalesce(l.value -> 'bundled', 'null'::jsonb) in ('false'::jsonb, 'null'::jsonb))
                                        or case when jsonb_typeof(l.value -> 'unitPriceCents') = 'number' then (l.value ->> 'unitPriceCents')::numeric = 0 else true end))
                          -- a line the page cannot draw goes whole too (the page would fail on it)
                          and jsonb_typeof(l.value -> 'name') = 'string'
                          and jsonb_typeof(l.value -> 'group') = 'string'
                          and jsonb_typeof(l.value -> 'quantity') in ('string', 'number')
                          and jsonb_typeof(l.value -> 'unitPriceCents') = 'number'
                          -- quantity 0: the part is left out (spec 33 П23.9)
                          and (l.value ->> 'quantity') !~ '^[[:space:]]*[+-]?(0+([.]0*)?|[.]0+)[[:space:]]*$'), '[]'::jsonb))
                  order by o.ordinality)
           from jsonb_array_elements(case when jsonb_typeof(p -> 'options') = 'array' then p -> 'options' else '[]'::jsonb end)
                with ordinality o
          where jsonb_typeof(o.value) = 'object'), '[]'::jsonb))
    || case when jsonb_typeof(p -> 'settings') = 'object' then jsonb_build_object('settings',
         app.jsonb_scalars(p -> 'settings', array['caHic'])
         || case when (p -> 'settings') ? 'discount' then jsonb_build_object('discount',
              app.jsonb_scalars(p -> 'settings' -> 'discount', array['kind', 'value', 'cents'])) else '{}'::jsonb end
         || case when jsonb_typeof(p -> 'settings' -> 'tax') = 'object' then jsonb_build_object('tax',
              app.jsonb_scalars(p -> 'settings' -> 'tax', array['enabled', 'rateBps', 'ratePpm'])
              || case when jsonb_typeof(p -> 'settings' -> 'tax' -> 'groups') = 'object' then jsonb_build_object('groups',
                   app.jsonb_scalars(p -> 'settings' -> 'tax' -> 'groups', array['service', 'labor', 'material'])) else '{}'::jsonb end)
            else '{}'::jsonb end
         || case when jsonb_typeof(p -> 'settings' -> 'deposit') = 'object' then jsonb_build_object('deposit',
              app.jsonb_scalars(p -> 'settings' -> 'deposit', array['kind', 'bps', 'cents'])) else '{}'::jsonb end)
       else '{}'::jsonb end
    -- spec 33 П24.7: the attached pages, only what the page may draw (app.doc_pages)
    || case when jsonb_typeof(p -> 'pages') = 'array' then jsonb_build_object('pages', app.doc_pages(p -> 'pages')) else '{}'::jsonb end
  end;
$$;
revoke all on function app.client_doc_lines(jsonb, boolean) from public, anon, authenticated;

-- an option of client_doc_lines as the client reads it — the engine's clientLines
create function app.client_option(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  with line as (
    select l.value as v, l.ordinality as n, l.value ? 'bundled' as bundled, l.value ->> 'sectionId' as sid
      from jsonb_array_elements(p -> 'lines') with ordinality l
  ), sec as (
    select s.value as v, s.ordinality as n, s.value ->> 'id' as id, s.value ->> 'parentId' as parent
      from jsonb_array_elements(coalesce(p -> 'sections', '[]'::jsonb)) with ordinality s
  ), seen as (
    -- the sections with a line the client sees, and what they stand in. A blank row (no name, $0) is not drawn: it opens no section
    select x.id from line join sec on sec.id = line.sid cross join lateral (values (sec.id), (sec.parent)) x(id)
     where not line.bundled and x.id is not null and (btrim(line.v ->> 'name') <> '' or line.v -> 'unitPriceCents' <> '0'::jsonb)
  ), rest as (
    -- an optional one never goes out (version_lines_mismatch): here it counts as the option's total does, only when chosen
    select case when line.sid in (select seen.id from seen) then line.sid when sec.parent in (select seen.id from seen) then sec.parent end as sid, line.v ->> 'group' as grp, min(line.n) as n,
           sum(app.doc_line_amount(line.v ->> 'quantity', line.v -> 'unitPriceCents')) as cents
      from line left join sec on sec.id = line.sid
     where line.bundled and (coalesce(line.v -> 'optional', 'null'::jsonb) in ('false'::jsonb, 'null'::jsonb) or line.v -> 'selected' = 'true'::jsonb)
     group by 1, 2
  ), said as (
    select 0 as part, line.n, line.v from line where not line.bundled
    union all
    select 1, r.n, jsonb_build_object('id', 'rest-' || row_number() over (order by r.n), 'rest', true, 'group', r.grp, 'quantity', '1', 'unit', '', 'unitPriceCents', r.cents,
                     'name', case r.grp when 'material' then 'Other materials' when 'labor' then 'Other labor' else 'Other services' end)
                   || case when r.sid is not null then jsonb_build_object('sectionId', r.sid) else '{}'::jsonb end
      from rest r where r.cents <> 0
  )
  select p
    || jsonb_build_object('lines', coalesce((select jsonb_agg(said.v order by said.part, said.n) from said), '[]'::jsonb))
    || case when p ? 'sections' then jsonb_build_object('sections', coalesce((
         select jsonb_agg(case when sec.id in (select seen.id from seen) then sec.v else sec.v - 'title' - 'kind' end order by sec.n) from sec), '[]'::jsonb)) else '{}'::jsonb end;
$$;
revoke all on function app.client_option(jsonb) from public, anon, authenticated;

create or replace function app.client_doc(p jsonb, p_signed boolean)
returns jsonb language sql immutable set search_path = '' as $$
  select d.doc || jsonb_build_object('options', coalesce((
           select jsonb_agg(app.client_option(o.value) order by o.ordinality) from jsonb_array_elements(d.doc -> 'options') with ordinality o), '[]'::jsonb))
    from (select app.client_doc_lines(p, p_signed) as doc) d;
$$;
revoke all on function app.client_doc(jsonb, boolean) from public, anon, authenticated;

create or replace function app.version_lines_mismatch(p_version_id uuid)
returns table (option_id text, line_id text, side text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.estimate_versions;
  d jsonb;
  st jsonb;
  tax_on boolean;
  disc_kind text;
  disc_value bigint;
begin
  select * into v from public.estimate_versions where id = p_version_id;
  d := app.client_doc_lines(v.calc_inputs, false);           -- the lines themselves: the client's page adds the bundled ones together
  st := case when jsonb_typeof(v.calc_inputs -> 'settings') = 'object' then v.calc_inputs -> 'settings' else '{}'::jsonb end;
  -- as ops.ts: the tax is on when it is enabled and at least one group is taxed
  tax_on := coalesce(st #> '{tax,enabled}' = 'true'::jsonb, false)
            and exists (select 1 from jsonb_each(case when jsonb_typeof(st #> '{tax,groups}') = 'object' then st #> '{tax,groups}' else '{}'::jsonb end) g
                         where g.value = 'true'::jsonb);
  -- as ops.ts: pct — the fraction × 10000 (Math.round), fixed — the cents; anything else — none
  disc_kind := case st #>> '{discount,kind}' when 'pct' then 'pct' when 'fixed' then 'fixed' end;
  begin
    disc_value := case disc_kind
      when 'pct' then round((st #>> '{discount,value}')::numeric * 10000)::bigint
      when 'fixed' then (st #>> '{discount,cents}')::numeric::bigint
    end;
  exception when others then
    disc_kind := 'unreadable';                            -- never matches a stored discount
  end;
  return query
  with o as (
    select x.value as o, x.value ->> 'id' as oid
      from jsonb_array_elements(case when jsonb_typeof(d -> 'options') = 'array' then d -> 'options' else '[]'::jsonb end) x
  ), doc as (
    select o.oid, l.value ->> 'id' as lid,
           coalesce(l.value -> 'optional' = 'true'::jsonb, false) as optional,
           tax_on and coalesce(st #> array['tax', 'groups', l.value ->> 'group'] = 'true'::jsonb, false) as taxable,
           app.doc_line_amount(l.value ->> 'quantity', l.value -> 'unitPriceCents') as amount
      from o, jsonb_array_elements(case when jsonb_typeof(o.o -> 'lines') = 'array' then o.o -> 'lines' else '[]'::jsonb end) l
  ), dl as (
    select doc.oid, doc.lid, doc.optional, doc.taxable, doc.amount from doc where doc.amount is distinct from 0
  ), sl as (
    select eo.id::text as oid, li.id::text as lid, li.is_optional as optional, li.taxable, li.line_total_cents as amount
      from public.estimate_line_items li
      join public.estimate_options eo on eo.id = li.option_id
     where eo.version_id = v.id and eo.deleted_at is null and li.deleted_at is null and li.client_visible
       and li.line_total_cents <> 0
  ), so as (
    select eo.id::text as oid, eo.discount_mode, eo.discount_value
      from public.estimate_options eo where eo.version_id = v.id and eo.deleted_at is null
  )
  -- #5571: a line under «Other …» the client could tick — he would not know what it is
  (select o.oid, l.value ->> 'id', 'bundled and optional'::text
     from o, jsonb_array_elements(case when jsonb_typeof(o.o -> 'lines') = 'array' then o.o -> 'lines' else '[]'::jsonb end) l
    where l.value ? 'bundled' and l.value -> 'optional' not in ('false'::jsonb, 'null'::jsonb))
  union all
  -- the lines, as multisets (EXCEPT ALL: a repeated id is a difference, security-check В1)
  (select x.oid, x.lid, 'document'::text from (select * from dl except all select * from sl) x)
  union all
  (select x.oid, x.lid, 'lines'::text from (select * from sl except all select * from dl) x)
  -- an option id twice in the document (the page shows two options, the server has one)
  union all
  (select o.oid, null::text, 'option twice'::text from o group by o.oid having count(*) > 1)
  -- the discount of every option of the document
  union all
  (select o.oid, null::text, 'discount'::text
     from o left join so on so.oid = o.oid
    where so.oid is null or (so.discount_mode, so.discount_value) is distinct from (disc_kind, disc_value))
  -- the tax and the deposit of the version
  union all
  (select null::text, null::text, 'tax'::text
    where v.tax_enabled is distinct from tax_on
       or (tax_on and app.version_tax_ppm(v.tax_rate_ppm, v.tax_rate_bps) is distinct from app.doc_tax_ppm(st -> 'tax')))
  union all
  (select null::text, null::text, 'deposit'::text
    where coalesce(v.deposit_rule, '{}'::jsonb) is distinct from coalesce(st -> 'deposit', '{}'::jsonb));
end;
$$;
revoke all on function app.version_lines_mismatch(uuid) from public, anon, authenticated;

create or replace function app.estimate_doc_no_prices(p_doc jsonb, p_template boolean)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_doc) = 'object' then
    (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p_doc) e where e.key in ('note', 'terms', 'savedAt'))
    || jsonb_build_object('settings', case
         when jsonb_typeof(p_doc -> 'settings') is distinct from 'object' then '{}'::jsonb
         when p_template then p_doc -> 'settings'
         when jsonb_typeof(p_doc #> '{settings,tax}') = 'object' then jsonb_build_object('tax', (
           select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(p_doc #> '{settings,tax}') e where e.key in ('enabled', 'rateBps', 'ratePpm', 'groups')))
         else '{}'::jsonb end)
    || case when p_doc ? 'pages' then jsonb_build_object('pages', app.doc_pages(p_doc -> 'pages')) else '{}'::jsonb end
    || jsonb_build_object('options', coalesce((
         select jsonb_agg((select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(o.value) e
                            where e.key in ('id', 'name', 'description', 'recommended'))
                          || case when jsonb_typeof(o.value -> 'sections') = 'array' then jsonb_build_object('sections', (
                               select coalesce(jsonb_agg((select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(x.value) e
                                                           where e.key in ('id', 'title', 'kind', 'module', 'parentId')) order by x.ordinality), '[]'::jsonb)
                                 from jsonb_array_elements(o.value -> 'sections') with ordinality x where jsonb_typeof(x.value) = 'object')) else '{}'::jsonb end
                          || jsonb_build_object('lines', coalesce((
                               select jsonb_agg((select coalesce(jsonb_object_agg(e.key, case when e.key = 'source' then (
                                                          select coalesce(jsonb_object_agg(x.key, x.value), '{}'::jsonb)
                                                            from jsonb_each(case when jsonb_typeof(e.value) = 'object' then e.value else '{}'::jsonb end) x
                                                           where x.key in ('module', 'key', 'measurementId', 'revisionId', 'at', 'engineVersion', 'variant', 'section', 'qty', 'unit', 'gone', 'keepName')) else e.value end), '{}'::jsonb)
                                                   from jsonb_each(l.value) e
                                                  where (e.key in ('id', 'name', 'description', 'group', 'quantity', 'unit', 'optional', 'selected', 'clientVisible', 'bundled', 'sectionId')
                                                         and jsonb_typeof(e.value) not in ('object', 'array'))
                                                     or (e.key = 'source' and not p_template)
                                                     or (e.key = 'catalogItemId' and p_template)
                                                     or (e.key = 'unitPriceCents' and p_template and e.value = '0'::jsonb)) order by l.ordinality)
                                 from jsonb_array_elements(case when jsonb_typeof(o.value -> 'lines') = 'array' then o.value -> 'lines' else '[]'::jsonb end) with ordinality l
                                where jsonb_typeof(l.value) = 'object'), '[]'::jsonb)) order by o.ordinality)
           from jsonb_array_elements(case when jsonb_typeof(p_doc -> 'options') = 'array' then p_doc -> 'options' else '[]'::jsonb end) with ordinality o
          where jsonb_typeof(o.value) = 'object'), '[]'::jsonb))
  end;
$$;
revoke all on function app.estimate_doc_no_prices(jsonb, boolean) from public, anon;
