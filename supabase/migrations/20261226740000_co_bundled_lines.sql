-- #5571 PR 3: a change order's line of an estimate line kept from the client (the key `bundled: "material" | "labor" | "service"`, its real name stays for
-- the company). The client reads «Other materials», «Other labor» or «Other services» with the sum — on the page by the link and in the copy he signed.
-- * app.change_order_client_lines (20261226360000) — the same lines as before; those with the key are added together by kind and tax: one line at the end
--   {"rest": kind, quantity 1, the sum of the rounded amounts}, a sum of 0 — no line. What is shown adds up to the document's sum to a cent. Read by
--   public.portal_change_order and by the trigger of the signed copy (20261226420000): neither changes.
-- * public.tech_change_orders (20261226220000) — a technician's phone gets the mark (a known kind, nothing nested): the client signs on it, and his own draft saved again keeps it.
-- Any value of the key but false and null hides the name, an unknown kind is a service. app.change_order_count keeps keys it does not know and counts the line
-- as any other: the sum, the tax and the invoice do not change. A document without the key: the very answer as before. Rule 16: bodies only, the signatures
-- kept, nothing dropped; the builds of today print a `rest` line as an ordinary one. Rule 18: the rights as they were. Tests: core_rls.sql T834,
-- apps/mobile/test/changeOrderBundled5571.test.ts (the same examples, fixtures/coClientLines.json).

set lock_timeout = '5s';

create or replace function app.change_order_client_lines(p_doc jsonb)
returns jsonb language sql stable set search_path = '' as $$
  with shown as (
    select x.l, x.n,
           case when coalesce(x.l -> 'bundled', 'null'::jsonb) in ('null'::jsonb, 'false'::jsonb) then null
                when x.l ->> 'bundled' in ('material', 'labor') then x.l ->> 'bundled' else 'service' end as rest,
           coalesce(x.l -> 'taxable' = 'true'::jsonb, false) as taxable
      from jsonb_array_elements(case when jsonb_typeof(p_doc -> 'lines') = 'array' then p_doc -> 'lines' else '[]'::jsonb end) with ordinality x(l, n)
     -- the lines a client's copy prints (coShownLines in the app): not a hidden one, and an optional one only when chosen —
     -- the very lines the total counts (app.change_order_count)
     where x.l -> 'clientVisible' is distinct from 'false'::jsonb
       and (x.l -> 'isOptional' is distinct from 'true'::jsonb or x.l -> 'selected' is not distinct from 'true'::jsonb)
  ), sums as (
    select s.rest, s.taxable, min(s.n) as n, sum(round((trim(s.l ->> 'quantity'))::numeric * (s.l ->> 'unitPriceCents')::numeric))::bigint as cents
      from shown s where s.rest is not null group by s.rest, s.taxable
  ), said as (
    select 0 as part, s.n,
           (select coalesce(jsonb_object_agg(e.key, case
                     -- #3785: a row saved before the checks (20261117950000, 960000) is printed clean
                     when jsonb_typeof(e.value) = 'string' and e.key in ('name', 'unit')
                       then to_jsonb(btrim(app.co_text_clean(e.value #>> '{}', false)))
                     when jsonb_typeof(e.value) = 'string' and e.key = 'description'
                       then to_jsonb(app.co_text_clean(e.value #>> '{}', true))
                     else e.value end), '{}'::jsonb) from jsonb_each(s.l) e
             where e.key in ('id', 'name', 'description', 'quantity', 'unit', 'unitPriceCents', 'taxable')) as line
      from shown s where s.rest is null
    union all
    select 1, r.n, jsonb_build_object('id', 'rest-' || row_number() over (order by r.n), 'rest', r.rest, 'quantity', '1', 'unitPriceCents', r.cents, 'taxable', r.taxable,
                                      'name', case r.rest when 'material' then 'Other materials' when 'labor' then 'Other labor' else 'Other services' end)
      from sums r where r.cents <> 0
  )
  select coalesce(jsonb_agg(said.line order by said.part, said.n), '[]'::jsonb) from said;
$$;
revoke all on function app.change_order_client_lines(jsonb) from public, anon, authenticated;

create or replace function public.tech_change_orders(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  with his as materialized (
    select distinct v.job_id
      from public.visits v
      join public.visit_assignees a on a.visit_id = v.id and a.user_id = (select auth.uid()) and a.deleted_at is null
     where v.company_id = p_company_id and v.deleted_at is null and v.job_id is not null
       and app.has_role(p_company_id, array['tech'])
  ), mine as materialized (
    select j.id, j.status from his h join public.jobs j on j.id = h.job_id and j.company_id = p_company_id and j.deleted_at is null
     where app.change_order_tech_job(j.id)
  )
  select c.id::text,
         jsonb_strip_nulls(jsonb_build_object(
           'id', c.id, 'job_id', c.job_id, 'number', c.number, 'seq', c.seq, 'reason', c.reason, 'status', c.status,
           'approval_method', c.approval_method, 'approved_at', c.approved_at, 'declined_at', c.declined_at,
           'declined_reason', c.declined_reason, 'billed_invoice_id', c.billed_invoice_id, 'row_version', c.row_version,
           'signed_via', s.channel, 'own', nullif(o.own, false), 'tax_cents', case when o.own then c.tax_cents end,
           'amount_cents', case when o.own or (c.status in ('draft', 'sent') and m.status not in ('closed', 'cancelled'))
                                  or (c.status = 'approved' and c.approval_method = 'manual' and s.channel is null and m.status <> 'cancelled')
                                then c.amount_cents end))
         || jsonb_build_object('doc', jsonb_build_object('lines', coalesce((
              select jsonb_agg((select coalesce(jsonb_object_agg(e.key, case
                                   -- only a kind goes out, never what else lies in the key; an unknown value is a service, as for the client
                                   when e.key <> 'bundled' or e.value in ('null'::jsonb, 'false'::jsonb, '"material"'::jsonb, '"labor"'::jsonb) then e.value
                                   else '"service"'::jsonb end), '{}'::jsonb) from jsonb_each(l.value) e
                                 where e.key in ('id', 'name', 'quantity', 'unit', 'isOptional', 'selected', 'clientVisible', 'bundled')
                                    or (o.own and e.key in ('unitPriceCents', 'taxable'))) order by l.ordinality)
                from jsonb_array_elements(case when jsonb_typeof(c.doc -> 'lines') = 'array' then c.doc -> 'lines' else '[]'::jsonb end) with ordinality l
               where jsonb_typeof(l.value) = 'object'), '[]'::jsonb)))
    from mine m
    join public.change_orders c on c.job_id = m.id and c.company_id = p_company_id and c.deleted_at is null
    -- the very rule of change_order_save below: what he may save again is what he sees whole
    cross join lateral (select c.status = 'draft' and coalesce(c.created_by = (select auth.uid()) and c.updated_by = (select auth.uid()), false) as own) o
    left join lateral (select x.channel from public.change_order_approvals x
                        where x.company_id = c.company_id and x.change_order_id = c.id and x.decision = 'approved'
                          and x.channel in ('on_site', 'portal') and x.signature_svg is not null
                        order by x.signed_at, x.id limit 1) s on true
   order by 1;
$$;
revoke all on function public.tech_change_orders(uuid) from public, anon;
grant execute on function public.tech_change_orders(uuid) to authenticated;
