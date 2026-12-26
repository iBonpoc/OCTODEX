-- #5249 (class К1): an estimate's save that names no version never writes over another person's edit. Docs: docs/specs/49, §14.
-- A save says which version it was made from (#795); one that says none — an old draft of the editor, the editor of a new estimate opened before the
-- first sync — was never compared. Now: the estimate has a version on the server already and the last to write it is not this person → the same refusal
-- as for another version (40001 + hint row_version_conflict: the phone keeps the edits on a card). Written by nobody we know (updated_by null: the
-- server's own write) is not «mine» either. This person's own save sent again (its answer was lost) goes through: he wrote it last.
-- save_estimate_for_client (#5245) saves through this function: the same rule, all of it or nothing.
-- Not caught (#5419): one person on two phones; another's edit that this person has sent since (a send writes the version too).
-- Not here (#5422): the phone checks first and writes «back to a draft» and the new version in requests of their own; another's save between them and this
-- function — the lines are refused, the estimate is a draft already.
-- Rule 16: the same function, the same arguments and answer; no column, no data. The 7-argument one stays for the older builds, as before.

create or replace function public.save_estimate_version(p_estimate_id uuid, p_version_id uuid, p_title text, p_version jsonb,
                                                        p_options jsonb, p_lines jsonb, p_costs jsonb,
                                                        p_base_version_id uuid, p_base_row_version bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_found   boolean;
  v_current uuid;
  v_rv      bigint;
  v_by      uuid;
  v_out     bigint;
begin
  -- the estimate first (the order of the 7-argument save, send_estimate and the signing functions — never a deadlock); the
  -- check and the save are one transaction: nobody writes the version between them
  select true, e.current_version_id into v_found, v_current from public.estimates e where e.id = p_estimate_id for update;
  if v_found is null then
    -- the same words as «no rights» (never a probe for another company's ids)
    raise exception 'save_estimate_version: no such version' using errcode = '42501';
  end if;
  if p_base_version_id is not null then
    -- locked too (security-check №1): a direct write of the version (an older build's separate requests) never slips in between
    -- the check and the save; the order stays «the estimate, then its version» (no deadlock with send_estimate)
    select v.row_version into v_rv from public.estimate_versions v where v.id = p_base_version_id and v.estimate_id = p_estimate_id for update;
    if v_current is distinct from p_base_version_id or v_rv is distinct from p_base_row_version then
      raise exception 'save_estimate_version: the estimate was changed on another phone' using errcode = '40001', hint = 'row_version_conflict';
    end if;
  elsif v_current is not null then
    select v.updated_by into v_by from public.estimate_versions v where v.id = v_current and v.estimate_id = p_estimate_id for update;
    if v_by is null or v_by is distinct from auth.uid() then
      raise exception 'save_estimate_version: the estimate was changed on another phone' using errcode = '40001', hint = 'row_version_conflict';
    end if;
  end if;
  perform public.save_estimate_version(p_estimate_id, p_version_id, p_title, p_version, p_options, p_lines, p_costs);
  select v.row_version into v_out from public.estimate_versions v where v.id = p_version_id;
  return v_out;
end;
$$;
revoke all on function public.save_estimate_version(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, uuid, bigint) from public, anon;
grant execute on function public.save_estimate_version(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, uuid, bigint) to authenticated;
