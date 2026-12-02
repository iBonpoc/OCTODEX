-- #3736 (security-check of #3731, 02.12.2026): a change order on a CLOSED job. send_change_order, the approval and
-- change_order_link (#3731) refuse a closed job; the decline (by the office or by the client on /p/) refused only a cancelled
-- or deleted one — by an old live link the client could still decline a change order of a closed job, and the page still
-- showed it as open to sign. Now: the decline refuses a closed job too (change_order_job_closed); the page shows a SENT
-- change order of a closed job as «link no longer valid» (an approved or declined one stays readable — the client's record).
-- Bodies: 20261117890000 (the latest of both), only these conditions changed. Rule 16: the same signatures; rule 18: the
-- same revoke / grant. Test: core_rls.sql T564–T567.

-- the decline (the office by the client's word, or the client on /p/): sent → declined, the reason ≤ 1000 on one line; the
-- link stays — the client's page shows «declined», not «link not valid»
create or replace function app.change_order_decline_as(p_id uuid, p_reason text, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders; p_portal boolean := p_token is not null;
  -- one line: control characters (U+0085 too), line / paragraph separators (U+2028–2029), zero-width ones (U+200B–200D,
  -- U+2060, U+FEFF) and the direction marks and overrides (U+061C, U+200E–200F, U+202A–202E, U+2066–2069) out (security-check)
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''),
                     '[[:cntrl:]' || chr(133) || chr(1564) || chr(8203) || '-' || chr(8207) || chr(8288) || chr(65279) || chr(8232) || '-' || chr(8238) || chr(8294) || '-' || chr(8297) || ']+', ' ', 'g')), '');
begin
  if not p_portal and auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or (not p_portal and not app.change_order_can_write(co.company_id, co.job_id)) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  perform 1 from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  if p_portal and not exists (select 1 from app.change_order_tokens k where k.token = p_token and k.change_order_id = co.id and k.revoked_at is null) then
    raise exception 'change order: the link is not valid' using errcode = '22023', hint = 'change_order_link';
  end if;
  if co.status = 'declined' then
    return jsonb_build_object('status', 'replay', 'id', co.id);
  end if;
  -- the same as the approval (security-check re-check п.2; #3736): a deleted change order, a closed, cancelled or deleted
  -- job — no decline
  if co.deleted_at is not null then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  if exists (select 1 from public.jobs j where j.id = co.job_id and (j.deleted_at is not null or j.status in ('closed', 'cancelled'))) then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  if co.status <> 'sent' then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  v_reason := left(v_reason, 1000);
  update public.change_orders set status = 'declined', declined_at = now(), declined_reason = v_reason where id = co.id;
  insert into public.change_order_approvals (company_id, change_order_id, decision, channel, signer_name, amount_cents, created_by)
  values (co.company_id, co.id, 'declined', case when p_portal then 'portal' else 'manual' end,
          left((select c.display_name from public.jobs j join public.customers c on c.id = j.customer_id where j.id = co.job_id), 120),
          co.amount_cents, case when p_token is null then auth.uid() end);
  insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
  values (co.company_id, 'job', co.job_id, 'edited', 'change_order_declined',
          jsonb_build_object('change_order_id', co.id, 'number', co.number, 'by', case when p_portal then 'client' else 'office' end));
  return jsonb_build_object('status', 'declined', 'id', co.id);
end;
$$;
revoke all on function app.change_order_decline_as(uuid, text, text) from public, anon, authenticated;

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
    'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;
