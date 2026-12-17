-- #795 PR-1 / #2390 (К1): an estimate's save from a phone that edited an older version never silently writes over the
-- newer one. The phone sends the version it edited (the estimate's current version and that version's row_version, as the
-- phone last knew them); someone else saved or sent the estimate meanwhile → refused for good, nothing written:
-- 40001 + hint row_version_conflict (the phone keeps its edits on a card, «Сделать копию» — the way of #2478).
--
-- Why the version's row_version and not the estimate's: estimates.row_version moves on what is no edit of the document —
-- the client opening the link (viewed_count), a status, a link reissued. A version's row_version moves only on a save
-- (save_estimate_version), its lock at a send, and the margin's move right after its insert (t95, in the same request).
--
-- Rule 16, step 1: a new overload (9 arguments, returns the saved version's row_version). The 7-argument one stays as
-- it is for the builds already on phones (no check, as before); it goes in a later PR, step 2. No column, no data.

create or replace function public.save_estimate_version(p_estimate_id uuid, p_version_id uuid, p_title text, p_version jsonb,
                                                        p_options jsonb, p_lines jsonb, p_costs jsonb,
                                                        p_base_version_id uuid, p_base_row_version bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_found   boolean;
  v_current uuid;
  v_rv      bigint;
  v_out     bigint;
begin
  -- the estimate first (the order of the 7-argument save, send_estimate and the signing functions — never a deadlock); the
  -- check and the save are one transaction: nobody writes the version between them
  select true, e.current_version_id into v_found, v_current from public.estimates e where e.id = p_estimate_id for update;
  if v_found is null then
    -- the same words as «no rights» (never a probe for another company's ids)
    raise exception 'save_estimate_version: no such version' using errcode = '42501';
  end if;
  -- no base: an estimate this phone made and never read back from the server — nothing to compare (as before)
  if p_base_version_id is not null then
    -- locked too (security-check №1): a direct write of the version (an older build's separate requests) never slips in between
    -- the check and the save; the order stays «the estimate, then its version» (no deadlock with send_estimate)
    select v.row_version into v_rv from public.estimate_versions v where v.id = p_base_version_id and v.estimate_id = p_estimate_id for update;
    if v_current is distinct from p_base_version_id or v_rv is distinct from p_base_row_version then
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
