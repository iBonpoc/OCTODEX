-- #5411 (#5374): «Вернуть» after «Отмечен отправленным»: a purchase order marked sent by mistake is a draft again. One door, public.po_unsend.
--   * who: owner / admin / office (as the sending); the tech, sales, another company — «not found»;
--   * when: the order is sent for the first time (revision 1), nothing came, and it is the very version the phone had after the sending. Anything
--     else — a refusal (hint po_unsend_stale), the order is not touched. A second sending («version N») is not taken back: the lines and the
--     supplier of the first one are not kept anywhere;
--   * what: status, sent_at, revision and the supplier's snapshot as before the sending. The number stays, the lines stay;
--   * a draft already — nothing to do: the same call again (its answer was lost) changes nothing.
-- The move sent → draft is let into the list of moves for the function alone: an ordinary save still never makes a sent order a draft (a stale one
-- from another phone's queue) — tg_po_guard says so, as it does for the moves of po_receive.
-- Rule 16: nothing is removed; tg_po_guard keeps its name and what it answers to the app (test T156, T818).
set lock_timeout = '5s';

-- the guard first: the move below must not be open to a save for a moment
create or replace function app.tg_po_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- only the app is guarded (director's check of #461 №6: not a session setting): po_receive and po_unsend run as the owner of the
  -- tables (security definer); t10 stamps the row as usual (№2)
  if current_user is distinct from 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'draft';
    new.received_at := null;
    return new;
  end if;
  if old.status in ('received', 'cancelled') then return old; end if;
  -- the receiving statuses are po_receive's, the way back to a draft is po_unsend's; a move the server does not allow (a stale status from a
  -- queue — review SUP2-а №5) keeps the stored one instead of refusing the whole save
  if new.status is distinct from old.status
     and (new.status in ('received', 'partially_received', 'draft') or old.status = 'partially_received' and new.status = 'sent'
          or not app.po_move_ok(old.status, new.status)) then
    new.status := old.status;
  end if;
  new.received_at := old.received_at;
  return new;
end;
$$;
revoke all on function app.tg_po_guard() from public, anon, authenticated;

insert into app.status_transitions (entity_type, from_status, to_status) values ('purchase_order', 'sent', 'draft') on conflict do nothing;

create or replace function public.po_unsend(p_po_id uuid, p_row_version bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare
  po public.purchase_orders;
begin
  -- locked: a marking of what came at the same moment is before it (then it is refused) or after it (then po_receive refuses)
  select * into po from public.purchase_orders where id = p_po_id and deleted_at is null for update;
  if po.id is null or not coalesce(app.has_role(po.company_id, array['owner', 'admin', 'office']), false) then
    raise exception 'purchase order not found' using errcode = 'P0002';
  end if;
  if po.status = 'draft' then return 'draft'; end if;
  if po.status <> 'sent' or po.revision <> 1 or p_row_version is distinct from po.row_version
     or exists (select 1 from public.purchase_order_lines l where l.po_id = po.id and l.company_id = po.company_id and l.received_qty > 0) then
    raise exception 'the order changed after it was sent' using errcode = 'check_violation', hint = 'po_unsend_stale';
  end if;
  update public.purchase_orders
     set status = 'draft', revision = 0, sent_at = null, supplier_name = null, supplier_phone = null, supplier_email = null, supplier_address = null
   where id = po.id;
  return 'draft';
end;
$$;
revoke all on function public.po_unsend(uuid, bigint) from public, anon;
grant execute on function public.po_unsend(uuid, bigint) to authenticated;
