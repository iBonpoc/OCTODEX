-- #5330: the client's copy of what they SIGNED — a link to it, also when it was signed on the employee's phone and was never sent
-- (no link was ever made). The E-SIGN consent promises a copy; nothing else hands one over (the letter — #3363, after 1.0).
-- Rule 16: only additions — two new functions; publish_estimate_link, change_order_link and the pages (/p/) stay as they are.
-- * public.signed_estimate_link(p_estimate_id, p_customer_id) — an estimate the client signed (awaiting_countersign, approved): its
--   live link, or its first one. Rights as publish_estimate_link: the office side; a salesman — his own deal.
-- * public.signed_change_order_link(p_id, p_customer_id) — an approved change order WITH the client's signature: the same. One
--   agreed by word has no signed copy — null. Rights as change_order_link: a technician gets no link, the page shows the prices (#5146).
--   A cancelled or deleted job — null, as its page (portal_change_order) shows nothing; a closed one — the link: the page is open.
-- * The phone names the client it will send the copy to; the server compares under the lock (#5243, #5245): another client now —
--   22023, never a link to the document of one client for another. A client merged into this one is the same person.
-- * A new link is written to the journal (who, when), never the link itself.
-- * How a link ends. An estimate: reissue_estimate_link (the old one dies). A change order: revoke_change_order_link; what the office
--   closed AFTER the signature only the office opens again — a salesman gets null — and always by a new link.
-- Rule 18: revoke from public, anon, then the explicit grant. Tests: core_rls.sql T802.

create function public.signed_estimate_link(p_estimate_id uuid, p_customer_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare e public.estimates; v_token text;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null for update;
  -- one refusal for «no estimate», «no rights» and «another's deal»
  if not found or not app.is_staff(e.company_id) or not app.can_edit_estimate(e.id)
     or (app.has_role(e.company_id, array['sales']) and not app.sales_deal_estimate(e.id)) then
    raise exception 'only the office or the director sends an estimate' using errcode = '42501';
  end if;
  if p_customer_id is null or e.customer_id is null or e.customer_id not in (select app.merged_chain(p_customer_id)) then
    raise exception 'the estimate has another client now' using errcode = '22023', hint = 'estimate_client_changed';
  end if;
  if e.status not in ('awaiting_countersign', 'approved') then return null; end if;   -- not signed: send_estimate is its way
  v_token := app.estimate_current_token(e.id);
  if v_token is not null then return v_token; end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into app.estimate_tokens (token, estimate_id, company_id) values (v_token, e.id, e.company_id);
  -- a guard: no door signs an estimate whose link is revoked, but a mark left would keep the page closed (app.estimate_link_open)
  if e.link_revoked_at is not null then
    perform set_config('app.signing_estimate', e.id::text, true);
    update public.estimates set link_revoked_at = null where id = e.id;
    perform set_config('app.signing_estimate', '', true);
  end if;
  insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
  values (e.company_id, 'estimate', e.id, 'edited', 'signed copy link', jsonb_build_object('action', 'signed_copy_link'));
  return v_token;
end;
$$;
revoke all on function public.signed_estimate_link(uuid, uuid) from public, anon;
grant execute on function public.signed_estimate_link(uuid, uuid) to authenticated;

create function public.signed_change_order_link(p_id uuid, p_customer_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare co public.change_orders; j public.jobs; v_token text; v_signed timestamptz;
begin
  if auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or not app.change_order_can_write(co.company_id, co.job_id) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  if not app.is_staff(co.company_id) then return null; end if;
  -- the job, then the change order: the order of send_change_order, the approval and the revoke
  select * into j from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  if co.deleted_at is not null or j.id is null then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  if p_customer_id is null or j.customer_id is null or j.customer_id not in (select app.merged_chain(p_customer_id)) then
    raise exception 'change order: the job has another client now' using errcode = '22023', hint = 'change_order_client_changed';
  end if;
  -- when the client signed — not approved_at: the office's «yes» by word may be earlier, the signature added after it
  select min(a.signed_at) into v_signed from public.change_order_approvals a
   where a.change_order_id = co.id and a.company_id = co.company_id and a.decision = 'approved' and a.signature_svg is not null;
  if j.deleted_at is not null or j.status = 'cancelled' or co.status <> 'approved' or v_signed is null then
    return null;
  end if;
  v_token := app.change_order_live_token(co.id);
  if v_token is not null then return v_token; end if;
  if not app.has_role(co.company_id, array['owner', 'admin', 'office'])
     and exists (select 1 from app.change_order_tokens k where k.change_order_id = co.id and k.revoked_at >= v_signed) then
    return null;
  end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into app.change_order_tokens (token, change_order_id, company_id) values (v_token, co.id, co.company_id);
  insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
  values (co.company_id, 'job', j.id, 'edited', 'change_order_copy_link', jsonb_build_object('change_order_id', co.id, 'number', co.number));
  return v_token;
end;
$$;
revoke all on function public.signed_change_order_link(uuid, uuid) from public, anon;
grant execute on function public.signed_change_order_link(uuid, uuid) to authenticated;
