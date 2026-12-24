-- #5243 (class К1): an estimate goes only to the client the person saw. The client of a draft may be changed on another phone (#2643, #4841)
-- while a send, a signature or a deposit waits in the queue. Docs: docs/specs/49, §14.
--   * the phone names the client; the server compares under the same lock as the action. Another client — refused (estimate_client_changed),
--     nothing written; a client merged into the present one is the same client.
--   * app.estimate_client_ops — what was done already: an op whose answer was lost says its first answer, also when the client has been
--     changed since. Ids only.
--   * send_estimate_to moves the lead to «estimate sent» in the same transaction (the phone did it by a second request).
--   * t28_estimate_link_client — a draft given to another client: the link prepared for the first one opens nothing.
-- Known: an op of an older build names no client and goes as before; a link such a phone made by itself goes live with its send.
--   The estimate, its client (the language), its lead — a link of that lead (the lead, then the client) may meet it: 40P01, the phone sends again.
-- Rule 16: only new objects; the doors of the older builds are not changed. Rule 18: revokes, then grants.

create table app.estimate_client_ops (
  estimate_id uuid not null references public.estimates (id) on delete cascade,
  op_id       uuid not null,
  step        text not null check (step in ('send', 'sign', 'countersign', 'deposit')),
  user_id     uuid not null,
  customer_id uuid not null,                       -- the client the phone named
  result      jsonb not null,
  at          timestamptz not null default now(),
  primary key (estimate_id, op_id, step)
);
revoke all on app.estimate_client_ops from public, anon, authenticated, service_role;
alter table app.estimate_client_ops enable row level security;
alter table app.estimate_client_ops force row level security;

-- Locks the estimate and compares. null — not a row this person reads: the door itself refuses in its own words. {"done": …} — this very op was
-- done: its answer. {} — go on.
create function app.estimate_for_client(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_step text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.estimates; o app.estimate_client_ops;
begin
  if p_customer_id is null or (p_op_id is null and p_step is not null) then
    raise exception 'the client and the op are required' using errcode = '22023';
  end if;
  select * into e from public.estimates where id = p_estimate_id for update;
  if not found or auth.uid() is null or not (app.is_staff(e.company_id) or app.can_read_estimate(e.id)) or app.sales_foreign_estimate(e.id) then
    return null;
  end if;
  if p_step is not null then
    select * into o from app.estimate_client_ops where estimate_id = e.id and op_id = p_op_id and step = p_step;
    if found then
      if o.user_id <> auth.uid() or o.customer_id <> p_customer_id then
        raise exception 'this op was another one' using errcode = '22023';
      end if;
      return jsonb_build_object('done', o.result);
    end if;
  end if;
  if e.deleted_at is not null then return null; end if;
  if e.customer_id not in (select app.merged_chain(p_customer_id)) then
    raise exception 'the estimate has another client now' using errcode = '22023', hint = 'estimate_client_changed';
  end if;
  return '{}'::jsonb;
end;
$$;
revoke all on function app.estimate_for_client(uuid, uuid, uuid, text) from public, anon, authenticated;

create function app.estimate_client_done(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_step text, p_ok jsonb, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  -- not compared, and the door let it through all the same (the row or the right came in between): not done
  if p_ok is null then raise exception 'estimate not found' using errcode = '42501'; end if;
  insert into app.estimate_client_ops (estimate_id, op_id, step, user_id, customer_id, result) values (p_estimate_id, p_op_id, p_step, auth.uid(), p_customer_id, p_result);
  return p_result;
end;
$$;
revoke all on function app.estimate_client_done(uuid, uuid, uuid, text, jsonb, jsonb) from public, anon, authenticated;

-- the link is live before the send (publish_estimate_link): the same comparison; asked again — the same link
create function public.publish_estimate_link_to(p_estimate_id uuid, p_customer_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, null, null); v text;
begin
  v := public.publish_estimate_link(p_estimate_id);
  if ok is null then raise exception 'only the office or the director sends an estimate' using errcode = '42501'; end if;
  return v;
end;
$$;

create function public.send_estimate_to(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, p_op_id, 'send');
begin
  if ok ? 'done' then return ok -> 'done'; end if;
  perform public.send_estimate(p_estimate_id, p_token);
  -- the lead's stage goes with the send, never by a second request that may be lost (the estimate, then its lead: the order of the signing)
  update public.leads l set status = 'estimate_sent' from public.estimates e
   where e.id = p_estimate_id and e.status in ('sent', 'viewed') and l.id = e.lead_id and l.company_id = e.company_id
     and l.status in ('new', 'contacted', 'qualified', 'inspection_scheduled');
  return app.estimate_client_done(p_estimate_id, p_customer_id, p_op_id, 'send', ok, '{"sent": true}');
end;
$$;

-- p_total_cents null — the phone does not say the total (signTotalFor): the door without it, as before
create function public.sign_estimate_on_site_as(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_signer text, p_svg text, p_total_cents bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, p_op_id, 'sign'); v text;
begin
  if ok ? 'done' then return ok -> 'done'; end if;
  if p_total_cents is null then v := public.sign_estimate_on_site(p_estimate_id, p_signer, p_svg);
  else v := public.sign_estimate_on_site(p_estimate_id, p_signer, p_svg, p_total_cents); end if;
  return app.estimate_client_done(p_estimate_id, p_customer_id, p_op_id, 'sign', ok, jsonb_build_object('status', v));
end;
$$;

create function public.accept_on_site_as(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_option_id uuid, p_addon_ids uuid[], p_signer text, p_svg text,
  p_consent boolean, p_job_id uuid default null, p_invoice_id uuid default null, p_total_cents bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, p_op_id, 'sign'); v jsonb;
begin
  if ok ? 'done' then return ok -> 'done'; end if;
  if p_total_cents is null then v := public.accept_on_site(p_estimate_id, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, p_job_id, p_invoice_id);
  else v := public.accept_on_site(p_estimate_id, p_option_id, p_addon_ids, p_signer, p_svg, p_consent, p_job_id, p_invoice_id, p_total_cents); end if;
  return app.estimate_client_done(p_estimate_id, p_customer_id, p_op_id, 'sign', ok, v);
end;
$$;

-- the company's signature and the deposit queued after a client's signature that was refused: never under another client's contract
create function public.countersign_estimate_as(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_svg text default null, p_member_signature_id uuid default null,
  p_job_id uuid default null, p_invoice_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, p_op_id, 'countersign'); v text;
begin
  if ok ? 'done' then return ok -> 'done'; end if;
  v := public.countersign_estimate(p_estimate_id => p_estimate_id, p_svg => p_svg, p_member_signature_id => p_member_signature_id, p_job_id => p_job_id, p_invoice_id => p_invoice_id);
  return app.estimate_client_done(p_estimate_id, p_customer_id, p_op_id, 'countersign', ok, jsonb_build_object('status', v));
end;
$$;

create function public.record_estimate_deposit_as(p_estimate_id uuid, p_customer_id uuid, p_op_id uuid, p_payment_id uuid, p_method text, p_method_label text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ok jsonb := app.estimate_for_client(p_estimate_id, p_customer_id, p_op_id, 'deposit'); v jsonb;
begin
  if ok ? 'done' then return ok -> 'done'; end if;
  v := public.record_estimate_deposit(p_estimate_id, p_payment_id, p_method, p_method_label);
  return app.estimate_client_done(p_estimate_id, p_customer_id, p_op_id, 'deposit', ok, v);
end;
$$;

revoke all on function public.publish_estimate_link_to(uuid, uuid) from public, anon;
revoke all on function public.send_estimate_to(uuid, uuid, uuid, text) from public, anon;
revoke all on function public.sign_estimate_on_site_as(uuid, uuid, uuid, text, text, bigint) from public, anon;
revoke all on function public.accept_on_site_as(uuid, uuid, uuid, uuid, uuid[], text, text, boolean, uuid, uuid, bigint) from public, anon;
revoke all on function public.countersign_estimate_as(uuid, uuid, uuid, text, uuid, uuid, uuid) from public, anon;
revoke all on function public.record_estimate_deposit_as(uuid, uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.publish_estimate_link_to(uuid, uuid) to authenticated;
grant execute on function public.send_estimate_to(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.sign_estimate_on_site_as(uuid, uuid, uuid, text, text, bigint) to authenticated;
grant execute on function public.accept_on_site_as(uuid, uuid, uuid, uuid, uuid[], text, text, boolean, uuid, uuid, bigint) to authenticated;
grant execute on function public.countersign_estimate_as(uuid, uuid, uuid, text, uuid, uuid, uuid) to authenticated;
grant execute on function public.record_estimate_deposit_as(uuid, uuid, uuid, uuid, text, text) to authenticated;

-- A draft given to another client (by hand, by any build): the links made for the first one open nothing; the next send makes a new one.
-- After t25 (it refuses a change of link_revoked_at by anybody but the send and the revoke) and t26 (only a draft changes its client).
create function app.tg_estimate_link_client()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.customer_id is distinct from old.customer_id
     and not app.merging_customer(old.customer_id, new.customer_id)
     and new.customer_id not in (select app.merged_chain(old.customer_id))
     and exists (select 1 from app.estimate_tokens k where k.estimate_id = new.id) then
    perform app.estimate_tokens_revoke(new.id);
    new.link_revoked_at := now();
  end if;
  return new;
end;
$$;
revoke all on function app.tg_estimate_link_client() from public, anon, authenticated;
create trigger t28_estimate_link_client before update of customer_id on public.estimates for each row execute function app.tg_estimate_link_client();
