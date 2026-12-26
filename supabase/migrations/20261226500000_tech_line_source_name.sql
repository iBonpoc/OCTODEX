-- #5173 (class К1): the name a module gave its line reaches the technician too. Docs: docs/specs/91.
-- «Заменить» puts another item into the module's line and leaves the module's mark on it (#1100): only the name in the mark tells that the
-- line is not called as the module called it. The crew sheet then says the estimate's words instead of its own. The office's sheet knew it, the
-- technician's did not (his mark came without the name): he read a white 5″ gutter where copper was sold.
-- The body is 20261226230000's, one word added to the white list of `source`: 'name'. No price, no cost, no catalog item — as before
-- (`source.priceCents`, `source.by`, `catalogItemId` stay out).
-- Rule 16: the same function, the same arguments and answer; an older app does not read the key, a newer one lives without it.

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
                                                           where x.key in ('module', 'key', 'measurementId', 'revisionId', 'at', 'engineVersion', 'variant', 'section', 'qty', 'unit', 'gone', 'keepName', 'name')) else e.value end), '{}'::jsonb)
                                                   from jsonb_each(l.value) e
                                                  where (e.key in ('id', 'name', 'description', 'group', 'quantity', 'unit', 'optional', 'selected', 'clientVisible', 'sectionId')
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
