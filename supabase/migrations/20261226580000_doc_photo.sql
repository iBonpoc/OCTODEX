-- #5555 PR 3: a page of the estimate with a module's drawing over the photo of the house (DS §19.2а). An attached page (20261111010000) may carry one more key, `photo`:
--   file — the id of the cut copy of the photo (public.files, kind 'drawing'), never an address; where — words; phone, paper — the two layouts of the drawing: flat
--   shapes with the NAMES of their colours, `opt` — what the client may add himself; option — which option of the estimate (good / better) the page is of; only — the
--   sentence of what is included; parts — the tables, words only; notes — the sentences under them. The page keeps its own white drawing (`items`) beside
--   it: an app or a server that does not know `photo` drops the key and shows that one (rule 16: only added, nothing older changes).
-- Who the file belongs to is NOT checked here: the photo may reach the server after the estimate (the phone writes offline). Whoever hands the picture out (PR 4)
-- takes the id from the document by the estimate's own token and the file by the estimate's company and kind.
-- One rule with the app (apps/mobile/src/features/photoPageRule.ts), the same examples (test/fixtures/docPages.json: unit docPages, db T829):
--   reading — app.doc_photo: only the keys above, a shape or a row of a wrong kind drops, a photo without its file or a layout goes whole;
--   writing — app.doc_pages_problem = 'photo' when it is not exactly what reading gives back: nothing unknown is kept beside what the client signs.
-- The page /p/ is open to anyone with the link and reads this on every view: the shapes are bounded (1000 a layout) and their checks written out, as in app.doc_prim.

create function app.doc_photo_shape(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  return case
    when jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 't') is distinct from 'string' then null
    when p ->> 't' in ('line', 'lead') then case
      when (case when jsonb_typeof(p -> 'x1') = 'number' then (p ->> 'x1')::numeric between -5000 and 5000 else false end) and (case when jsonb_typeof(p -> 'y1') = 'number' then (p ->> 'y1')::numeric between -5000 and 5000 else false end)
       and (case when jsonb_typeof(p -> 'x2') = 'number' then (p ->> 'x2')::numeric between -5000 and 5000 else false end) and (case when jsonb_typeof(p -> 'y2') = 'number' then (p ->> 'y2')::numeric between -5000 and 5000 else false end)
      then case when p ->> 't' = 'lead' then jsonb_build_object('t', 'lead', 'x1', p -> 'x1', 'y1', p -> 'y1', 'x2', p -> 'x2', 'y2', p -> 'y2')
        when (case when jsonb_typeof(p -> 'sw') = 'number' then (p ->> 'sw')::numeric between 0.1 and 100 else false end) and (case when jsonb_typeof(p -> 'edge') = 'number' then (p ->> 'edge')::numeric between 0 and 50 else false end)
         and jsonb_typeof(p -> 'ink') = 'string' and p ->> 'ink' in ('story1', 'story2', 'story3', 'story4', 'downspout', 'corner')
         and jsonb_typeof(p -> 'look') = 'string' and p ->> 'look' in ('plain', 'core', 'dots', 'dashes')
        then jsonb_build_object('t', 'line', 'x1', p -> 'x1', 'y1', p -> 'y1', 'x2', p -> 'x2', 'y2', p -> 'y2', 'sw', p -> 'sw', 'edge', p -> 'edge', 'ink', p -> 'ink', 'look', p -> 'look')
             || case when p -> 'opt' = 'true'::jsonb then '{"opt": true}'::jsonb else '{}'::jsonb end end end
    when p ->> 't' in ('dot', 'box') then case
      when (case when jsonb_typeof(p -> 'x') = 'number' then (p ->> 'x')::numeric between -5000 and 5000 else false end) and (case when jsonb_typeof(p -> 'y') = 'number' then (p ->> 'y')::numeric between -5000 and 5000 else false end)
       and (case when jsonb_typeof(p -> 'r') = 'number' then (p ->> 'r')::numeric between 0.1 and 100 else false end)
       and jsonb_typeof(p -> 'ink') = 'string' and p ->> 'ink' in ('story1', 'story2', 'story3', 'story4', 'downspout', 'corner')
      then jsonb_build_object('t', p -> 't', 'x', p -> 'x', 'y', p -> 'y', 'r', p -> 'r', 'ink', p -> 'ink')
           || case when p -> 'opt' = 'true'::jsonb then '{"opt": true}'::jsonb else '{}'::jsonb end end
    when p ->> 't' = 'word' then case
      when (case when jsonb_typeof(p -> 'x') = 'number' then (p ->> 'x')::numeric between -5000 and 5000 else false end) and (case when jsonb_typeof(p -> 'y') = 'number' then (p ->> 'y')::numeric between -5000 and 5000 else false end)
       and (case when jsonb_typeof(p -> 'w') = 'number' then (p ->> 'w')::numeric between 0 and 5000 else false end) and (case when jsonb_typeof(p -> 'h') = 'number' then (p ->> 'h')::numeric between 0 and 5000 else false end)
       and (case when jsonb_typeof(p -> 'fs') = 'number' then (p ->> 'fs')::numeric between 1 and 100 else false end) and jsonb_typeof(p -> 's') = 'string'
       and jsonb_typeof(p -> 'ink') = 'string' and p ->> 'ink' in ('story1', 'story2', 'story3', 'story4', 'downspout', 'corner')
      then jsonb_build_object('t', 'word', 'x', p -> 'x', 'y', p -> 'y', 'w', p -> 'w', 'h', p -> 'h', 's', left(p ->> 's', 200), 'fs', p -> 'fs', 'ink', p -> 'ink')
           || case when p -> 'full' = 'true'::jsonb then '{"full": true}'::jsonb else '{}'::jsonb end end
  end;
end;
$$;

-- the tables: the first 24, 200 rows each; a row is its title and words beside it, its sign — a mark of the drawing
create function app.doc_photo_parts(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(
           case when jsonb_typeof(a.value -> 'title') = 'string' then jsonb_build_object('title', left(a.value ->> 'title', 200)) else '{}'::jsonb end
           || case when a.value -> 'wide' = 'true'::jsonb then '{"wide": true}'::jsonb else '{}'::jsonb end
           || jsonb_build_object('rows', coalesce((
                select jsonb_agg(
                         (select jsonb_object_agg(k.key, left(k.value #>> '{}', 200)) from jsonb_each(r.value) k
                           where k.key in ('title', 'note', 'value', 'more', 'sub') and jsonb_typeof(k.value) = 'string')
                         || case when r.value -> 'b' = 'true'::jsonb then '{"b": true}'::jsonb else '{}'::jsonb end
                         || case when jsonb_typeof(r.value #> '{sign,t}') = 'string' and jsonb_typeof(r.value #> '{sign,ink}') = 'string'
                                  and r.value #>> '{sign,ink}' in ('story1', 'story2', 'story3', 'story4', 'downspout', 'corner')
                              then case when r.value #>> '{sign,t}' in ('dot', 'box')
                                     then jsonb_build_object('sign', jsonb_build_object('t', r.value #> '{sign,t}', 'ink', r.value #> '{sign,ink}') || case when r.value #> '{sign,opt}' = 'true'::jsonb then '{"opt": true}'::jsonb else '{}'::jsonb end)
                                     when r.value #>> '{sign,t}' = 'line' and jsonb_typeof(r.value #> '{sign,look}') = 'string' and r.value #>> '{sign,look}' in ('plain', 'core', 'dots', 'dashes')
                                     then jsonb_build_object('sign', jsonb_build_object('t', 'line', 'ink', r.value #> '{sign,ink}', 'look', r.value #> '{sign,look}') || case when r.value #> '{sign,opt}' = 'true'::jsonb then '{"opt": true}'::jsonb else '{}'::jsonb end)
                                     else '{}'::jsonb end
                              else '{}'::jsonb end
                         order by r.ord)
                  from jsonb_array_elements(a.value -> 'rows') with ordinality r(value, ord)
                 where r.ord <= 200 and jsonb_typeof(r.value) = 'object' and jsonb_typeof(r.value -> 'title') = 'string'), '[]'::jsonb))
           order by a.ord), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality a(value, ord)
   where a.ord <= 24 and jsonb_typeof(a.value) = 'object' and jsonb_typeof(a.value -> 'rows') = 'array';
$$;

-- one layout: its box, the first 1000 shapes, the tables of its own; null — no box
create function app.doc_photo_sheet(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'object' and app.doc_num(p -> 'w', 1, 5000) and app.doc_num(p -> 'h', 1, 5000) then
    jsonb_build_object('w', p -> 'w', 'h', p -> 'h',
      'items', coalesce((select jsonb_agg(q.v order by i.ord)
                           from jsonb_array_elements(case when jsonb_typeof(p -> 'items') = 'array' then p -> 'items' else '[]'::jsonb end) with ordinality i(value, ord)
                                cross join lateral (select app.doc_photo_shape(i.value) as v offset 0) q   -- once per shape: without `offset 0` the planner puts the call into every place of q.v
                          where i.ord <= 1000 and q.v is not null), '[]'::jsonb))
    || case when jsonb_typeof(p -> 'parts') = 'array' then jsonb_build_object('parts', app.doc_photo_parts(p -> 'parts')) else '{}'::jsonb end
  end;
$$;

-- the photo's part of a page as the client may see it; null — there is none
create function app.doc_photo(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('file', p -> 'file', 'phone', x.phone, 'paper', x.paper, 'parts', app.doc_photo_parts(p -> 'parts'),
           'notes', coalesce((select jsonb_agg(left(n.value #>> '{}', 200) order by n.ord)
                                from jsonb_array_elements(case when jsonb_typeof(p -> 'notes') = 'array' then p -> 'notes' else '[]'::jsonb end) with ordinality n(value, ord)
                               where n.ord <= 6 and jsonb_typeof(n.value) = 'string'), '[]'::jsonb))
         || case when jsonb_typeof(p -> 'where') = 'string' then jsonb_build_object('where', left(p ->> 'where', 200)) else '{}'::jsonb end
         || case when jsonb_typeof(p -> 'only') = 'string' then jsonb_build_object('only', left(p ->> 'only', 200)) else '{}'::jsonb end
         || case when jsonb_typeof(p #> '{option,id}') = 'string' and jsonb_typeof(p #> '{option,name}') = 'string'
                 then jsonb_build_object('option', jsonb_build_object('id', left(p #>> '{option,id}', 200), 'name', left(p #>> '{option,name}', 200))) else '{}'::jsonb end
    from (select app.doc_photo_sheet(p -> 'phone') as phone, app.doc_photo_sheet(p -> 'paper') as paper offset 0) x
   where jsonb_typeof(p) = 'object' and jsonb_typeof(p -> 'file') = 'string'
     and p ->> 'file' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and x.phone is not null and x.paper is not null;
$$;

revoke all on function app.doc_photo_shape(jsonb) from public, anon, authenticated;
revoke all on function app.doc_photo_parts(jsonb) from public, anon, authenticated;
revoke all on function app.doc_photo_sheet(jsonb) from public, anon, authenticated;
revoke all on function app.doc_photo(jsonb) from public, anon, authenticated;

-- the pages as the client may see them: as in 20261111010000, and the photo's part
create or replace function app.doc_pages(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(x.page order by x.ord), '[]'::jsonb) from (
    select g.ord, row_number() over (partition by g.value ->> 'id' order by g.ord) as k,
      jsonb_build_object('id', g.value -> 'id', 'title', left(g.value ->> 'title', 200), 'w', g.value -> 'w', 'h', g.value -> 'h',
        'items', coalesce((select jsonb_agg(q.v order by i.ord)
                             from jsonb_array_elements(case when jsonb_typeof(g.value -> 'items') = 'array' then g.value -> 'items' else '[]'::jsonb end)
                                  with ordinality i(value, ord)
                                  cross join lateral (select app.doc_prim(i.value) as v offset 0) q   -- once per shape
                            where i.ord <= 3000 and q.v is not null), '[]'::jsonb))
      || case when jsonb_typeof(g.value -> 'note') = 'string' then jsonb_build_object('note', left(g.value ->> 'note', 200)) else '{}'::jsonb end
      || case when jsonb_typeof(g.value -> 'head') = 'array' then jsonb_build_object('head', app.doc_cells(g.value -> 'head')) else '{}'::jsonb end
      || case when jsonb_typeof(g.value -> 'rows') = 'array' then jsonb_build_object('rows', coalesce((
           select jsonb_agg(app.doc_cells(r.value) order by r.ord)
             from jsonb_array_elements(g.value -> 'rows') with ordinality r(value, ord)
            where r.ord <= 200 and jsonb_typeof(r.value) = 'array'), '[]'::jsonb)) else '{}'::jsonb end
      || case when f.photo is not null then jsonb_build_object('photo', f.photo) else '{}'::jsonb end as page
      from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality g(value, ord)
           cross join lateral (select case when g.ord <= 4 and jsonb_typeof(g.value) = 'object' then app.doc_photo(g.value -> 'photo') end as photo offset 0) f   -- once per page
     where g.ord <= 4 and jsonb_typeof(g.value) = 'object'
       and jsonb_typeof(g.value -> 'id') = 'string' and length(g.value ->> 'id') between 1 and 64
       and jsonb_typeof(g.value -> 'title') = 'string'
       and app.doc_num(g.value -> 'w', 1, 1e5) and app.doc_num(g.value -> 'h', 1, 1e5)
  ) x where x.k = 1;
$$;

-- why writing these pages is refused, or null: as in 20261111010000, and the photo's part (the app: pagesProblem — its size limit is its own, narrower)
create or replace function app.doc_pages_problem(p jsonb)
returns text language sql immutable set search_path = '' as $$
  select case
    when p is null or jsonb_typeof(p) = 'null' then null
    when jsonb_typeof(p) <> 'array' then 'pages'
    -- the size first: nothing below walks a huge value (security-check of the diff)
    when octet_length(p::text) > 524288 then 'size'
    when jsonb_array_length(p) > 4 then 'count'
    when exists (select 1 from jsonb_array_elements(p) g where
           case when jsonb_typeof(g) <> 'object' or jsonb_typeof(g -> 'items') is distinct from 'array' then true
                else jsonb_array_length(g -> 'items') > 3000
                  or (g ? 'head' and case when jsonb_typeof(g -> 'head') = 'array' then jsonb_array_length(g -> 'head') > 12 else true end)
                  or (g ? 'rows' and case when jsonb_typeof(g -> 'rows') = 'array'
                        then jsonb_array_length(g -> 'rows') > 200
                          or exists (select 1 from jsonb_array_elements(g -> 'rows') r
                                      where case when jsonb_typeof(r) = 'array' then jsonb_array_length(r) > 12 else true end)
                        else true end) end) then 'shape'
    when exists (select 1 from jsonb_path_query(p, 'strict $.**') v where jsonb_typeof(v) = 'string' and length(v #>> '{}') > 200) then 'long'
    when exists (select 1 from jsonb_array_elements(p) g where jsonb_typeof(g -> 'id') = 'string' and length(g ->> 'id') > 64) then 'long'
    when (select count(*) <> count(distinct g ->> 'id') from jsonb_array_elements(p) g where jsonb_typeof(g -> 'id') = 'string') then 'id'
    -- the photo's part: exactly what the client will be shown, else refused (last: it is the dearest check). One key more may lie in the document and is not shown to him:
    -- `unproven: true` — the marks may be not just what the estimate has, for the warning of whoever sends it
    when exists (select 1 from jsonb_array_elements(p) g where g ? 'photo' and app.doc_photo(g -> 'photo')
           is distinct from case when g #> '{photo,unproven}' = 'true'::jsonb then (g -> 'photo') - 'unproven' else g -> 'photo' end) then 'photo'
  end;
$$;

-- the same signatures as before; the grants said again (rule 18)
revoke all on function app.doc_pages(jsonb) from public, anon, authenticated;
revoke all on function app.doc_pages_problem(jsonb) from public, anon, authenticated;

-- The cut copy lies with its measurement (whoever sees the measurement sees it, files_select / files_insert), not among its photos: kind 'drawing'. Today's check lets
-- a measurement hold photos only. In two steps (rule 16): the wider check is added here and holds beside the narrow one, which a later migration takes away — BEFORE the
-- app makes the first copy (PR 5). Not valid: files is a big table, and every row there is passes the narrow one already; validated with that later step.
alter table public.files add constraint files_measurement_kind_check
  check (measurement_id is null or (kind in ('photo', 'drawing') and visit_id is null and job_id is null and customer_id is null and (kind = 'photo' or element_id is null))) not valid;
