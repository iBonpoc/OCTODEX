-- #5354: a salesman reads the change orders of his deals, but not that the client signed one: change_order_approvals are the
-- office's only (20261117830000), so «agreed by word» stayed on his card and on the PDF after the client had signed.
--   * public.sales_change_order_signatures(company): (id, channel) — the change order and where the client signed it
--     (on_site / portal). Nothing else of the signature: the drawing, the name, the IP and the device stay in the table, and the
--     table stays the office's (a row right would give every column).
--     Whose: an active salesman, the change orders the policy change_orders_select gives him (not deleted, a job of his deal —
--     app.change_order_sales_job). Anybody else, or a closed company — nothing.
--     Which: approved with a signature; agreed by word and declined are not there. The functions let a client sign once; were there
--     two signatures, the first is given, as in tech_change_orders.
-- An app without this reader reads the table as before (empty for a salesman).
-- Rule 16: one new function; no table, policy or body is changed.
-- Rule 18: revoke all from public, anon; execute to authenticated.
-- Test: core_rls.sql T806.

create function public.sales_change_order_signatures(p_company_id uuid)
returns table (id uuid, channel text) language sql stable security definer set search_path = '' as $$
  with signed as materialized (
    select distinct on (a.change_order_id) a.change_order_id, a.channel, c.job_id
      from public.change_order_approvals a
      join public.change_orders c on c.id = a.change_order_id and c.company_id = a.company_id and c.deleted_at is null
     where a.company_id = p_company_id and a.decision = 'approved' and a.channel in ('on_site', 'portal') and a.signature_svg is not null
       and (select app.has_role(p_company_id, array['sales']))
       and exists (select 1 from public.companies co where co.id = p_company_id and co.closed_at is null)
     order by a.change_order_id, a.signed_at, a.id
  ), his as materialized (
    select j.job_id from (select distinct s.job_id from signed s) j where app.change_order_sales_job(j.job_id)
  )
  select s.change_order_id, s.channel from signed s join his h on h.job_id = s.job_id order by 1;
$$;
revoke all on function public.sales_change_order_signatures(uuid) from public, anon;
grant execute on function public.sales_change_order_signatures(uuid) to authenticated;
