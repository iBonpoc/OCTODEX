-- #3797 (review of #3793): the client's page of a change order tells «the office agreed by word» from «the client signed»
-- (spec 82 §4.3, signature_added). public.portal_change_order — the body of 20261117930000 plus two keys: approval_method
-- (only once approved) and signed (an approved change order with a signature row). The signature itself and the signer's
-- name are never given out.
-- rule 16: create or replace, same signature, two keys added; old builds read the old keys. Grants as before.
-- Test: core_rls.sql T581–T584.

create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text;
begin
  if p_token is null or char_length(p_token) not between 20 and 128 then return null; end if;
  select * into t from app.change_order_of_token(p_token);
  if t.co_id is null then return null; end if;
  select * into co from public.change_orders where id = t.co_id;
  select * into c from public.companies where id = co.company_id;
  select * into j from public.jobs where id = co.job_id;
  -- the client's language (rule 7): the job's client's primary person → the company's → en
  v_lang := coalesce((select p.preferred_language from public.customers cu join public.contacts p on p.id = cu.primary_contact_id
                       where cu.id = j.customer_id and p.deleted_at is null), c.doc_language, 'en');
  if c.closed_at is not null then
    return jsonb_build_object('status', 'closed', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name)));
  end if;
  -- an ended link, a deleted change order, a cancelled or deleted job: nothing of the document (security-check п.4);
  -- a closed job: a change order still waiting for the client (sent) is no longer open to sign or decline (#3736)
  if t.revoked or co.deleted_at is not null or j.deleted_at is not null or j.status = 'cancelled'
     or (j.status = 'closed' and co.status = 'sent') then
    return jsonb_build_object('status', 'revoked', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
  end if;
  select e.number into v_est from public.estimates e where e.id = j.estimate_id;
  return jsonb_build_object(
    'status', co.status, 'number', co.number, 'reason', co.reason,
    -- only what the page prints, by a list (never a cost, a markup or a note of the office, whatever the phone wrote)
    'lines', coalesce((select jsonb_agg((select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(l) e
                                          where e.key in ('id', 'name', 'description', 'quantity', 'unit', 'unitPriceCents', 'taxable'))
                                        order by n)
                         from jsonb_array_elements(case when jsonb_typeof(co.doc -> 'lines') = 'array' then co.doc -> 'lines' else '[]'::jsonb end)
                              with ordinality x(l, n)), '[]'::jsonb),
    'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents,
    'estimate_number', v_est, 'job_title', j.title, 'doc_language', v_lang,
    'approved_at', co.approved_at, 'declined_at', co.declined_at,
    -- how it was approved (manual — the office by word; on_site — at the job; portal — on this page) and whether the client
    -- has signed (on_site / portal, or a signature added after the office's «yes»): never the signature or the name (#3797)
    'approval_method', case when co.status = 'approved' then co.approval_method end,
    'signed', co.status = 'approved' and exists (select 1 from public.change_order_approvals a
                                                 where a.change_order_id = co.id and a.company_id = co.company_id and a.decision = 'approved' and a.signature_svg is not null),
    'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;
