-- #5146 (founder 24.12.2026: «Прятать от мастера цены — решай сам»; decided: hidden), PR 4: estimates. A technician reads an estimate
-- the office made and the estimate templates without prices — what to do and how much of it. After 20261226220000 (change orders).
-- An estimate he made himself stays his, with its prices (features/techPrices.ts officeEstimate: by created_by).
--   * app.tech_estimate_priced(estimate): his own; or one the client signs on HIS phone now (#3744: the client reads what they sign, offline
--     too, so it comes with the record): sent (the link not taken back: then nobody signs), viewed or waiting for the company, he works at the address and may sign contracts.
--   * estimate_versions / _options / _line_items / _approvals _select: the office side as before (a salesman — not another's deal, #4986); a
--     technician — only a priced one, of an estimate not his only the version that was sent. Written as a permission: a role added
--     later gets no price by itself. can_read_estimate is not asked for the office side any more: company_id is the same down the
--     composite keys, so app.is_staff(company_id) says it once.
--   * public.tech_estimate_versions / _options / _line_items / _approvals (company): the others of the estimates he sees (as
--     estimates_select), as (id, doc) by a WHITE list: no price, sum or discount; of the tax — its rate (his own change order
--     on the job is counted with it, change_order_save refuses another sum). Of the client's choice — the add-ons,
--     of a signed one the deposit too (he takes it, as before).
--   * estimate_templates_select: the office side; public.tech_estimate_templates(company) — the same templates, a line without its price
--     (a $0 line says 0). A linked line takes the catalog's price on the phone as before; another one he prices himself.
--   * change_order_delete: a technician deletes only a draft of his own that nobody saved after him; else change_order_conflict (a hint
--     the old builds know). public.tech_change_orders says which those are (`mine`).
--   * change_order_approve: the answer names the job's sum to the office side only (the phone reads it nowhere).
-- An app without these readers gets an office estimate without its lines and no templates until it is updated; what it sends is taken as before.
-- Bodies: 20261117840000 (delete), 20261226220000 (approve, tech_change_orders) — only the marked lines added.
-- Rule 16: policies altered in place, new functions, three with the same signature; nothing is dropped or renamed.
-- Rule 18: revoke all from public, anon; execute to authenticated.
-- Test: core_rls.sql T795.

create function app.tech_estimate_priced(p_estimate_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.estimates e
                  where e.id = p_estimate_id and app.has_role(e.company_id, array['tech'])
                    and (e.created_by = (select auth.uid())
                         or (e.deleted_at is null and (e.status = 'awaiting_countersign' or (e.status in ('sent', 'viewed') and e.link_revoked_at is null))
                             and app.can_sign_contracts(e.company_id) and app.is_property_assignee(e.property_id))));
$$;
-- by the row's own columns, not looked up by its id: a statement does not see the row it writes (insert … returning of his own version)
create function app.tech_version_row_priced(p_estimate_id uuid, p_version_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.estimates e
                  where e.id = p_estimate_id and app.tech_estimate_priced(e.id)
                    and (e.created_by = (select auth.uid()) or p_version_id = e.sent_version_id));
$$;
create function app.tech_version_priced(p_version_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.estimate_versions v where v.id = p_version_id and app.tech_version_row_priced(v.estimate_id, v.id));
$$;
create function app.tech_option_priced(p_option_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.estimate_options o where o.id = p_option_id and app.tech_version_priced(o.version_id));
$$;
revoke all on function app.tech_estimate_priced(uuid), app.tech_version_row_priced(uuid, uuid), app.tech_version_priced(uuid), app.tech_option_priced(uuid) from public, anon;
grant execute on function app.tech_estimate_priced(uuid), app.tech_version_row_priced(uuid, uuid), app.tech_version_priced(uuid), app.tech_option_priced(uuid) to authenticated;

alter policy estimate_versions_select on public.estimate_versions using (
  (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(estimate_id)))
  or app.tech_version_row_priced(estimate_id, id));
alter policy estimate_options_select on public.estimate_options using (
  (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(app.version_estimate_id(version_id))))
  or app.tech_version_priced(version_id));
alter policy estimate_line_items_select on public.estimate_line_items using (
  (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(app.option_estimate_id(option_id))))
  or app.tech_option_priced(option_id));
alter policy estimate_approvals_select on public.estimate_approvals using (
  (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(estimate_id)))
  or app.tech_version_row_priced(estimate_id, version_id));
alter policy estimate_templates_select on public.estimate_templates using (app.is_staff(company_id));

-- the document of an estimate (p_template — of a template) by a white list of keys. An estimate keeps the tax's rate; a template keeps its settings (the technician's own
-- estimate starts with them) and the catalog item of a line (its price is the catalog's); a line priced $0 there says so. Of a module's mark on a line —
-- everything but its price: by the rule's version and the time the crew's sheet counts the parts as the estimate did (#5149)
create function app.estimate_doc_no_prices(p_doc jsonb, p_template boolean)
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

-- the estimates a technician sees (estimates_select) that are not his own: the addresses of his visits first, the rule once per address
create function app.tech_office_estimates(p_company_id uuid)
returns table (id uuid, status text, current_version_id uuid, sent_version_id uuid) language sql stable security definer set search_path = '' as $$
  with places as materialized (
    select p.property_id from (
      select distinct v.property_id
        from public.visits v
        join public.visit_assignees a on a.visit_id = v.id and a.user_id = (select auth.uid()) and a.deleted_at is null
       where v.company_id = p_company_id and v.deleted_at is null and v.property_id is not null
         and app.has_role(p_company_id, array['tech'])) p
     where app.is_property_assignee(p.property_id)
  )
  select e.id, e.status, e.current_version_id, e.sent_version_id
    from places p join public.estimates e on e.property_id = p.property_id
   where e.company_id = p_company_id and e.deleted_at is null and e.created_by is distinct from (select auth.uid());
$$;
revoke all on function app.tech_office_estimates(uuid) from public, anon;

-- the versions the phone reads: the current one and the one that was sent
create function app.tech_unpriced_versions(p_company_id uuid)
returns table (id uuid) language sql stable security definer set search_path = '' as $$
  select v.id from app.tech_office_estimates(p_company_id) e
    join public.estimate_versions v on v.id in (e.current_version_id, e.sent_version_id) and v.estimate_id = e.id and v.deleted_at is null
   where not app.tech_version_priced(v.id);
$$;
revoke all on function app.tech_unpriced_versions(uuid) from public, anon;

create function public.tech_estimate_versions(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select v.id::text, jsonb_build_object('id', v.id, 'estimate_id', v.estimate_id, 'sent_at', v.sent_at, 'locked_at', v.locked_at,
                                        'template_id', v.template_id, 'row_version', v.row_version,
                                        'calc_inputs', app.estimate_doc_no_prices(v.calc_inputs, false))
    from app.tech_unpriced_versions(p_company_id) h join public.estimate_versions v on v.id = h.id
   order by 1;
$$;
create function public.tech_estimate_options(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select o.id::text, jsonb_build_object('id', o.id, 'version_id', o.version_id, 'name', o.name, 'position', o.position, 'created_at', o.created_at)
    from app.tech_unpriced_versions(p_company_id) h join public.estimate_options o on o.version_id = h.id and o.deleted_at is null
   order by 1;
$$;
create function public.tech_estimate_line_items(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select l.id::text, jsonb_build_object('id', l.id, 'option_id', l.option_id, 'position', l.position, 'name', l.name, 'quantity', l.quantity,
                                        'is_optional', l.is_optional, 'client_visible', l.client_visible)
    from app.tech_unpriced_versions(p_company_id) h
    join public.estimate_options o on o.version_id = h.id and o.deleted_at is null
    join public.estimate_line_items l on l.option_id = o.id and l.deleted_at is null
   order by 1;
$$;
create function public.tech_estimate_approvals(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select a.id::text, jsonb_build_object('id', a.id, 'estimate_id', a.estimate_id, 'version_id', a.version_id, 'option_id', a.option_id,
           'decision', a.decision, 'party', a.party, 'channel', a.channel, 'method', a.method, 'signed_at', a.signed_at,
           'signer_name', a.signer_name, 'signer_user_id', a.signer_user_id, 'signer_title', a.signer_title, 'signer_his', a.signer_his,
           'signature_svg', a.signature_svg,
           'selection', (select jsonb_object_agg(e.key, e.value) from jsonb_each(case when jsonb_typeof(a.selection) = 'object' then a.selection end) e
                          where e.key = 'addon_ids' or (e.key = 'deposit' and h.status = 'approved')))
    from app.tech_office_estimates(p_company_id) h
    join public.estimate_approvals a on a.estimate_id = h.id and a.deleted_at is null
   where not app.tech_version_row_priced(a.estimate_id, a.version_id)
   order by 1;
$$;
create function public.tech_estimate_templates(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select t.id::text, jsonb_build_object('id', t.id, 'name', t.name, 'module_key', t.module_key, 'archived_at', t.archived_at, 'row_version', t.row_version,
                                        'doc', app.estimate_doc_no_prices(t.doc, true))
    from public.estimate_templates t
   where t.company_id = p_company_id and t.deleted_at is null and app.has_role(p_company_id, array['tech'])
   order by 1;
$$;
revoke all on function public.tech_estimate_versions(uuid), public.tech_estimate_options(uuid), public.tech_estimate_line_items(uuid),
                       public.tech_estimate_approvals(uuid), public.tech_estimate_templates(uuid) from public, anon;
grant execute on function public.tech_estimate_versions(uuid), public.tech_estimate_options(uuid), public.tech_estimate_line_items(uuid),
                          public.tech_estimate_approvals(uuid), public.tech_estimate_templates(uuid) to authenticated;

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
           'signed_via', s.channel,
           -- his own, nobody saved it after him: he may delete it (change_order_delete)
           'mine', case when c.created_by = (select auth.uid()) and c.updated_by = (select auth.uid()) then true end,
           'amount_cents', case when (c.status in ('draft', 'sent') and m.status not in ('closed', 'cancelled'))
                                  or (c.status = 'approved' and c.approval_method = 'manual' and s.channel is null and m.status <> 'cancelled')
                                then c.amount_cents end))
         || jsonb_build_object('doc', jsonb_build_object('lines', coalesce((
              select jsonb_agg((select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(l.value) e
                                 where e.key in ('id', 'name', 'quantity', 'unit', 'isOptional', 'selected', 'clientVisible')) order by l.ordinality)
                from jsonb_array_elements(case when jsonb_typeof(c.doc -> 'lines') = 'array' then c.doc -> 'lines' else '[]'::jsonb end) with ordinality l
               where jsonb_typeof(l.value) = 'object'), '[]'::jsonb)))
    from mine m
    join public.change_orders c on c.job_id = m.id and c.company_id = p_company_id and c.deleted_at is null
    left join lateral (select x.channel from public.change_order_approvals x
                        where x.company_id = c.company_id and x.change_order_id = c.id and x.decision = 'approved'
                          and x.channel in ('on_site', 'portal') and x.signature_svg is not null
                        order by x.signed_at, x.id limit 1) s on true
   order by 1;
$$;
revoke all on function public.tech_change_orders(uuid) from public, anon;
grant execute on function public.tech_change_orders(uuid) to authenticated;

create or replace function public.change_order_delete(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders;
begin
  if auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or not app.change_order_can_write(co.company_id, co.job_id) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  perform 1 from public.jobs where id = co.job_id for update;
  select * into co from public.change_orders where id = p_id for update;
  if co.deleted_at is not null then
    return jsonb_build_object('id', co.id, 'status', 'replay');
  end if;
  if co.status <> 'draft' then
    raise exception 'change order: only a draft is deleted' using errcode = '22023', hint = 'change_order_locked';
  end if;
  -- #5146: a technician — only his own, saved by nobody after him: what the office priced is not his to take away
  if not app.is_staff(co.company_id) and (co.created_by is distinct from auth.uid() or co.updated_by is distinct from auth.uid()) then
    raise exception 'change order: changed meanwhile' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  update public.change_orders set deleted_at = now() where id = co.id;
  return jsonb_build_object('id', co.id, 'status', 'deleted');
end;
$$;
revoke all on function public.change_order_delete(uuid) from public, anon;
grant execute on function public.change_order_delete(uuid) to authenticated;

create or replace function public.change_order_approve(p_id uuid, p_method text,
                                                       p_signature_svg text default null, p_consent boolean default false,
                                                       p_expected_cents bigint default null, p_row_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders; r jsonb;
begin
  -- #5146: a technician and a change order with nothing left to sign: the answer does not depend on the sum he names
  select * into co from public.change_orders where id = p_id and deleted_at is null;
  if co.id is not null and p_expected_cents is not null and not app.is_staff(co.company_id) and app.change_order_can_write(co.company_id, co.job_id) then
    if co.status = 'declined' then
      raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
    end if;
    if co.status = 'approved'
       and exists (select 1 from public.change_order_approvals a
                    where a.company_id = co.company_id and a.change_order_id = co.id and a.decision = 'approved' and a.channel in ('on_site', 'portal'))
       and not exists (select 1 from public.change_order_approvals a
                        where a.company_id = co.company_id and a.change_order_id = co.id and a.decision = 'approved' and a.created_by = auth.uid()) then
      raise exception 'change order: signed meanwhile' using errcode = '22023', hint = 'change_order_conflict';
    end if;
  end if;
  r := app.change_order_approve_as(p_id, p_method, p_signature_svg, p_consent, p_expected_cents, p_row_version, null);
  -- #5146: the job's sum — the office side's
  return case when app.is_staff(co.company_id) then r else r - 'contract_total_cents' end;
end;
$$;
revoke all on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint) from public, anon;
grant execute on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint) to authenticated;
