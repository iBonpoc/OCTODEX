-- #4986 (founder 20.12.2026, #2116/#2121: «давай так, как ты советуешь»): a salesman sees other people's estimates and jobs
-- WITHOUT money; he sends, signs and edits only his own. His deal (#2075, app.sales_deal_estimate): an estimate he made or
-- one of a lead he leads; a job of such an estimate or one without an estimate he made himself (jobs.created_by).
--   * the base tables give a salesman only his deals' money rows: estimate_versions / options / line_items / approvals,
--     the cost side (estimate_line_costs, estimate_version_costs — sales with view_costs too), jobs (with job_line_items,
--     job_tags, custom_field_values that follow jobs), activities with a sum in meta. The estimates header has no money:
--     unchanged. An older phone of a salesman simply loads fewer rows (as #2075) — until the app reads the readers below.
--   * the readers public.sales_foreign_*(company) (security definer, read-only): the rows of other people's deals the base
--     tables no longer give him, as (id, doc jsonb) WITHOUT the money keys (id — the order the app pages by) (a deny list per table; T4986 pins the tables' columns, so
--     a new column is decided here). For anyone but a salesman they return nothing (the office and the tech read the tables).
--     The rights are written out (company member + role sales), not taken from a policy: a definer skips RLS.
--   * writes: app.can_edit_estimate — the office side (owner, admin, office) or a salesman on his own deal (a tech as
--     before); jobs_update — the same for jobs. He does not edit another's estimate (its versions, options, lines, costs) or job.
--   * on-site signing of another's estimate — refused as «estimate not found», FIRST, before the total is compared (the
--     wrappers of 20261112030000 answered estimate_total_mismatch: a total oracle): sign_estimate_on_site (3, 4 args),
--     accept_on_site (8, 9 args), countersign_estimate, portal_accept on_site. The bodies are the last versions (taken from
--     the database after every migration before this one) with the one added condition; signatures and rights the same.
-- Rule 16: policies altered in place, function bodies replaced, new functions only; nothing renamed or dropped.
-- Rule 18: new functions — revoke all from public, anon; execute to authenticated (the app's readers; the policies call the
-- app.* helpers). The replaced public functions keep their rights (repeated below).

-- ---- who: a salesman's foreign deal ------------------------------------------------------------------------------------
create or replace function app.sales_deal_job(p_job_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
     where j.id = p_job_id
       and ((j.estimate_id is null and j.created_by = (select auth.uid()))
            or (j.estimate_id is not null and app.sales_deal_estimate(j.estimate_id)))
  );
$$;
revoke all on function app.sales_deal_job(uuid) from public, anon;
grant execute on function app.sales_deal_job(uuid) to authenticated;

-- the caller is a salesman of the estimate's company and it is not his deal (false for everyone else and for no estimate)
create or replace function app.sales_foreign_estimate(p_estimate_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.estimates e
     where e.id = p_estimate_id
       and app.has_role(e.company_id, array['sales'])
       and not app.sales_deal_estimate(e.id)
  );
$$;
revoke all on function app.sales_foreign_estimate(uuid) from public, anon;
grant execute on function app.sales_foreign_estimate(uuid) to authenticated;

create or replace function app.sales_foreign_job(p_job_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
     where j.id = p_job_id
       and app.has_role(j.company_id, array['sales'])
       and not app.sales_deal_job(j.id)
  );
$$;
revoke all on function app.sales_foreign_job(uuid) from public, anon;
grant execute on function app.sales_foreign_job(uuid) to authenticated;

-- a change order of a salesman's foreign job (a definer: he does not read another's change orders, so a subquery in a
-- policy would find nothing and let the row through)
create or replace function app.sales_foreign_change_order(p_change_order_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.change_orders c where c.id = p_change_order_id and app.sales_foreign_job(c.job_id));
$$;
revoke all on function app.sales_foreign_change_order(uuid) from public, anon;
grant execute on function app.sales_foreign_change_order(uuid) to authenticated;

-- a journal entry's meta without any sum: every top-level key that names money (amount_cents, tax_cents, total, subtotal,
-- contract_total_cents, applied/credit/remaining/refunded/cost_cents, price, balance, deposit, discount, margin, markup,
-- bps/ppm/rate, fee, sum… — the short words as whole parts of a key (tax_cents, taxCents; not «summary», «generated»).
-- Only a salesman's foreign rows lose those keys. The server writes
-- sums as flat top-level keys today; a new nested sum must be added here (T4986 checks the known ones).
create or replace function app.meta_without_money(p_meta jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_meta) = 'object'
              then coalesce((select jsonb_object_agg(k, v) from jsonb_each(p_meta) as x(k, v)
                              where k !~* '(cents|total|amount|price|cost|balance|deposit|discount|margin|markup)'
                                and k !~* '(^|_)(tax|paid|owed?|bps|ppm|rate|fees?|credit|sum)(_|$)'
                                and k !~ '(Tax|Paid|Owe|Bps|Ppm|Rate|Fee|Credit|Sum)'), '{}'::jsonb)
              else p_meta end;
$$;
revoke all on function app.meta_without_money(jsonb) from public, anon;
grant execute on function app.meta_without_money(jsonb) to authenticated;

-- the subject of a journal entry is a salesman's foreign deal: another's estimate / job / invoice / change order; a client,
-- a lead or anything else with a sum — foreign unless a lead he leads
create or replace function app.sales_foreign_subject(p_company_id uuid, p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.has_role(p_company_id, array['sales'])
     and case p_type
           when 'estimate' then not app.sales_deal_estimate(p_id)
           when 'job' then not app.sales_deal_job(p_id)
           when 'invoice' then not app.sales_deal_invoice(p_id)
           when 'change_order' then not exists (select 1 from public.change_orders c where c.id = p_id and c.company_id = p_company_id
                                                                                       and app.sales_deal_job(c.job_id))
           -- a lead's money (its budget) is #4994; sales see every lead (app.can_see_lead) — not hidden here
           when 'lead' then false
           else true
         end;
$$;
revoke all on function app.sales_foreign_subject(uuid, text, uuid) from public, anon;
grant execute on function app.sales_foreign_subject(uuid, text, uuid) to authenticated;

-- ---- writes: the office side, or a salesman on his own deal ------------------------------------------------------------
create or replace function app.can_edit_estimate(p_estimate_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.estimates e
    where e.id = p_estimate_id
      and e.deleted_at is null
      and ((app.is_staff(e.company_id) and (not app.has_role(e.company_id, array['sales']) or not app.sales_foreign_estimate(e.id)))
           or (app.has_role(e.company_id, array['tech'])
               and e.created_by = auth.uid()
               and e.status = 'draft'))
  );
$$;
revoke all on function app.can_edit_estimate(uuid) from public, anon;
grant execute on function app.can_edit_estimate(uuid) to authenticated;

-- tags and custom fields of another's job: not his to change either (the FK skips RLS, so the id from a reader would do)
alter policy job_tags_insert on public.job_tags
  with check (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(job_id))
              and exists (select 1 from public.tags t where t.id = job_tags.tag_id and t.company_id = job_tags.company_id
                                                    and t.deleted_at is null and t.is_active));
alter policy job_tags_delete on public.job_tags
  using (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(job_id)));
alter policy custom_field_values_insert on public.custom_field_values
  with check (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(entity_id)));
alter policy custom_field_values_update on public.custom_field_values
  using (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(entity_id)))
  with check (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(entity_id)));

alter policy jobs_update on public.jobs
  using (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(id)))
  with check (app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(id)));

-- ---- reads: a salesman's foreign deal leaves the base tables -----------------------------------------------------------
alter policy estimate_versions_select on public.estimate_versions
  using (app.is_member(company_id) and app.can_read_estimate(estimate_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(estimate_id)));
alter policy estimate_options_select on public.estimate_options
  using (app.is_member(company_id) and app.can_read_estimate(app.version_estimate_id(version_id))
         and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(app.version_estimate_id(version_id))));
alter policy estimate_line_items_select on public.estimate_line_items
  using (app.is_member(company_id) and app.can_read_estimate(app.option_estimate_id(option_id))
         and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(app.option_estimate_id(option_id))));
alter policy estimate_approvals_select on public.estimate_approvals
  using (app.is_member(company_id) and app.can_read_estimate(estimate_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(estimate_id)));
alter policy estimate_line_costs_select on public.estimate_line_costs
  using (app.can_view_costs(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(app.line_item_estimate_id(line_item_id))));
alter policy estimate_version_costs_select on public.estimate_version_costs
  using (app.can_view_costs(company_id) and app.can_read_estimate(app.version_estimate_id(version_id))
         and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_estimate(app.version_estimate_id(version_id))));
-- the cost side of a change order of another's job (sales with view_costs — #4999 review Б1)
alter policy change_order_line_costs_select on public.change_order_line_costs
  using (app.can_view_costs(company_id)
         and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_change_order(change_order_id)));
alter policy jobs_select on public.jobs
  using ((app.is_staff(company_id) and (not app.has_role(company_id, array['sales']) or not app.sales_foreign_job(id)))
         or (app.has_role(company_id, array['tech']) and deleted_at is null and app.is_job_assignee(id)));
alter policy activities_select on public.activities
  using ((app.is_staff(company_id)
          and not (app.has_role(company_id, array['sales']) and meta is distinct from app.meta_without_money(meta)
                   and app.sales_foreign_subject(company_id, subject_type, subject_id)))
         or (subject_type = 'lead' and app.can_see_lead(subject_id)
             and exists (select 1 from public.leads l where l.id = subject_id and l.company_id = activities.company_id))
         or (subject_type in ('job', 'customer') and app.tech_sees_activity_subject(company_id, subject_type, subject_id)));

-- ---- the readers: another's deal without money (read-only; nothing for anyone but a salesman of the company) -----------
-- Kept: the scope / intro / terms text (the record of the work; a sum typed into free text is the office's own words),
-- the names and quantities of the lines (the founder: «позиции с ценами — скрыты» — the prices, not the scope). Not the
-- catalog item of a line (quantity × the catalog's price would give the sum back — review of #4999).
-- Every policy asks the cheap «is a salesman» first: the office and the tech never call the deal functions per row.
create or replace function public.sales_foreign_estimate_versions(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select v.id::text, to_jsonb(v) - array['totals', 'calc_inputs', 'calc_outputs', 'deposit_rule', 'payment_schedule', 'bond_attestation',
                             'tax_enabled', 'tax_rate_id', 'tax_rate_bps', 'tax_rate_ppm', 'tax_profile_id', 'tax_mode',
                             'include_purchase_tax_in_cost', 'pdf_file_id', 'content_hash']
    from public.estimate_versions v
   where v.company_id = p_company_id and v.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_estimate(v.estimate_id)
   order by 1;
$$;
create or replace function public.sales_foreign_estimate_options(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select o.id::text, to_jsonb(o) - array['discount_mode', 'discount_value', 'tax_enabled', 'tax_rate_id']
    from public.estimate_options o
   where o.company_id = p_company_id and o.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_estimate(app.version_estimate_id(o.version_id))
   order by 1;
$$;
create or replace function public.sales_foreign_estimate_line_items(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select l.id::text, to_jsonb(l) - array['unit_price_cents', 'line_total_cents', 'catalog_item_id', 'assembly_id', 'is_override']
    from public.estimate_line_items l
   where l.company_id = p_company_id and l.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_estimate(app.option_estimate_id(l.option_id))
   order by 1;
$$;
create or replace function public.sales_foreign_estimate_approvals(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select a.id::text, to_jsonb(a) - array['selection', 'signature_svg', 'document_hash']
    from public.estimate_approvals a
   where a.company_id = p_company_id and a.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_estimate(a.estimate_id)
   order by 1;
$$;
create or replace function public.sales_foreign_jobs(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select j.id::text, to_jsonb(j) - array['contract_total_cents', 'co_total_cents', 'co_tax_cents', 'tax_enabled', 'tax_rate_bps', 'tax_rate_ppm']
    from public.jobs j
   where j.company_id = p_company_id and j.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_job(j.id)
   order by 1;
$$;
create or replace function public.sales_foreign_job_line_items(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select l.id::text, to_jsonb(l) - array['unit_price_cents', 'line_total_cents', 'catalog_item_id']
    from public.job_line_items l
   where l.company_id = p_company_id and l.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_job(l.job_id)
   order by 1;
$$;
create or replace function public.sales_foreign_job_tags(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select t.job_id::text || ':' || t.tag_id::text, to_jsonb(t)
    from public.job_tags t
   where t.company_id = p_company_id
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_job(t.job_id)
   order by 1;
$$;
create or replace function public.sales_foreign_job_field_values(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select f.id::text, to_jsonb(f)
    from public.custom_field_values f
   where f.company_id = p_company_id and f.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_job(f.entity_id)
   order by 1;
$$;
create or replace function public.sales_foreign_activities(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select a.id::text, jsonb_set(to_jsonb(a), '{meta}', coalesce(app.meta_without_money(a.meta), 'null'::jsonb))
    from public.activities a
   where a.company_id = p_company_id and a.deleted_at is null
     and app.has_role(p_company_id, array['sales'])
     and a.meta is distinct from app.meta_without_money(a.meta)
     and app.sales_foreign_subject(p_company_id, a.subject_type, a.subject_id)
   order by 1;
$$;
do $$
declare f text;
begin
  foreach f in array array['sales_foreign_estimate_versions', 'sales_foreign_estimate_options', 'sales_foreign_estimate_line_items',
                           'sales_foreign_estimate_approvals', 'sales_foreign_jobs', 'sales_foreign_job_line_items',
                           'sales_foreign_job_tags', 'sales_foreign_job_field_values', 'sales_foreign_activities'] loop
    execute format('revoke all on function public.%I(uuid) from public, anon', f);
    execute format('grant execute on function public.%I(uuid) to authenticated', f);
  end loop;
end $$;

-- ---- on-site signing of another's estimate: refused first (the last bodies + «or app.sales_foreign_estimate») -----------
CREATE OR REPLACE FUNCTION public.sign_estimate_on_site(p_estimate_id uuid, p_signer text, p_svg text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.estimates; v public.estimate_versions; o public.estimate_options; t record;
begin
  if coalesce(trim(p_signer), '') = '' or coalesce(p_svg, '') = '' then
    raise exception 'name and signature are required' using errcode = '22023';
  end if;
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null for update;
  if not found or not app.is_staff(e.company_id) and not app.can_read_estimate(e.id) or app.sales_foreign_estimate(e.id) then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  if not app.can_sign_contracts(e.company_id) then
    -- the client signs on an employee's device: only someone who may sign contracts (security-check 05.11)
    raise exception 'on-site signature requires an employee who may sign contracts' using errcode = '42501';
  end if;
  if e.status in ('awaiting_countersign', 'approved') then
    return e.status;                                      -- repeat: nothing doubles
  end if;
  -- after the repeat (a queued repeat answers as before), before the insert (no bare check_violation of the table)
  if char_length(trim(p_signer)) > 120 or octet_length(p_svg) > 65536 then
    raise exception 'signer name or signature is too long' using errcode = '22023', hint = 'signature_too_long';
  end if;
  if e.status not in ('sent', 'viewed') then
    raise exception 'estimate is not open for approval (status %)', e.status using errcode = '22023';
  end if;
  if e.link_revoked_at is not null then
    raise exception 'the estimate link was revoked' using errcode = '22023';
  end if;
  select * into v from public.estimate_versions where id = e.sent_version_id;
  if not found or v.locked_at is null then
    raise exception 'the estimate was not sent (no locked version)' using errcode = '22023';
  end if;
  select * into o from public.estimate_options where version_id = v.id and deleted_at is null order by position, created_at limit 1;
  select * into t from app.estimate_option_totals(v.id, o.id, '{}');
  insert into public.estimate_approvals (company_id, estimate_id, version_id, option_id, decision, signer_name, signature_svg,
                                         esign_consent, channel, selection, party, document_hash, signer_user_id)
  values (e.company_id, e.id, v.id, o.id, 'approved', trim(p_signer), p_svg, true, 'on_site',
          jsonb_build_object('addon_ids', '[]'::jsonb, 'subtotal', t.subtotal, 'discount', t.discount, 'tax', t.tax, 'total', t.total, 'deposit', t.deposit),
          'customer', encode(sha256(convert_to(coalesce(v.calc_inputs::text, '') || coalesce(v.id::text, ''), 'UTF8')), 'hex'),
          auth.uid());                                    -- whose device the client signed on
  perform set_config('app.signing_estimate', e.id::text, true);
  update public.estimates set status = 'awaiting_countersign' where id = e.id;
  perform set_config('app.signing_estimate', '', true);
  return 'awaiting_countersign';
end;
$function$;

CREATE OR REPLACE FUNCTION public.sign_estimate_on_site(p_estimate_id uuid, p_signer text, p_svg text, p_total_cents bigint)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.estimates; v public.estimate_versions; o public.estimate_options; t record;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null for update;
  if not found or not app.is_staff(e.company_id) and not app.can_read_estimate(e.id) or app.sales_foreign_estimate(e.id) then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  if not app.can_sign_contracts(e.company_id) then
    raise exception 'on-site signature requires an employee who may sign contracts' using errcode = '42501';
  end if;
  -- only an estimate open for the signature is counted; a repeat or anything else answers as the old door does
  if e.status in ('sent', 'viewed') and e.link_revoked_at is null then
    select * into v from public.estimate_versions where id = e.sent_version_id;
    if found and v.locked_at is not null then
      select * into o from public.estimate_options where version_id = v.id and deleted_at is null order by position, created_at limit 1;
      select * into t from app.estimate_option_totals(v.id, o.id, '{}');
      if p_total_cents is null or t.total is distinct from p_total_cents then
        raise exception 'the estimate changed: the client saw another total' using errcode = '22023', hint = 'estimate_total_mismatch';
      end if;
    end if;
  end if;
  return public.sign_estimate_on_site(p_estimate_id, p_signer, p_svg);
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_on_site(p_estimate_id uuid, p_option_id uuid, p_addon_ids uuid[], p_signer text, p_svg text, p_consent boolean, p_job_id uuid DEFAULT NULL::uuid, p_invoice_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.estimates; v_r text;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null;
  -- the same rows the person reads (estimates_select): staff, or a tech — his own estimate or one on his property
  if not found or not (app.is_staff(e.company_id)
                       or (app.has_role(e.company_id, array['tech'])
                           and (e.created_by = (select auth.uid()) or app.is_property_assignee(e.property_id)))) or app.sales_foreign_estimate(e.id) then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  if e.status not in ('sent', 'viewed', 'awaiting_countersign', 'approved') then
    raise exception 'the estimate is not sent yet (status %)', e.status using errcode = '22023';
  end if;
  v_r := app.estimate_client_accept(e.id, null, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, 'on_site', p_job_id, p_invoice_id);
  return jsonb_build_object('result', v_r, 'status', (select status from public.estimates where id = e.id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_on_site(p_estimate_id uuid, p_option_id uuid, p_addon_ids uuid[], p_signer text, p_svg text, p_consent boolean, p_job_id uuid, p_invoice_id uuid, p_total_cents bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.estimates; v public.estimate_versions; o public.estimate_options; t record;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null for update;
  -- the same rows the person reads (estimates_select), as the old door
  if not found or not (app.is_staff(e.company_id) or app.can_read_estimate(e.id)) or app.sales_foreign_estimate(e.id) then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  -- the right to sign first (as sign_estimate_on_site): someone without it never learns how the total stands
  if not app.can_sign_contracts(e.company_id) then
    raise exception 'on-site signature requires an employee who may sign contracts' using errcode = '42501';
  end if;
  if e.status in ('sent', 'viewed') and e.link_revoked_at is null then
    select * into v from public.estimate_versions where id = e.sent_version_id;
    select * into o from public.estimate_options where id = p_option_id and version_id = v.id and deleted_at is null;
    if found then
      select * into t from app.estimate_option_totals(v.id, o.id, p_addon_ids);
      if p_total_cents is null or t.total is distinct from p_total_cents then
        raise exception 'the estimate changed: the client saw another total' using errcode = '22023', hint = 'estimate_total_mismatch';
      end if;
    end if;
  end if;
  return public.accept_on_site(p_estimate_id, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, p_job_id, p_invoice_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.countersign_estimate(p_estimate_id uuid, p_svg text DEFAULT NULL::text, p_member_signature_id uuid DEFAULT NULL::uuid, p_job_id uuid DEFAULT NULL::uuid, p_invoice_id uuid DEFAULT NULL::uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e public.estimates; ca public.estimate_approvals; m public.memberships; s public.member_signatures;
  v_name text; v_method text;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null for update;
  if not found or not app.is_member(e.company_id) or not (app.is_staff(e.company_id) or app.can_read_estimate(e.id)) or app.sales_foreign_estimate(e.id) then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  if e.status = 'approved' then
    return 'approved';                                    -- repeat (network, double tap): nothing doubles
  end if;
  if e.status <> 'awaiting_countersign' then
    raise exception 'the client has not signed this estimate (status %)', e.status using errcode = '22023';
  end if;
  if not app.can_sign_contracts(e.company_id) then
    raise exception 'no right to sign contracts for the company' using errcode = '42501';
  end if;
  select * into m from public.memberships where company_id = e.company_id and user_id = auth.uid() and status = 'active' and deleted_at is null;
  -- #1601: an active employee of the company signs for it, never a subcontractor (not only the right above)
  if not found or m.role = 'subcontractor' then
    raise exception 'no right to sign contracts for the company' using errcode = '42501';
  end if;
  -- #1599: the name under the company's signature is the signer's account (its full name, else its email), not the text
  -- typed with a saved signature
  select coalesce(nullif(trim(u.full_name), ''), u.email) into v_name from public.users u where u.id = auth.uid();
  if p_member_signature_id is not null then
    select * into s from public.member_signatures
     where id = p_member_signature_id and company_id = e.company_id and user_id = auth.uid() and revoked_at is null;
    if not found then
      raise exception 'not your current signature' using errcode = '42501';
    end if;
    v_method := 'saved';
  elsif coalesce(p_svg, '') <> '' then
    insert into public.member_signatures (company_id, user_id, svg, name, title)
    values (e.company_id, auth.uid(), p_svg, coalesce(nullif(trim(v_name), ''), 'Employee'), m.title)
    returning * into s;
    v_method := 'drawn';
  else
    raise exception 'a signature is required' using errcode = '22023';
  end if;
  select * into ca from public.estimate_approvals
   where estimate_id = e.id and party = 'customer' and decision = 'approved' order by signed_at desc limit 1;
  -- security-check 05.11: the company signs only what the client signed — the client's signature on the sent version
  if ca.id is null or e.sent_version_id is null or ca.version_id is distinct from e.sent_version_id
     or not exists (select 1 from public.estimate_versions where id = e.sent_version_id and locked_at is not null) then
    raise exception 'no client signature on the sent version' using errcode = '22023';
  end if;

  insert into public.estimate_approvals (company_id, estimate_id, version_id, option_id, decision, signer_name, signature_svg,
                                         esign_consent, channel, party, signer_user_id, signer_title, signer_his,
                                         member_signature_id, method, document_hash)
  values (e.company_id, e.id, ca.version_id, ca.option_id, 'approved', coalesce(nullif(trim(v_name), ''), 'Employee'), s.svg, true,
          case when ca.channel = 'on_site' then 'on_site' else 'app' end, 'contractor', auth.uid(),
          nullif(trim(m.title), ''),   -- #1599: the profile title only (owner/admin set it), never the one typed with the signature
          m.his_registration_number, s.id, v_method, ca.document_hash);
  perform app.execute_estimate(e.id, p_job_id, p_invoice_id);
  return 'approved';
end;
$function$;

CREATE OR REPLACE FUNCTION public.portal_accept(p_token text, p_option_id uuid, p_addon_ids uuid[], p_signer text, p_svg text, p_consent boolean, p_channel text DEFAULT 'portal'::text, p_job_id uuid DEFAULT NULL::uuid, p_visit_id uuid DEFAULT NULL::uuid, p_invoice_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_company uuid; v_status text;
begin
  select id, company_id, status into v_id, v_company, v_status from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if not found or p_token is null then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  -- on site by the token (an old app): only someone who reads this estimate, as accept_on_site (#2020);
  -- a signature already made goes on to the «repeat» answer as before (an old phone's queue, rule 16)
  if p_channel = 'on_site' and v_status not in ('awaiting_countersign', 'approved')
     and (not (app.is_staff(v_company) or app.can_read_estimate(v_id)) or app.sales_foreign_estimate(v_id)) then
    raise exception 'estimate not found' using errcode = 'P0002';
  end if;
  -- #3724: the client by the link acts with no account — no id of someone logged in to another company in this one's records
  if p_channel is distinct from 'on_site' and not app.is_member(v_company) then
    perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  end if;
  perform app.estimate_client_accept(v_id, p_token, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, p_channel, p_job_id, p_invoice_id);
  return public.portal_estimate(p_token);
end;
$function$;
revoke all on function public.sign_estimate_on_site(uuid, text, text) from public, anon;
grant execute on function public.sign_estimate_on_site(uuid, text, text) to authenticated, service_role;
revoke all on function public.sign_estimate_on_site(uuid, text, text, bigint) from public, anon;
grant execute on function public.sign_estimate_on_site(uuid, text, text, bigint) to authenticated, service_role;
revoke all on function public.accept_on_site(uuid, uuid, uuid[], text, text, boolean, uuid, uuid) from public, anon;
grant execute on function public.accept_on_site(uuid, uuid, uuid[], text, text, boolean, uuid, uuid) to authenticated, service_role;
revoke all on function public.accept_on_site(uuid, uuid, uuid[], text, text, boolean, uuid, uuid, bigint) from public, anon;
grant execute on function public.accept_on_site(uuid, uuid, uuid[], text, text, boolean, uuid, uuid, bigint) to authenticated, service_role;
revoke all on function public.countersign_estimate(uuid, text, uuid, uuid, uuid) from public, anon;
grant execute on function public.countersign_estimate(uuid, text, uuid, uuid, uuid) to authenticated, service_role;
-- portal_accept is the client's door (anon, by the link) — its rights stay as they were
revoke all on function public.portal_accept(text, uuid, uuid[], text, text, boolean, text, uuid, uuid, uuid) from public;
grant execute on function public.portal_accept(text, uuid, uuid[], text, text, boolean, text, uuid, uuid, uuid) to anon, authenticated, service_role;
