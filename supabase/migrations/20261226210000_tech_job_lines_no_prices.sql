-- #5146 (founder 24.12.2026: «Прятать от мастера цены — решай сам»; decided: hidden). A technician reads the lines of his jobs —
-- what to do and how much of it — without prices, and the journal of his jobs without sums. Server side of the screens (#5294).
--   * job_line_items_select: the table is for the office side (app.is_staff; a salesman's foreign job stays closed by jobs_select,
--     #4986). Written as a permission: a role added later gets no price by itself. The role is asked inside the subquery — once per
--     job, not once per line (review: 40 000 lines read by the office — 0.6 s against 3 s).
--   * public.tech_job_line_items(company): the lines of the jobs of the caller's visits (the same jobs as jobs_select gives a
--     technician, the set of public.visit_dues), as (id, doc) by a WHITE list. Not the catalog item: its unit and «material» are
--     given instead («Наряд» prints them) — of a deleted item too (a job keeps its line).
--   * activities_select: an entry with a sum in meta leaves the technician's branch; public.tech_activities(company) gives it with
--     the meta cleaned (app.meta_without_money). The office, sales and the lead branch — as in 20261220210000.
-- What a technician takes on a visit is counted from the job and its invoices (public.visit_dues): unchanged.
-- An app without these readers gets no lines of a job (an empty list) and no journal entry with a sum until it is updated; the payment on a visit is as before.
-- Rule 16: two policies altered in place, new functions only; nothing is dropped or renamed.
-- Rule 18: revoke all from public, anon; execute to authenticated.

alter policy job_line_items_select on public.job_line_items
  using (exists (select 1 from public.jobs j where j.id = job_id and j.company_id = job_line_items.company_id and app.is_staff(j.company_id)));

create function public.tech_job_line_items(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  with mine as (
    -- as jobs_select lets a technician read a job: a live visit of his on it
    select j.id
      from public.jobs j
     where j.company_id = p_company_id and j.deleted_at is null and app.has_role(p_company_id, array['tech'])
       and j.id in (select v.job_id from public.visits v
                      join public.visit_assignees a on a.visit_id = v.id and a.user_id = (select auth.uid()) and a.deleted_at is null
                     where v.company_id = p_company_id and v.deleted_at is null and v.job_id is not null)
  )
  select l.id::text,
         jsonb_build_object('id', l.id, 'job_id', l.job_id, 'position', l.position, 'name', l.name, 'description', l.description,
                            'quantity', l.quantity, 'unit', c.unit, 'material', coalesce(c.kind = 'material', false))
    from mine m
    join public.job_line_items l on l.job_id = m.id and l.company_id = p_company_id and l.deleted_at is null
    left join public.catalog_items c on c.id = l.catalog_item_id and c.company_id = l.company_id
   order by 1;
$$;
revoke all on function public.tech_job_line_items(uuid) from public, anon;
grant execute on function public.tech_job_line_items(uuid) to authenticated;

-- the body of 20261220210000; only the last branch (the technician's) has the new condition, the last one to be asked
alter policy activities_select on public.activities
  using ((app.is_staff(company_id)
          and not (app.has_role(company_id, array['sales']) and app.meta_has_money(meta)
                   and app.sales_foreign_subject(company_id, subject_type, subject_id)))
         or (subject_type = 'lead' and app.can_see_lead(subject_id)
             and exists (select 1 from public.leads l where l.id = subject_id and l.company_id = activities.company_id))
         or (subject_type in ('job', 'customer') and app.tech_sees_activity_subject(company_id, subject_type, subject_id)
             and not app.meta_has_money(meta)));

create function public.tech_activities(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select a.id::text, jsonb_set(to_jsonb(a), '{meta}', coalesce(app.meta_without_money(a.meta), 'null'::jsonb))
    from public.activities a
   where a.company_id = p_company_id and a.deleted_at is null
     and app.has_role(p_company_id, array['tech'])
     and a.subject_type in ('job', 'customer')
     and app.meta_has_money(a.meta)
     and app.tech_sees_activity_subject(p_company_id, a.subject_type, a.subject_id)
   order by 1;
$$;
revoke all on function public.tech_activities(uuid) from public, anon;
grant execute on function public.tech_activities(uuid) to authenticated;
