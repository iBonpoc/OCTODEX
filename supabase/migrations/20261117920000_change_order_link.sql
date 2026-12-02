-- #3731 (review of #3131 В2, PR #3730): the phone's «Скопировать ссылку» of a sent change order. send_change_order is no way
-- to read the link: for a draft it SENDS it (draft → sent, a new link, a journal line) — a phone whose status is stale (the
-- office revoked the link meanwhile) would send the document past the queue. This door only reads: the live link of a sent
-- change order, or null (a draft, approved / declined, no live link, the job closed / cancelled / deleted). It writes nothing.
-- Who: whoever writes the change order (app.change_order_can_write — the same as send_change_order); anyone else and a
-- change order that is not there — the same 42501 (no telling one from the other). Rule 18: revoke from public, anon,
-- grant to authenticated. Test: core_rls.sql T560–T563.
create or replace function public.change_order_link(p_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare co public.change_orders;
begin
  if auth.uid() is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or not app.change_order_can_write(co.company_id, co.job_id) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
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
