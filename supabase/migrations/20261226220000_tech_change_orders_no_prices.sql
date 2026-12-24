-- #5146 (founder 24.12.2026: «Прятать от мастера цены — решай сам»; decided: hidden), PR 3: change orders. A technician reads the
-- change orders of his jobs — what to do, how much of it, the status — without prices. After 20261226210000 (the job's lines).
--   * change_orders_select: the office and a salesman on his deal, as before; the technician's branch is gone.
--   * public.tech_change_orders(company): the change orders of the jobs he may write them on (app.change_order_tech_job — the
--     same rows as the policy gave), as (id, doc) by a WHITE list: no price of a line, no tax, no «taxable».
--     The whole sum is there only while the client can sign it on his phone (#3744: the client signs a sum they see; offline
--     too, so it comes with the record): a draft or a sent one of an open job, or one agreed by word and not signed yet.
--     A draft he made himself and nobody else has saved since comes whole, with his own prices (`own`): he goes on with it.
--     Otherwise the key is absent — «not known», never 0.
--     `signed_via` — where the client signed (the approvals themselves stay the office's).
--   * change_order_save: a technician's save changes only a change order of his own that nobody else saved since; else
--     change_order_conflict (the old hint: old builds know it). The same document again is answered as before.
--   * send_change_order / change_order_link: the client's link is not given to a technician; sending works as before.
--   * change_order_approve: where the sum is not given to a technician, his call is answered by the status, whatever sum it
--     names: declined — change_order_locked, signed with somebody else — change_order_conflict. While the client can still sign,
--     and on a replay of his own approval, the sum is checked as before (another one — change_order_conflict, T515).
-- An app without the reader gets no change orders for a technician (an empty list) until it is updated; what it sends is taken as
-- before, the payment on a visit is as before.
-- Bodies: 20261117990000 (save), 20261117890000 (send; approve — its wrapper only), 20261117920000 (link) — the latest ones, only the marked lines added.
-- Rule 16: a policy altered in place, one new function, four with the same signature; nothing is dropped or renamed.
-- Rule 18: revoke all from public, anon; execute to authenticated.
-- Test: core_rls.sql T794.

alter policy change_orders_select on public.change_orders using (
  app.has_role(company_id, array['owner', 'admin', 'office'])
  or (deleted_at is null and app.has_role(company_id, array['sales']) and app.change_order_sales_job(job_id))
);

create function public.tech_change_orders(p_company_id uuid)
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
              select jsonb_agg((select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(l.value) e
                                 where e.key in ('id', 'name', 'quantity', 'unit', 'isOptional', 'selected', 'clientVisible')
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

create or replace function public.change_order_save(p_id uuid, p_job_id uuid, p_doc jsonb, p_reason text,
                                                    p_expected_cents bigint, p_row_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  j public.jobs;
  co public.change_orders;
  t record;
  r record;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_uid is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  if p_id is null or p_job_id is null then raise exception 'change order: ids are needed' using errcode = '22023'; end if;
  if p_expected_cents is null then
    raise exception 'change order: the amount the phone counted is needed' using errcode = '22023', hint = 'change_order_total_mismatch';
  end if;
  if v_reason is not null and char_length(v_reason) > 1000 then
    raise exception 'change order: the reason is too long' using errcode = '22023', hint = 'change_order_bad_doc';
  end if;
  select * into j from public.jobs where id = p_job_id;
  if j.id is null or not app.change_order_can_write(j.company_id, j.id) then
    raise exception 'change order: no such job' using errcode = '42501';
  end if;
  -- the job locked: the seq of two phones is given one after the other; a status change waits
  select * into j from public.jobs where id = p_job_id for update;
  if j.deleted_at is not null or j.status in ('closed', 'cancelled') then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  -- another company's row is never locked (security-check п.4): looked for in this company only; an id taken elsewhere —
  -- the same «no such change order», no lock held on it
  select * into co from public.change_orders where id = p_id and company_id = j.company_id for update;
  if (co.id is not null and (co.job_id <> j.id or co.deleted_at is not null))
     or (co.id is null and exists (select 1 from public.change_orders x where x.id = p_id)) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  select * into t from app.change_order_tax(j.id);
  select * into r from app.change_order_count(p_doc, t.enabled, t.ppm);
  if r.amount <> p_expected_cents then
    raise exception 'change order: the amount differs from the server''s count' using errcode = '22023', hint = 'change_order_total_mismatch';
  end if;
  -- not a draft any more: the same save again (the queue resent it — its answer was lost) answers as it is, never a false
  -- «Не отправлено» (security-check п.1, rule 6); a different one — locked
  if co.id is not null and co.status <> 'draft' then
    if (co.doc, co.reason, co.amount_cents) is not distinct from (r.doc, v_reason, r.amount) then
      return jsonb_build_object('id', co.id, 'number', co.number, 'seq', co.seq, 'status', co.status, 'replay', true,
                                'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents, 'row_version', co.row_version);
    end if;
    raise exception 'change order: only a draft changes' using errcode = '22023', hint = 'change_order_locked';
  end if;
  -- #3785 (after the replay above: an old build's queued resend still answers as it is, rule 6): the reason is printed
  -- for the client on /p/ — the same characters as a line's description refused (control characters but a line break,
  -- a carriage return and a tab; the ones that hide or turn text); the phone refuses it too
  if v_reason is not null and app.co_text_bad(v_reason, true) then
    raise exception 'change order: the reason has characters it cannot keep' using errcode = '22023', hint = 'change_order_bad_doc';
  end if;
  if co.id is null then
    insert into public.change_orders (id, company_id, job_id, number, seq, reason, doc, amount_cents, tax_cents, status)
    values (p_id, j.company_id, j.id, app.next_document_number(j.company_id, 'change_order', 'CO'),
            coalesce((select max(x.seq) from public.change_orders x where x.job_id = j.id), 0) + 1,
            v_reason, r.doc, r.amount, r.tax, 'draft')
    returning * into co;
    -- (a race with another company's insert of the same id ends as unique_violation: caught below as «no such change order»)
  elsif (co.doc, co.reason, co.amount_cents) is distinct from (r.doc, v_reason, r.amount) then
    -- #5146: a technician reads no price of a line, so his phone cannot send the office's back: he goes on only with a change order
    -- of his own that nobody else has saved since; any other keeps its prices (whatever version he names)
    if not app.is_staff(j.company_id) and (co.created_by is distinct from v_uid or co.updated_by is distinct from v_uid) then
      raise exception 'change order: changed meanwhile' using errcode = '22023', hint = 'change_order_conflict';
    end if;
    -- another phone saved it after the version this phone edited: never overwritten silently. Without a row_version
    -- (a save queued offline right after this phone's own first save: it could not know the number) only the person who
    -- saved it last goes on — someone else's version in between is a conflict (review of #3711 п.3)
    if (p_row_version is not null and p_row_version <> co.row_version)
       or (p_row_version is null and co.updated_by is distinct from v_uid) then
      raise exception 'change order: changed meanwhile' using errcode = '22023', hint = 'change_order_conflict';
    end if;
    update public.change_orders set doc = r.doc, reason = v_reason, amount_cents = r.amount, tax_cents = r.tax
     where id = co.id returning * into co;
  end if;
  -- the costs: only who sees costs writes them (anyone else's are dropped; the document itself is saved). A line sent
  -- without cost keys keeps its cost (as estimate_line_costs_kept): a save that carries no costs never wipes them; a
  -- line gone from the document takes its cost with it (review of #3711 п.4)
  -- (a line gone is dropped by anyone's save — a tech removing a line never leaves its cost to stick to a new line of the
  -- same id; nothing is shown back, security-check of the review fixes п.1)
  delete from public.change_order_line_costs lc
   where lc.change_order_id = co.id
     and lc.line_id not in (select x.value ->> 'id' from jsonb_array_elements(r.doc -> 'lines') x);
  if app.can_view_costs(j.company_id) then
    delete from public.change_order_line_costs lc
     where lc.change_order_id = co.id
       and lc.line_id in (select y.line_id from jsonb_to_recordset(r.costs) as y(line_id text));
    insert into public.change_order_line_costs (change_order_id, company_id, line_id, unit_cost_cents, unit_material_cost_cents, purchase_tax_bps)
    select co.id, co.company_id, x.line_id, coalesce(x.unit_cost_cents, 0), x.unit_material_cost_cents, x.purchase_tax_bps
      from jsonb_to_recordset(r.costs) as x(line_id text, unit_cost_cents bigint, unit_material_cost_cents bigint, purchase_tax_bps int);
  end if;
  return jsonb_build_object('id', co.id, 'number', co.number, 'seq', co.seq, 'status', co.status,
                            'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents, 'row_version', co.row_version);
exception when unique_violation then
  raise exception 'change order: no such change order' using errcode = '42501';
end;
$$;
revoke all on function public.change_order_save(uuid, uuid, jsonb, text, bigint, bigint) from public, anon;
grant execute on function public.change_order_save(uuid, uuid, jsonb, text, bigint, bigint) to authenticated;

create or replace function public.send_change_order(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders; j public.jobs; v_token text;
begin
  if auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or not app.change_order_can_write(co.company_id, co.job_id) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  select * into j from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  if co.status not in ('draft', 'sent') then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  if j.deleted_at is not null or j.status in ('closed', 'cancelled') then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  if co.status = 'draft' then
    update public.change_orders set status = 'sent' where id = co.id;
  end if;
  v_token := app.change_order_live_token(co.id);
  if v_token is null then
    v_token := encode(extensions.gen_random_bytes(24), 'hex');
    insert into app.change_order_tokens (token, change_order_id, company_id) values (v_token, co.id, co.company_id);
    insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
    values (co.company_id, 'job', j.id, 'edited', 'change_order_sent', jsonb_build_object('change_order_id', co.id, 'number', co.number));
  end if;
  select * into co from public.change_orders where id = p_id;
  -- the phone keeps the version it now holds (draft → sent is a save of the row: row_version + 1)
  -- #5146: the client's page shows the prices — the link itself is the office side's (a technician's phone never read it)
  return jsonb_build_object('token', case when app.is_staff(co.company_id) then v_token end, 'status', co.status, 'row_version', co.row_version);
end;
$$;
revoke all on function public.send_change_order(uuid) from public, anon;
grant execute on function public.send_change_order(uuid) to authenticated;

create or replace function public.change_order_link(p_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare co public.change_orders;
begin
  if auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or not app.change_order_can_write(co.company_id, co.job_id) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  -- #5146: the page behind it shows the prices — not for a technician (his app has no «Скопировать ссылку»)
  if not app.is_staff(co.company_id) then return null; end if;
  if co.status <> 'sent' then return null; end if;
  -- a job closed, cancelled or deleted: no link to hand out — the same as send_change_order refuses (security-check of #3731)
  if exists (select 1 from public.jobs j where j.id = co.job_id and (j.deleted_at is not null or j.status in ('closed', 'cancelled'))) then
    return null;
  end if;
  return app.change_order_live_token(co.id);
end;
$$;
revoke all on function public.change_order_link(uuid) from public, anon;
grant execute on function public.change_order_link(uuid) to authenticated;

create or replace function public.change_order_approve(p_id uuid, p_method text,
                                                       p_signature_svg text default null, p_consent boolean default false,
                                                       p_expected_cents bigint default null, p_row_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders;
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
  return app.change_order_approve_as(p_id, p_method, p_signature_svg, p_consent, p_expected_cents, p_row_version, null);
end;
$$;
revoke all on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint) from public, anon;
grant execute on function public.change_order_approve(uuid, text, text, boolean, bigint, bigint) to authenticated;
