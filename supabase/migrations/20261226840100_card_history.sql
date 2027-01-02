-- #5639 (spec 96 §8.2): one feed for every card — a lead, a client, an estimate, a job, a visit, an invoice, an address, a supplier's order.
-- Nothing is copied: the feed is read from where each fact is kept (statuses, approvals, payments, calls, notes, files, the trash) and from
-- history_entries (20261226820000). One fact — one row, whichever tables hold it (spec 96 §5.3).
--
-- Rights: public.card_history is SECURITY INVOKER — every source answers by its own policy, nobody reads here more than in the table itself.
-- What a technician and sales on another's deal read without sums comes from the functions the app uses already (tech_*, sales_foreign_*).
-- app.card_scope only says which records belong to the card; it is asked first and gives nothing to who may not open the card.
-- It answers wider than the tables do (ids and numbers): never to be wrapped in public.
-- Words are the app's: a row is an event and its facts (ids, numbers, times), never a sentence.

-- Which records stand behind a card: a client — his leads, estimates, jobs, visits, invoices, addresses (and of the clients merged into him);
-- a lead — its estimates, its visits and what the estimate became; an estimate — itself; a job — its visits, invoices, change orders, estimate.
create function app.card_scope(p_type text, p_id uuid)
returns table (et text, eid uuid, number text) language plpgsql stable security definer set search_path = '' as $$
declare
  v_co uuid;
  v_ok boolean;
begin
  case p_type
    when 'customer' then select c.company_id into v_co from public.customers c where c.id = p_id;
    when 'lead' then select l.company_id into v_co from public.leads l where l.id = p_id;
    when 'estimate' then select e.company_id into v_co from public.estimates e where e.id = p_id;
    when 'job' then select j.company_id into v_co from public.jobs j where j.id = p_id;
    when 'visit' then select v.company_id into v_co from public.visits v where v.id = p_id;
    when 'invoice' then select i.company_id into v_co from public.invoices i where i.id = p_id;
    when 'property' then select p.company_id into v_co from public.properties p where p.id = p_id;
    when 'purchase_order' then select o.company_id into v_co from public.purchase_orders o where o.id = p_id;
    else return;
  end case;
  if v_co is null then return; end if;
  -- who may open the card: the office side; a technician — what his screens open (the same helpers as the tables' policies)
  v_ok := app.is_staff(v_co) or (app.has_role(v_co, array['tech']) and case p_type
    when 'customer' then app.is_customer_assignee(p_id) or app.tech_added(p_id, v_co)
    when 'lead' then app.can_see_lead(p_id)
    when 'estimate' then app.can_read_estimate(p_id)
    when 'job' then app.is_job_assignee(p_id)
    when 'visit' then app.is_visit_assignee(p_id)
    when 'invoice' then exists (select 1 from public.invoices i where i.id = p_id and i.job_id is not null and app.is_job_assignee(i.job_id))
    when 'property' then app.is_property_assignee(p_id) or app.tech_added(p_id, v_co)
    else false end);
  if not coalesce(v_ok, false) then return; end if;
  return query
  with recursive cu as (
    select p_id as id where p_type = 'customer'
    union select c.id from public.customers c join cu on c.merged_into_customer_id = cu.id where c.company_id = v_co
  ), pr as (
    select p.id from public.properties p where p.company_id = v_co and (p.customer_id in (select id from cu) or (p_type = 'property' and p.id = p_id))
  ), le as (
    select l.id, l.number from public.leads l where l.company_id = v_co and (l.customer_id in (select id from cu) or (p_type = 'lead' and l.id = p_id))
  ), es as (
    select e.id, e.number from public.estimates e
     where e.company_id = v_co and (e.customer_id in (select id from cu) or e.lead_id in (select id from le) or (p_type = 'estimate' and e.id = p_id)
            or (p_type = 'job' and e.id = (select j.estimate_id from public.jobs j where j.id = p_id)))
  ), jo as (
    select j.id, j.number from public.jobs j
     where j.company_id = v_co and (j.customer_id in (select id from cu) or (p_type = 'job' and j.id = p_id) or (p_type = 'lead' and j.estimate_id in (select id from es)))
  ), vi as (
    select v.id from public.visits v
     where v.company_id = v_co and (v.job_id in (select id from jo) or v.lead_id in (select id from le) or (p_type = 'visit' and v.id = p_id)
            or (p_type in ('customer', 'property') and v.property_id in (select id from pr)))
  ), iv as (
    select i.id, i.number from public.invoices i
     where i.company_id = v_co and (i.job_id in (select id from jo) or i.customer_id in (select id from cu) or (p_type = 'invoice' and i.id = p_id))
  )
  select 'customer'::text, cu.id, null::text from cu
  union all select 'property', pr.id, null from pr
  union all select 'lead', le.id, le.number from le
  union all select 'estimate', es.id, es.number from es
  union all select 'job', jo.id, jo.number from jo
  union all select 'visit', vi.id, null from vi
  union all select 'invoice', iv.id, iv.number from iv
  union all select 'payment', p.id, p.receipt_number from public.payments p where p.company_id = v_co and p.invoice_id in (select id from iv)
  union all select 'change_order', c.id, c.number from public.change_orders c where c.company_id = v_co and c.job_id in (select id from jo) and c.deleted_at is null
  union all select 'purchase_order', o.id, o.number from public.purchase_orders o where p_type = 'purchase_order' and o.id = p_id;
end;
$$;
revoke all on function app.card_scope(text, uuid) from public, anon;
grant execute on function app.card_scope(text, uuid) to authenticated;

-- The events of the card with money in them, for who does not read them as rows: the sums taken out. The rules — of public.tech_activities and
-- public.sales_foreign_activities, but from the card's records, not over the whole company
create function app.card_activities(p_company uuid, p_type text, p_id uuid)
returns table (id uuid, subject_type text, subject_id uuid, kind text, direction text, body text, meta jsonb, at timestamptz, actor_id uuid, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.subject_type, a.subject_id, a.kind, a.direction, a.body, app.meta_without_money(a.meta), a.at, a.actor_id, a.created_at
    from app.card_scope(p_type, p_id) s join public.activities a on a.company_id = p_company and a.subject_type = s.et and a.subject_id = s.eid
   where a.deleted_at is null and app.meta_has_money(a.meta)
     and ((app.has_role(p_company, array['tech']) and a.subject_type in ('job', 'customer') and app.tech_sees_activity_subject(p_company, a.subject_type, a.subject_id))
          or (app.has_role(p_company, array['sales']) and app.sales_foreign_subject(p_company, a.subject_type, a.subject_id)))
$$;
revoke all on function app.card_activities(uuid, text, uuid) from public, anon;
grant execute on function app.card_activities(uuid, text, uuid) to authenticated;

-- a sum kept in a document: a whole number of cents; anything else there must not take the whole feed down
create function app.card_cents(p jsonb) returns bigint language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'number' and abs(p::numeric) < 1e15 then round(p::numeric)::bigint end
$$;
revoke all on function app.card_cents(jsonb) from public, anon;
grant execute on function app.card_cents(jsonb) to authenticated;

-- The feed, newest first. p_before / p_before_id — the last row the phone has; the first page also gives the pinned notes and how many rows
-- there are. p_notes — only the notes, over the whole feed.
create function public.card_history(p_type text, p_id uuid, p_before timestamptz default null, p_before_id text default null, p_limit int default 50, p_notes boolean default false)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_co uuid;
  v_tech boolean;
  v_sales boolean;
  v_out jsonb;
begin
  v_co := case p_type
    when 'customer' then (select company_id from public.customers where id = p_id)
    when 'lead' then (select company_id from public.leads where id = p_id)
    when 'estimate' then (select company_id from public.estimates where id = p_id)
    when 'visit' then (select company_id from public.visits where id = p_id)
    when 'property' then (select company_id from public.properties where id = p_id)
    when 'purchase_order' then (select company_id from public.purchase_orders where id = p_id) end;
  -- a job and an invoice a technician (and sales, another's job) does not read as a row: the company of the person, the scope decides
  if v_co is null and p_type in ('job', 'invoice') then
    select m.company_id into v_co from public.memberships m
     where m.user_id = auth.uid() and m.status = 'active' and m.deleted_at is null and app.card_in_company(p_type, p_id, m.company_id) limit 1;
  end if;
  if v_co is null then return jsonb_build_object('items', '[]'::jsonb, 'pinned', '[]'::jsonb, 'total', 0, 'more', false); end if;
  v_tech := app.has_role(v_co, array['tech']);
  v_sales := app.has_role(v_co, array['sales']);

  with s as materialized (select * from app.card_scope(p_type, p_id)),
  -- the signatures as this person may read them
  ap as materialized (
    select a.id, a.estimate_id, a.decision, a.party, a.channel, a.signer_name, a.signer_user_id, a.signed_at,
           case when not v_tech then app.card_cents(a.selection -> 'total') end as cents
      from public.estimate_approvals a join s on s.et = 'estimate' and s.eid = a.estimate_id where a.company_id = v_co and a.deleted_at is null
    union
    select (f.doc ->> 'id')::uuid, (f.doc ->> 'estimate_id')::uuid, f.doc ->> 'decision', f.doc ->> 'party', f.doc ->> 'channel', f.doc ->> 'signer_name',
           (f.doc ->> 'signer_user_id')::uuid, (f.doc ->> 'signed_at')::timestamptz, null::bigint
      from (select x.doc from public.tech_estimate_approvals(v_co) x where v_tech
            union all select x.doc from public.sales_foreign_estimate_approvals(v_co) x where v_sales) f
      join s on s.et = 'estimate' and s.eid = (f.doc ->> 'estimate_id')::uuid
  ),
  st as materialized (
    select e.*, s.number from public.status_events e join s on s.et = e.entity_type and s.eid = e.entity_id where e.company_id = v_co and not p_notes
  ),
  hi as materialized (
    select h.id, h.entity_type, h.entity_id, h.kind, h.changes, h.actor_type, h.actor_id, h.auto, h.started_at, h.at, m.changes as sums, s.number from public.history_entries h join s on s.et = h.entity_type and s.eid = h.entity_id
      left join public.history_entries m on m.of = h.id
     where h.company_id = v_co and not h.money and not p_notes
  ),
  ac as materialized (
    select a.id, a.subject_type, a.subject_id, a.kind, a.direction, a.body, a.meta, a.at, a.actor_id, a.created_at
      from public.activities a join s on s.et = a.subject_type and s.eid = a.subject_id where a.company_id = v_co and a.deleted_at is null and not p_notes
    union
    select x.* from app.card_activities(v_co, p_type, p_id) x where (v_tech or v_sales) and not p_notes
  ),
  -- the photos and files one person added one after another (30 minutes) are one row
  fi as materialized (
    -- from the card's records to their files, by the indexes (never the company's files one by one); a file of a visit is the visit's only
    select f.id, f.created_at, f.created_by, f.kind, s.et, s.eid, s.number from s join public.files f on s.et = 'visit' and f.visit_id = s.eid
     where f.company_id = v_co and f.deleted_at is null and f.kind in ('photo', 'document') and f.measurement_id is null and f.upload_status = 'uploaded' and not p_notes
    union all
    select f.id, f.created_at, f.created_by, f.kind, s.et, s.eid, s.number from s join public.files f on s.et = 'job' and f.job_id = s.eid
     where f.company_id = v_co and f.visit_id is null and f.deleted_at is null and f.kind in ('photo', 'document') and f.measurement_id is null and f.upload_status = 'uploaded' and not p_notes
    union all
    select f.id, f.created_at, f.created_by, f.kind, s.et, s.eid, s.number from s join public.files f on s.et = 'lead' and f.lead_id = s.eid
     where f.company_id = v_co and f.visit_id is null and f.job_id is null and f.deleted_at is null and f.kind in ('photo', 'document') and f.measurement_id is null and f.upload_status = 'uploaded' and not p_notes
    union all
    select f.id, f.created_at, f.created_by, f.kind, s.et, s.eid, s.number from s join public.files f on s.et = 'customer' and f.customer_id = s.eid
     where f.company_id = v_co and f.visit_id is null and f.job_id is null and f.lead_id is null and f.deleted_at is null and f.kind in ('photo', 'document') and f.measurement_id is null
       and f.upload_status = 'uploaded' and not p_notes
  ),
  fg as (
    select g.*, sum(g.new) over (partition by g.created_by, g.et, g.eid order by g.created_at, g.id) as grp
      from (select fi.*, case when fi.created_at - lag(fi.created_at) over (partition by fi.created_by, fi.et, fi.eid order by fi.created_at, fi.id) < interval '30 minutes' then 0 else 1 end as new from fi) g
  ),
  al as (
    -- notes (the address, the estimate and the visit have their own)
    select 'note:' || n.id as id, n.created_at as at, 'note'::text as event, s.et, s.eid, s.number, 'user'::text as actor_type, n.created_by as actor_id, null::bigint as cents,
           jsonb_build_object('body', n.body, 'private', n.visibility = 'private') as data, n.pinned
      from public.notes n join s on s.et = n.subject_type and s.eid = n.subject_id where n.company_id = v_co and n.deleted_at is null
    union all
    -- what was changed by hand; only the sum changed and it is not for this person — nothing
    select 'hist:' || h.id, h.at, h.kind, h.entity_type, h.entity_id, h.number, h.actor_type, h.actor_id, null,
           jsonb_strip_nulls(jsonb_build_object('from', case when h.started_at < h.at then h.started_at end, 'auto', nullif(h.auto, false)))
             || case when h.kind = 'changed' then jsonb_build_object('changes', h.changes || coalesce(h.sums, '{}'::jsonb)) else '{}'::jsonb end, false
      from hi h where (h.kind <> 'changed' or h.changes || coalesce(h.sums, '{}'::jsonb) <> '{}'::jsonb)
    union all
    -- the estimate: made, sent, opened the first time; signed and declined — only when no signature row tells it
    select 'st:' || e.id, e.at, case when e.from_status is null then 'created' else e.to_status end, 'estimate', e.entity_id, e.number,
           case when e.to_status = 'viewed' then 'customer' else e.actor_type end, e.actor_id, case when e.to_status = 'sent' then app.card_cents(v.totals -> 'total') end,
           jsonb_strip_nulls(jsonb_build_object('reason', e.reason)), false
      from st e left join public.estimates x on x.id = e.entity_id and e.to_status = 'sent' and not (v_sales and app.sales_foreign_estimate(e.entity_id))
           left join lateral (select w.totals from public.estimate_versions w where w.estimate_id = x.id and w.sent_at is not null and w.sent_at <= e.at + interval '5 seconds' order by w.version_no desc limit 1) v on true
     where e.entity_type = 'estimate'
       and (e.from_status is null or e.to_status in ('sent', 'viewed', 'expired', 'cancelled_by_customer')
            or (e.to_status = 'approved' and not exists (select 1 from ap where ap.estimate_id = e.entity_id and ap.decision = 'approved'))
            -- the client's refusal has his row, the company's — its own with the words (decline_countersign writes both at one moment)
            or (e.to_status = 'declined' and not exists (select 1 from ap where ap.estimate_id = e.entity_id and ap.decision = 'declined')
                and not exists (select 1 from ac where ac.subject_type = 'estimate' and ac.subject_id = e.entity_id and ac.meta ->> 'action' = 'declined_by_company' and ac.at = e.at)))
    union all
    select 'ap:' || a.id, a.signed_at, case when a.party = 'contractor' then 'countersigned' else a.decision end, 'estimate', a.estimate_id, s.number,
           case when a.party = 'contractor' then 'user' else 'customer' end, case when a.party = 'contractor' then a.signer_user_id end, a.cents,
           jsonb_strip_nulls(jsonb_build_object('name', a.signer_name, 'channel', a.channel)), false
      from ap a join s on s.et = 'estimate' and s.eid = a.estimate_id
     where not p_notes
    union all
    -- a job: made, finished, closed, opened again, cancelled («scheduled», «in progress» are told by its visits)
    select 'st:' || e.id, e.at, case when e.from_status is null then 'created' when e.to_status in ('completed', 'closed', 'cancelled', 'on_hold') then e.to_status else 'reopened' end,
           'job', e.entity_id, e.number, e.actor_type, e.actor_id, null, jsonb_strip_nulls(jsonb_build_object('reason', e.reason)), false
      from st e where e.entity_type = 'job' and (e.from_status is null or e.to_status in ('completed', 'closed', 'cancelled', 'on_hold') or e.from_status in ('completed', 'closed', 'cancelled'))
    union all
    -- a visit: «on the way» at the time of the phone (it may have had no network), «planned» — with the time and the people of that moment
    select 'st:' || e.id, case when e.to_status = 'en_route' then coalesce(v.en_route_at, e.at) else e.at end, case when e.from_status is null then 'created' else e.to_status end, 'visit', e.entity_id, null,
           e.actor_type, e.actor_id, null,
           jsonb_strip_nulls(jsonb_build_object('kind', v.kind, 'reason', case when e.to_status = 'cancelled' then coalesce(v.cancel_reason, e.reason) else e.reason end,
             'text', case when e.to_status in ('cancelled', 'no_show') then v.cancel_reason_text end,
             'starts_at', case when e.from_status is null then coalesce((select h.changes #>> '{starts_at,o}' from hi h where h.entity_type = 'visit' and h.entity_id = v.id and h.changes ? 'starts_at' order by h.started_at limit 1)::timestamptz, v.starts_at) else v.starts_at end,
             'people', case when e.from_status is null then (select jsonb_agg(a.user_id order by a.created_at) from public.visit_assignees a
                                                              where a.visit_id = v.id and a.company_id = v_co and a.created_at <= v.created_at + interval '1 minute') end)), false
      from st e left join public.visits v on v.id = e.entity_id where e.entity_type = 'visit'
    union all
    select 'vw:' || v.id, v.work_started_at, 'started', 'visit', v.id, null, null, null, null, '{}', false
      from public.visits v join s on s.et = 'visit' and s.eid = v.id where v.company_id = v_co and v.work_started_at is not null and not p_notes
    union all
    select 'va:' || a.id, a.created_at, 'assigned', 'visit', a.visit_id, null, case when a.created_by is null then 'system' else 'user' end, a.created_by, null, jsonb_build_object('to', a.user_id), false
      from public.visit_assignees a join s on s.et = 'visit' and s.eid = a.visit_id join public.visits v on v.id = a.visit_id
     where a.company_id = v_co and not p_notes and a.created_at > v.created_at + interval '1 minute'
    union all
    select 'vx:' || a.id, a.deleted_at, 'unassigned', 'visit', a.visit_id, null, case when a.updated_by is null then 'system' else 'user' end, a.updated_by, null, jsonb_build_object('to', a.user_id), false
      from public.visit_assignees a join s on s.et = 'visit' and s.eid = a.visit_id where a.company_id = v_co and a.deleted_at is not null and not p_notes
    union all
    -- a lead: made; its stage — from the app's own row (it has the reason and the time of the phone, «ac» below); here — only a stage no such
    -- row tells, and not the one that followed a fact of this very lead: his estimate sent or signed, his visit planned, a call to him
    select 'st:' || e.id, e.at, case when e.from_status is null then 'created' else 'stage' end, 'lead', e.entity_id, e.number, e.actor_type, e.actor_id, null,
           jsonb_strip_nulls(jsonb_build_object('to', case when e.from_status is not null then app.lead_stage_word(e.to_status) end, 'source_id', case when e.from_status is null then l.source_id end,
             'body', case when e.from_status is null then left(l.message, 300) end, 'reason', e.reason)), false
      from st e left join public.leads l on l.id = e.entity_id
     where e.entity_type = 'lead'
       and (e.from_status is null or not (
             exists (select 1 from ac x where x.subject_type = 'lead' and x.subject_id = e.entity_id and x.kind = 'status' and x.meta ->> 'to' = app.lead_stage_word(e.to_status)
                                          and x.created_at between e.at - interval '5 minutes' and e.at + interval '5 minutes')
             or (e.to_status in ('estimate_sent', 'won')
                 and exists (select 1 from st x join public.estimates y on y.id = x.entity_id and y.lead_id = e.entity_id where x.entity_type = 'estimate'
                                and x.to_status = any (case when e.to_status = 'won' then array['approved', 'awaiting_countersign'] else array['sent'] end)
                                and x.at between e.at - interval '1 minute' and e.at + interval '1 minute'))
             or (e.to_status = 'inspection_scheduled' and exists (select 1 from st x join public.visits y on y.id = x.entity_id and y.lead_id = e.entity_id where x.entity_type = 'visit' and x.from_status is null
                                                                                                         and x.at between e.at - interval '1 minute' and e.at + interval '1 minute'))
             -- his visit cancelled, nobody at home: the server takes the stage back at that very moment
             or (e.to_status = 'contacted' and exists (select 1 from st x join public.visits y on y.id = x.entity_id and y.lead_id = e.entity_id where x.entity_type = 'visit' and x.to_status in ('cancelled', 'no_show')
                                                                                                and x.at = e.at))
             or (e.to_status = 'contacted' and exists (select 1 from ac x where x.subject_type = 'lead' and x.subject_id = e.entity_id and x.kind in ('call', 'sms', 'email', 'reply', 'marketplace')
                                                                            and x.created_at between e.at - interval '1 minute' and e.at + interval '1 minute'))))
    union all
    select 'st:' || e.id, e.at, case when e.to_status = 'draft' then 'created' else e.to_status end, e.entity_type, e.entity_id, e.number, e.actor_type, e.actor_id,
           -- the sum it was sent with: what the first change after the sending says it was, else it is the same still
           case when e.to_status = 'sent' and i.id is not null then coalesce((select app.card_cents(h.sums #> '{total_cents,o}') from hi h where h.entity_type = 'invoice' and h.entity_id = e.entity_id
                                                                                and h.started_at >= e.at and h.sums ? 'total_cents' order by h.started_at, h.id limit 1), i.total_cents) end, jsonb_strip_nulls(jsonb_build_object('reason', e.reason)), false
      from st e left join public.invoices i on i.id = e.entity_id
     where e.entity_type = 'invoice' and (e.to_status in ('sent', 'void') or p_type = 'invoice')
    union all
    select 'st:' || e.id, e.at, case when e.from_status is null then 'created' else e.to_status end, e.entity_type, e.entity_id, e.number,
           case when (e.to_status = 'approved' and c.approval_method in ('on_site', 'portal'))
                     or (e.to_status = 'declined' and exists (select 1 from ac where ac.body = 'change_order_declined' and ac.meta ->> 'change_order_id' = e.entity_id::text and ac.meta ->> 'by' = 'client'))
                then 'customer' else e.actor_type end,
           case when e.to_status = 'approved' and c.approval_method in ('on_site', 'portal') then null else e.actor_id end,
           case when e.to_status in ('sent', 'approved') then c.amount_cents end,
           jsonb_strip_nulls(jsonb_build_object('reason', e.reason, 'text', case when e.to_status = 'declined' then c.declined_reason end, 'name', case when e.to_status = 'approved' then c.signer_name end)), false
      from st e left join public.change_orders c on c.id = e.entity_id where e.entity_type = 'change_order'
    union all
    select 'st:' || e.id, e.at, case when e.from_status is null then 'created' else e.to_status end, e.entity_type, e.entity_id, e.number, e.actor_type, e.actor_id, null, '{}', false
      from st e where e.entity_type = 'purchase_order'
    union all
    -- money: it came — the day it was taken (a card paid by the client himself has no person); voided, returned by the bank, failed — when that happened
    select 'st:' || e.id, case when e.to_status = 'succeeded' then coalesce(p.received_at, e.at) else e.at end, case when e.to_status = 'succeeded' then 'paid' else e.to_status end, 'payment', e.entity_id, e.number,
           case when e.to_status = 'succeeded' and p.id is not null and p.received_by is null and e.actor_id is null then 'customer' else e.actor_type end,
           case when e.to_status = 'succeeded' then coalesce(p.received_by, e.actor_id) else e.actor_id end, p.amount_cents,
           jsonb_strip_nulls(jsonb_build_object('method', p.method, 'text', case e.to_status when 'voided' then p.void_reason when 'returned' then p.return_reason end)), false
      from st e left join public.payments p on p.id = e.entity_id where e.entity_type = 'payment' and e.to_status in ('succeeded', 'voided', 'returned', 'failed')
       -- a refund that failed gives the payment its status back (app.refund_unwind): nothing was paid again
       and not (e.to_status = 'succeeded' and coalesce(e.from_status, '') in ('partially_refunded', 'refunded'))
    union all
    select 'rf:' || r.id, r.created_at, 'refunded', 'payment', r.payment_id, s.number, 'user', r.created_by, r.amount_cents, jsonb_strip_nulls(jsonb_build_object('reason', r.reason)), false
      from public.refunds r join s on s.et = 'payment' and s.eid = r.payment_id where r.company_id = v_co and r.status = 'succeeded' and not p_notes
    union all
    -- a technician: no statuses of the office's records are his; the same facts as on his job today, without a sum (features/jobHistory)
    select 'ti:' || (x.doc ->> 'id'), (x.doc ->> 'sent_at')::timestamptz, 'sent', 'invoice', (x.doc ->> 'id')::uuid, s.number, null, null, null, '{}', false
      from public.tech_invoices(v_co) x join s on s.et = 'invoice' and s.eid = (x.doc ->> 'id')::uuid where v_tech and not p_notes and x.doc ->> 'sent_at' is not null
    union all
    select 'tc:' || (x.doc ->> 'id'), (x.doc ->> 'approved_at')::timestamptz, 'approved', 'change_order', (x.doc ->> 'id')::uuid, s.number, null, null, null, '{}', false
      from public.tech_change_orders(v_co) x join s on s.et = 'change_order' and s.eid = (x.doc ->> 'id')::uuid where v_tech and not p_notes and x.doc ->> 'approved_at' is not null
    union all
    select 'tp:' || p.id, p.received_at, 'paid', 'payment', p.id, p.receipt_number, 'user', p.received_by, null, '{}', false
      from public.payments p join s on s.et = 'payment' and s.eid = p.id where v_tech and not p_notes and p.company_id = v_co and p.status in ('succeeded', 'partially_refunded', 'refunded')
    union all
    -- calls, messages, who was made responsible, a stage moved by hand, a decision of the company on a signed estimate, a link taken away, a lead given
    -- to another client. Left out by what they are, never by the time: a change order's steps (its statuses tell them) and «in work», which
    -- followed an estimate or a visit by itself (meta.via)
    select 'ac:' || a.id, a.at, case when a.kind = 'status' and a.subject_type = 'lead' then 'stage' when a.kind in ('status', 'edited') then coalesce(a.meta ->> 'action', case when a.meta ->> 'what' = 'client' then 'moved' end, a.kind) else a.kind end,
           a.subject_type, a.subject_id, s.number,
           -- a service's message (#5594) has no person: the client wrote it, or the company in the service
           case when a.actor_id is not null then 'user' when a.kind = 'marketplace' and a.direction = 'in' then 'customer' else 'system' end, a.actor_id, null,
           jsonb_strip_nulls(jsonb_build_object('body', a.body, 'direction', a.direction, 'to', a.meta ->> 'to', 'from', a.meta ->> 'from', 'reason', a.meta ->> 'reason', 'outcome', a.meta ->> 'outcome',
             -- the words of a lead lost: kept at the lead, so only for the loss that stands now
             'text', case when a.subject_type = 'lead' and a.meta ->> 'to' in ('lost', 'declined') then (select l.lost_reason_text from public.leads l where l.id = a.subject_id and l.lost_reason = a.meta ->> 'reason') end,
             'auto', case when a.kind = 'marketplace' then a.meta ->> 'auto' end,
             -- the same client asked again: where and what this time
             'service', case when a.kind = 'intake' then a.meta ->> 'service' end, 'address', case when a.kind = 'intake' then a.meta ->> 'address' end, 'city', case when a.kind = 'intake' then a.meta ->> 'city' end,
             'state', case when a.kind = 'intake' then a.meta ->> 'state' end, 'zip', case when a.kind = 'intake' then a.meta ->> 'zip' end,
             'other_address', a.meta ->> 'other_address')), false
      from ac a join s on s.et = a.subject_type and s.eid = a.subject_id
     where not (a.kind = 'edited' and coalesce(a.body, '') in ('change_order_sent', 'change_order_signed', 'change_order_approved', 'change_order_declined'))
       and not (a.kind = 'status' and a.meta ? 'via')
    union all
    -- a change order agreed by word and signed by the client later: no status moves, this row of the server is all that tells it
    select 'as:' || a.id, a.at, 'signed', 'change_order', s.eid, s.number, 'customer', null, case when not v_tech then c.amount_cents end, jsonb_strip_nulls(jsonb_build_object('name', p.signer_name)), false
      from ac a join s on s.et = 'change_order' and s.eid::text = a.meta ->> 'change_order_id'
           left join public.change_orders c on c.id = s.eid
           left join lateral (select x.signer_name from public.change_order_approvals x where x.change_order_id = s.eid and x.channel <> 'manual' and x.decision = 'approved' order by x.signed_at desc limit 1) p on true
     where a.kind = 'edited' and a.body = 'change_order_signed'
    union all
    select 'fi:' || min(f.id::text), max(f.created_at), 'files', f.et, f.eid, max(f.number), case when f.created_by is null then 'customer' else 'user' end, f.created_by, null,
           jsonb_build_object('photos', count(*) filter (where f.kind = 'photo'), 'documents', count(*) filter (where f.kind = 'document')), false
      from fg f group by f.created_by, f.et, f.eid, f.grp
    union all
    select 'tr:' || t.id, t.deleted_at, 'deleted', s.et, s.eid, s.number, 'user', t.deleted_by, null, '{}', false
      from public.trash_entries t join s on s.et = t.kind and s.eid = t.object_id where t.company_id = v_co and not p_notes
    union all
    select 'tb:' || t.id, t.restored_at, 'restored', s.et, s.eid, s.number, 'user', t.restored_by, null, '{}', false
      from public.trash_entries t join s on s.et = t.kind and s.eid = t.object_id where t.company_id = v_co and t.restored_at is not null and not p_notes
    union all
    select 'ta:' || t.id, t.done_at, 'task_done', s.et, s.eid, s.number, 'user', t.done_by, null, jsonb_build_object('title', t.title), false
      from public.tasks t join s on s.et = t.subject_type and s.eid = t.subject_id where t.company_id = v_co and t.done_at is not null and t.deleted_at is null and not p_notes
    union all
    select 'cu:' || c.id, c.created_at, 'created', 'customer', c.id, c.number, case when c.created_by is null then 'system' else 'user' end, c.created_by, null, '{}', false
      from public.customers c join s on s.et = 'customer' and s.eid = c.id where c.company_id = v_co and not p_notes and p_type = 'customer'
    union all
    -- the clients merged into this one: when and by whom (a merged card does not change any more)
    select 'mg:' || c.id, c.updated_at, 'merged', 'customer', c.id, c.number, case when c.updated_by is null then 'system' else 'user' end, c.updated_by, null, jsonb_build_object('name', c.display_name), false
      from public.customers c join s on s.et = 'customer' and s.eid = c.id where c.company_id = v_co and c.merged_into_customer_id is not null and not p_notes and p_type = 'customer'
    union all
    -- the addresses added to the client (the one made together with him, the nearest in the first minute, says nothing new — features/clients)
    select 'pr:' || p.id, p.created_at, 'created', 'property', p.id, null, case when p.created_by is null then 'system' else 'user' end, p.created_by, null,
           jsonb_build_object('address', app.card_address(p)), false
      from public.properties p join s on s.et = 'property' and s.eid = p.id
     where p.company_id = v_co and p.deleted_at is null and not p_notes and p_type in ('property', 'customer')
       and (p_type = 'property' or p.id is distinct from (select q.id from public.properties q join public.customers c on c.id = q.customer_id
                                                           where q.customer_id = p.customer_id and q.company_id = v_co and q.created_by is not distinct from c.created_by
                                                             and q.created_at between c.created_at - interval '1 minute' and c.created_at + interval '1 minute'
                                                           order by abs(extract(epoch from q.created_at - c.created_at)), q.id limit 1))
  ),
  pg as (
    -- pinned past the fiftieth stand in their own day
    select * from al where (not pinned or id in (select x.id from al x where x.pinned order by x.at desc, x.id desc offset 50)) and at is not null and (p_before is null or (at, id) < (p_before, coalesce(p_before_id, ''))) order by at desc, id desc limit v_limit + 1
  ), nu as (select pg.*, row_number() over (order by at desc, id desc) as n from pg)
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(nu) - array['n', 'pinned'] order by nu.n) from nu where nu.n <= v_limit), '[]'::jsonb),
    'more', exists (select 1 from nu where nu.n > v_limit),
    'pinned', case when p_before is null then coalesce((select jsonb_agg(to_jsonb(x) - 'pinned' order by x.at desc) from (select * from al where al.pinned order by al.at desc, al.id desc limit 50) x), '[]'::jsonb) else '[]'::jsonb end,
    'total', case when p_before is null then (select count(*) from al where at is not null) end) into v_out;
  return v_out;
end;
$$;

-- the stage of a lead in the app's words (cloud/statusMap.ts leadStatus)
create function app.lead_stage_word(p text) returns text language sql immutable set search_path = '' as $$
  select case p when 'contacted' then 'replied' when 'qualified' then 'replied' when 'inspection_scheduled' then 'booked' when 'archived' then 'lost' else p end
$$;
create function app.card_address(p public.properties) returns text language sql immutable set search_path = '' as $$
  select nullif(concat_ws(', ', nullif(btrim(p.address_line1), ''), nullif(btrim(p.address_city), '')), '')
$$;
-- a job or an invoice is this company's (the person's own membership is asked by the caller)
create function app.card_in_company(p_type text, p_id uuid, p_company uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_member(p_company) and case p_type
    when 'job' then exists (select 1 from public.jobs j where j.id = p_id and j.company_id = p_company)
    when 'invoice' then exists (select 1 from public.invoices i where i.id = p_id and i.company_id = p_company) else false end
$$;
revoke all on function app.lead_stage_word(text), app.card_address(public.properties), app.card_in_company(text, uuid, uuid) from public, anon;
grant execute on function app.lead_stage_word(text), app.card_address(public.properties), app.card_in_company(text, uuid, uuid) to authenticated;
revoke all on function public.card_history(text, uuid, timestamptz, text, int, boolean) from public, anon;
grant execute on function public.card_history(text, uuid, timestamptz, text, int, boolean) to authenticated;
