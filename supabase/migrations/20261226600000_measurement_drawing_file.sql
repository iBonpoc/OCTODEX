-- #5555 PR 6: a measurement may hold the cut copy of the photo of the house (public.files, kind 'drawing') — step 2 of 20261226580000. Needed BEFORE the app makes the
-- first copy (PR 5): until now the narrow check of 20261107190000 let in photos only.
--   1. The wide check (files_measurement_kind_check) is validated, the narrow one (files_measurement_shape_check) goes.
--   2. The narrow one also said «an element's photo names its measurement». The key files_element_fk does not hold that alone: with no measurement_id it is not checked
--      at all, so a file could name any element, another company's too. That half stays, as a check of its own.
--   3. The underlay of a measurement is one of its PHOTOS: a copy made for the client's page is never drawn over (it is cut, its corners are not the photo's).
-- Who reads, adds and removes a copy: the rules of a measurement's photo as they are (files_select, files_insert, files_update, can_read_file_object,
-- can_write_file_object) — nobody gets a right he did not have. The limit of 300 counts photos and copies together (t07_measurement_limit).
-- Rule 16: nothing a phone reads or writes is taken away; the function keeps its signature. Rule 18: the same revoke. Tests: core_rls.sql T830.
set lock_timeout = '5s';

-- first, under a lock the phones' reads and writes pass: every row there is passes the narrow check, so it passes this one
alter table public.files validate constraint files_measurement_kind_check;

-- «not valid»: no scan while the lock of the next two statements is held. No old row breaks it — the narrow check, validated in 20261107190200, held it until this moment
alter table public.files add constraint files_element_measurement_check
  check (element_id is null or measurement_id is not null) not valid;
-- rule16: step 2 (the wide check came in 20261226580000, #5555 PR 3)
alter table public.files drop constraint files_measurement_shape_check;

create or replace function app.tg_measurement_underlay_photo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_photo uuid;
begin
  -- not an object / no photoId: the check constraint refuses it (it runs after this trigger)
  if new.underlay is null or jsonb_typeof(new.underlay) <> 'object' or jsonb_typeof(new.underlay -> 'photoId') is distinct from 'string' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.underlay is not distinct from old.underlay then return new; end if;
  begin
    v_photo := (new.underlay ->> 'photoId')::uuid;
  exception when invalid_text_representation then
    raise exception 'underlay_photo: photoId is not an id' using errcode = '22023';
  end;
  if not exists (select 1 from public.files f
                  where f.id = v_photo and f.company_id = new.company_id and f.measurement_id = new.id and f.kind = 'photo' and f.deleted_at is null) then
    raise exception 'underlay_photo: the photo is not of this measurement' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_measurement_underlay_photo() from public, anon, authenticated;
