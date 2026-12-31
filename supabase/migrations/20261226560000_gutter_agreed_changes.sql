-- #5522 (stage 0, path Б): the drawing everybody sees is what is stored with the agreed change orders over it. This reader gives a phone what they do to the
-- drawings it sees; nothing is written to the drawing when the client says yes (the «yes» is the change: one operation, no second step to fail).
--   * public.gutter_agreed_changes(company) → (id, doc): one row for one drawing of one change order whose lines carry `made.after`
--     (apps/mobile/src/modules/gutters/canvas/agreed.ts). doc — by a list: the change order's id, its status, when it was agreed, its number in the job, the
--     drawing's id, the parts taken off (ids), put on and changed (id, kind, geom, attrs, confidence). No sum, no name, no reason, no client.
--   * who: exactly who sees the drawing (app.gutter_sees — the rule of gutter_measurements_select). A change order not agreed yet — only who sees the change
--     order itself (the client signs on a technician's phone with no network: his drawing changes there at once).
--   * only a drawing of the change order's own job (of its address, or counted in its estimate), and only of an author who may write such a change: the
--     office, a salesman (app.change_order_can_write let him write it, and they see every drawing), a technician — of his own estimate alone (signedEditWay on the
--     phone). His role is asked, not whether he still works here: a drawing agreed once does not change when he leaves. Any other document is told EMPTY: the
--     phones that read the change order itself take the server's word over it — a technician's made-up `after` changes nobody's drawing.
--   * for each part the last agreed document that touched it decides (the phone, agreed.ts). A part taken off is told always: a later write of it by a phone that
--     did not know does not bring it back. A part put on or changed is told whole; when the stored row (a deleted one too) says it was written over this very
--     change order (attrs.co) — by its id alone: the row stands, and the phone knows that the part was given back.
-- Rule 16: one new function, nothing altered. Rule 18: revoke all from public, anon; execute to authenticated. Test: core_rls.sql T828.

create function app.gutter_after_rows(p_rows jsonb, p_measurement uuid, p_co uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.value -> 'id') || case when k.known then '{}'::jsonb else jsonb_build_object(
                    'kind', r.value -> 'kind', 'geom', r.value -> 'geom', 'attrs', r.value -> 'attrs', 'confidence', r.value -> 'confidence') end
                  order by r.ordinality), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) with ordinality r
    cross join lateral (select exists (select 1 from public.gutter_measurement_elements e
                                        where e.measurement_id = p_measurement and e.id::text = r.value ->> 'id' and e.attrs -> 'co' ? p_co::text) as known) k
   where jsonb_typeof(r.value) = 'object';
$$;
revoke all on function app.gutter_after_rows(jsonb, uuid, uuid) from public, anon, authenticated;

create function public.gutter_agreed_changes(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  with told as materialized (
    select c.id as co, c.created_by, c.job_id, c.status, c.approved_at, c.seq, a.value as v
      from public.change_orders c
      cross join lateral jsonb_array_elements(case when jsonb_typeof(c.doc -> 'lines') = 'array' then c.doc -> 'lines' else '[]'::jsonb end) l
      cross join lateral jsonb_array_elements(case when jsonb_typeof(l.value #> '{made,after}') = 'array' then l.value #> '{made,after}' else '[]'::jsonb end) a
     where c.company_id = p_company_id and c.deleted_at is null and c.status in ('draft', 'sent', 'approved')
       and app.has_role(p_company_id, array['owner', 'admin', 'office', 'sales', 'tech'])
       and l.value #>> '{made,module}' = 'gutters'
  )
  select distinct on (t.co, m.id) t.co::text || ':' || m.id::text,
         jsonb_strip_nulls(jsonb_build_object('co', t.co, 'of', m.id, 'status', t.status, 'at', t.approved_at, 'seq', t.seq))
         || jsonb_build_object(
              'gone', (select coalesce(jsonb_agg(g.value), '[]'::jsonb)
                         from jsonb_array_elements(case when jsonb_typeof(t.v -> 'gone') = 'array' then t.v -> 'gone' else '[]'::jsonb end) g
                        where o.ok and jsonb_typeof(g.value) = 'string'),
              'add', app.gutter_after_rows(case when o.ok then t.v -> 'add' end, m.id, t.co),
              'set', app.gutter_after_rows(case when o.ok then t.v -> 'set' end, m.id, t.co))
    from told t
    join public.jobs j on j.id = t.job_id and j.company_id = p_company_id
    join public.gutter_measurements m on m.company_id = p_company_id and m.id::text = t.v ->> 'of' and m.deleted_at is null
    cross join lateral (select
         (m.property_id = j.property_id
          or exists (select 1 from public.estimate_versions v
                      where v.company_id = p_company_id and v.estimate_id = j.estimate_id
                        and jsonb_path_exists(v.calc_inputs, '$.options[*].lines[*].source ? (@.module == "gutters" && @.measurementId == $m)',
                                              jsonb_build_object('m', m.id::text))))
         and (exists (select 1 from public.memberships a
                       where a.company_id = p_company_id and a.user_id = t.created_by and a.role in ('owner', 'admin', 'office', 'sales'))
              or exists (select 1 from public.estimates e where e.company_id = p_company_id and e.id = j.estimate_id and e.created_by = t.created_by)) as ok) o
   where app.gutter_sees(m.company_id, m.created_by, m.lead_id, m.property_id)
     and (t.status = 'approved'
          or app.has_role(p_company_id, array['owner', 'admin', 'office'])
          or (app.has_role(p_company_id, array['sales']) and app.change_order_sales_job(t.job_id))
          or (app.has_role(p_company_id, array['tech']) and app.change_order_tech_job(t.job_id)))
   order by t.co, m.id;
$$;
revoke all on function public.gutter_agreed_changes(uuid) from public, anon;
grant execute on function public.gutter_agreed_changes(uuid) to authenticated;
