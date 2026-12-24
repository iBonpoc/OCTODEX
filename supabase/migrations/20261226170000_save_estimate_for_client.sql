-- #5245 (class К1): an estimate saved without the network never gives it back to the first client. Docs: docs/specs/49, §14.
--   * a save that does NOT change the client goes as before (save_estimate_version): the phone no longer writes the client at all.
--   * a save that changes the client — this function, one transaction: the estimate has the client the person began from (or already the chosen
--     one; a merged one is the same) — else refused (estimate_client_changed), nothing written. The client goes BEFORE the lines: their tax is
--     checked against the client the estimate has (t17_tax_exempt). A client that is refused takes the lines with him (#2643 was: the lines stay).
--   * the journal app.estimate_client_ops (step 'save'): the op sent again says its first answer, also when the client has changed since.
-- Rule 16: only a new door and one more word in the journal's check. Rule 18: revokes, then grants.

-- rule16: the check only gets wider ('save'); every row there stays valid, no build writes the table itself
alter table app.estimate_client_ops drop constraint estimate_client_ops_step_check;
alter table app.estimate_client_ops add constraint estimate_client_ops_step_check check (step in ('send', 'sign', 'countersign', 'deposit', 'save'));

-- Locks the estimate and compares, as app.estimate_for_client does for one client. null — not a row this person reads. {"done": …} — this very op
-- was done: its answer. {} — go on.
create function app.estimate_save_begin(p_estimate_id uuid, p_from_customer_id uuid, p_customer_id uuid, p_op_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.estimates; o app.estimate_client_ops;
begin
  if p_from_customer_id is null or p_customer_id is null or p_op_id is null then
    raise exception 'both clients and the op are required' using errcode = '22023';
  end if;
  select * into e from public.estimates where id = p_estimate_id for update;
  if not found or auth.uid() is null or not (app.is_staff(e.company_id) or app.can_read_estimate(e.id)) or app.sales_foreign_estimate(e.id) then
    return null;
  end if;
  select * into o from app.estimate_client_ops where estimate_id = e.id and op_id = p_op_id and step = 'save';
  if found then
    if o.user_id <> auth.uid() or o.customer_id <> p_customer_id then
      raise exception 'this op was another one' using errcode = '22023';
    end if;
    return jsonb_build_object('done', o.result);
  end if;
  if e.deleted_at is not null then return null; end if;
  if e.customer_id not in (select app.merged_chain(p_from_customer_id) union all select app.merged_chain(p_customer_id)) then
    raise exception 'the estimate has another client now' using errcode = '22023', hint = 'estimate_client_changed';
  end if;
  return '{}'::jsonb;
end;
$$;
revoke all on function app.estimate_save_begin(uuid, uuid, uuid, uuid) from public, anon, authenticated;

create function app.estimate_save_done(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_result jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or app.can_edit_estimate(p_estimate_id) is not true then
    raise exception 'save_estimate_version: no such version' using errcode = '42501';
  end if;
  insert into app.estimate_client_ops (estimate_id, op_id, step, user_id, customer_id, result) values (p_estimate_id, p_op_id, 'save', auth.uid(), p_customer_id, p_result);
end;
$$;
revoke all on function app.estimate_save_done(uuid, uuid, uuid, jsonb) from public, anon, authenticated;

-- Runs with the person's own rights (as save_estimate_version): the row policies and the guards of the client, the address and the version hold
create function public.save_estimate_for_client(p_estimate_id uuid, p_op_id uuid, p_from_customer_id uuid, p_customer_id uuid, p_property_id uuid,
  p_new_version_id uuid, p_title text, p_version jsonb, p_options jsonb, p_lines jsonb, p_costs jsonb, p_base_version_id uuid default null, p_base_row_version bigint default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  ok jsonb := app.estimate_save_begin(p_estimate_id, p_from_customer_id, p_customer_id, p_op_id);
  e record;
  v_version uuid;
  v_locked timestamptz;
  v_rv bigint;
  v_out jsonb;
begin
  if ok ? 'done' then return ok -> 'done'; end if;
  select x.company_id, x.status, x.current_version_id into e from public.estimates x where x.id = p_estimate_id for update;
  -- the same words as «no rights» (never a probe for another company's ids)
  if ok is null or not found then raise exception 'save_estimate_version: no such version' using errcode = '42501'; end if;
  if e.status = 'awaiting_countersign' then
    raise exception 'the client signed the estimate meanwhile' using errcode = '22023', hint = 'estimate_signed_meanwhile';
  end if;
  if e.status not in ('draft', 'sent', 'viewed') then
    raise exception 'the estimate was changed on another phone' using errcode = '40001', hint = 'row_version_conflict';
  end if;
  if e.status <> 'draft' then update public.estimates set status = 'draft' where id = p_estimate_id; end if;

  -- a version that went out is not written over: a new one
  v_version := e.current_version_id;
  if v_version is not null then select v.locked_at into v_locked from public.estimate_versions v where v.id = v_version; end if;
  if v_version is null or v_locked is not null then
    insert into public.estimate_versions (id, company_id, estimate_id, version_no)
    select p_new_version_id, e.company_id, p_estimate_id, coalesce(max(v.version_no), 0) + 1 from public.estimate_versions v where v.estimate_id = p_estimate_id;
    v_version := p_new_version_id;
  end if;

  update public.estimates set customer_id = p_customer_id, property_id = p_property_id where id = p_estimate_id;
  if not found then raise exception 'save_estimate_version: no such version' using errcode = '42501'; end if;
  v_rv := public.save_estimate_version(p_estimate_id, v_version, p_title, p_version, p_options, p_lines, p_costs, p_base_version_id, p_base_row_version);
  v_out := jsonb_build_object('version_id', v_version, 'row_version', v_rv);
  perform app.estimate_save_done(p_estimate_id, p_customer_id, p_op_id, v_out);
  return v_out;
end;
$$;
revoke all on function public.save_estimate_for_client(uuid, uuid, uuid, uuid, uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, uuid, bigint) from public, anon;
-- the door runs as the person, so the person runs its two steps too (the schema app is not served by the API)
grant execute on function app.estimate_save_begin(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function app.estimate_save_done(uuid, uuid, uuid, jsonb) to authenticated;
grant execute on function public.save_estimate_for_client(uuid, uuid, uuid, uuid, uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, uuid, bigint) to authenticated;
