-- #3785 (security-check of #3764): what the server shows the client of a change order is checked by one class of
-- characters.
--   1. change_orders.reason (printed on /p/): change_order_save refuses it with the characters a line's description refuses
--      (20261117960000) — change_order_bad_doc; the phone refuses the same (changeOrders.ts, rule 6).
--   2. the decline reason (app.change_order_decline_as, body of 20261117930000): C0 and C1 listed instead of [[:cntrl:]] +
--      chr(133) — the rule no longer depends on the database's locale and is the phone's declineReasonOf exactly.
--   3. rows saved before the checks: portal_change_order (body of 20261117980000) prints the reason and a line's name, unit
--      and description cleaned — each run of those characters one space; the stored row is not touched (rule 16).
-- Two helpers: app.co_text_bad / app.co_text_clean (p_lines: a line break, a carriage return and a tab stay). Called only
-- from security definer functions: nobody else executes them (rule 18).
-- rule 16: create or replace, the same signatures; nothing renamed or dropped.
-- Tests: core_rls.sql T585–T588; apps/mobile/test/changeOrder*.test.ts.

-- the class: control characters (C0 but U+0000, which text never holds; C1), U+061C, U+200B, U+200E–200F, U+2028–202E,
-- U+2060, U+2066–2069, U+FEFF — U+200C / U+200D stay (emoji, scripts); with p_lines a line break, a CR and a tab stay
create or replace function app.co_text_class(p_lines boolean)
returns text language sql immutable set search_path = '' as $$
  select case when p_lines
    then '[' || chr(1) || '-' || chr(8) || chr(11) || chr(12) || chr(14) || '-' || chr(31) || chr(127) || '-' || chr(159) || chr(1564) || chr(8203) || chr(8206) || '-' || chr(8207) || chr(8232) || '-' || chr(8238) || chr(8288) || chr(8294) || '-' || chr(8297) || chr(65279) || ']'
    else '[' || chr(1) || '-' || chr(31) || chr(127) || '-' || chr(159) || chr(1564) || chr(8203) || chr(8206) || '-' || chr(8207) || chr(8232) || '-' || chr(8238) || chr(8288) || chr(8294) || '-' || chr(8297) || chr(65279) || ']'
  end
$$;
revoke all on function app.co_text_class(boolean) from public, anon, authenticated;

create or replace function app.co_text_bad(p_text text, p_lines boolean)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_text ~ app.co_text_class(p_lines), false)
$$;
revoke all on function app.co_text_bad(text, boolean) from public, anon, authenticated;

create or replace function app.co_text_clean(p_text text, p_lines boolean)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(p_text, app.co_text_class(p_lines) || '+', ' ', 'g')
$$;
revoke all on function app.co_text_clean(text, boolean) from public, anon, authenticated;

-- ---- 1. save: the reason checked ---------------------------------------------------------------------------------------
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

-- ---- 2. decline: the class listed -------------------------------------------------------------------------------
create or replace function app.change_order_decline_as(p_id uuid, p_reason text, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare co public.change_orders; p_portal boolean := p_token is not null;
  -- one line: control characters (C0 and C1 listed, not [[:cntrl:]] — the locale never changes the rule, #3785), line / paragraph separators (U+2028–2029), zero-width ones (U+200B–200D,
  -- U+2060, U+FEFF) and the direction marks and overrides (U+061C, U+200E–200F, U+202A–202E, U+2066–2069) out (security-check)
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''),
                     '[' || chr(1) || '-' || chr(31) || chr(127) || '-' || chr(159) || chr(1564) || chr(8203) || '-' || chr(8207) || chr(8288) || chr(65279) || chr(8232) || '-' || chr(8238) || chr(8294) || '-' || chr(8297) || ']+', ' ', 'g')), '');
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

-- ---- 3. the client's page: printed clean -------------------------------------------------------------------------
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
    'status', co.status, 'number', co.number, 'reason', nullif(btrim(app.co_text_clean(co.reason, true)), ''),
    -- only what the page prints, by a list (never a cost, a markup or a note of the office, whatever the phone wrote)
    'lines', coalesce((select jsonb_agg((select coalesce(jsonb_object_agg(e.key, case
                                            -- #3785: a row saved before the checks (20261117950000, 960000) is printed clean
                                            when jsonb_typeof(e.value) = 'string' and e.key in ('name', 'unit')
                                              then to_jsonb(btrim(app.co_text_clean(e.value #>> '{}', false)))
                                            when jsonb_typeof(e.value) = 'string' and e.key = 'description'
                                              then to_jsonb(app.co_text_clean(e.value #>> '{}', true))
                                            else e.value end), '{}'::jsonb) from jsonb_each(l) e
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
