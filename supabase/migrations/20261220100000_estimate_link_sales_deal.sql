-- #4846 (found by security-check on PR #4844): a salesman got the client's link to the estimate of ANOTHER person's deal.
-- send_estimate (its «status not draft/sent/viewed» branch returns the live token, the others make or return it) and
-- estimate_link (returns the live token) let any staff member of the company through — the salesman too, whose view of money
-- was closed to his own deals (#2075: sales_deal_estimate; estimate_links and publish_estimate_link already check it). By the
-- token portal_estimate opens the invoices, payments, pending ACH, the contract total, change orders and the client's contacts.
-- Fix: the same condition as publish_estimate_link — a salesman only on the estimate of his own deal; the refusal text is the
-- same for «no estimate», «no rights» and «another's deal» (nothing about whose it is).
-- Rule 16: only a replacement of two function bodies (same signatures, same rights). Rule 18: revoke from public, anon, then the
-- explicit grant — repeated. The bodies are the last versions (20261110030000 estimate_tokens) with the one added condition.

create or replace function public.send_estimate(p_estimate_id uuid, p_token text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare e public.estimates; v_token text;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null for update;
  if not found or not app.is_staff(e.company_id) or not app.can_edit_estimate(e.id)
     or (app.has_role(e.company_id, array['sales']) and not app.sales_deal_estimate(e.id)) then
    raise exception 'only the office or the director sends an estimate' using errcode = '42501';
  end if;
  if e.status not in ('draft', 'sent', 'viewed') then
    return app.estimate_current_token(e.id);              -- signed or closed: nothing to send, keep the link
  end if;
  perform set_config('app.signing_estimate', e.id::text, true);
  if e.status = 'draft' then
    if e.current_version_id is null then
      raise exception 'nothing to send: the estimate has no version' using errcode = '22023';
    end if;
    update public.estimate_versions set locked_at = coalesce(locked_at, now()), sent_at = coalesce(sent_at, now())
     where id = e.current_version_id;
    update public.estimates set status = 'sent', sent_version_id = e.current_version_id where id = e.id;
  end if;
  v_token := app.estimate_current_token(e.id);
  -- the phone's own token (an older app shows and copies the link it made itself): kept as one more live link of this
  -- estimate, so what the office already sent works (spec 35 §4е, step 2); a new estimate's first link is the same
  if p_token is not null and length(p_token) between 20 and 128 and p_token ~ '^[A-Za-z0-9_-]+$' and p_token is distinct from v_token
     and not exists (select 1 from public.revoked_link_tokens r where r.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex'))
     and not exists (select 1 from app.estimate_tokens k where k.token = p_token) then
    -- no endless pile: at most 5 live links — the OLDEST one ends (its hash kept: «no longer valid»), the new one always
    -- works (an older app sends the link it made; the client must never get a dead one — director's check of #464)
    if (select count(*) from app.estimate_tokens k where k.estimate_id = e.id) >= 5 then
      with old as (
        delete from app.estimate_tokens k
         where k.token = (select x.token from app.estimate_tokens x where x.estimate_id = e.id order by x.created_at, x.token limit 1)
        returning k.token, k.company_id, k.estimate_id)
      insert into public.revoked_link_tokens (token_hash, company_id, estimate_id)
      select encode(sha256(convert_to(old.token, 'UTF8')), 'hex'), old.company_id, old.estimate_id from old
      on conflict (token_hash) do nothing;
    end if;
    insert into app.estimate_tokens (token, estimate_id, company_id) values (p_token, e.id, e.company_id);
    v_token := p_token;                          -- the newest: the one the office sees (estimate_link, estimate_links)
    update public.estimates set link_revoked_at = null where id = e.id;
  elsif v_token is null then
    v_token := encode(extensions.gen_random_bytes(24), 'hex');
    insert into app.estimate_tokens (token, estimate_id, company_id) values (v_token, e.id, e.company_id);
    update public.estimates set link_revoked_at = null where id = e.id;
  end if;
  perform set_config('app.signing_estimate', '', true);
  return v_token;
end;
$$;
revoke all on function public.send_estimate(uuid, text) from public, anon;
grant execute on function public.send_estimate(uuid, text) to authenticated;

create or replace function public.estimate_link(p_estimate_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare e public.estimates;
begin
  select * into e from public.estimates where id = p_estimate_id and deleted_at is null;
  if not found or not app.is_staff(e.company_id)
     or (app.has_role(e.company_id, array['sales']) and not app.sales_deal_estimate(e.id)) then
    raise exception 'only the office or the director manages the client link' using errcode = '42501';
  end if;
  return app.estimate_current_token(e.id);
end;
$$;
revoke all on function public.estimate_link(uuid) from public, anon;
grant execute on function public.estimate_link(uuid) to authenticated;
