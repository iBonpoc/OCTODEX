-- #4996 (К1, director of shift 66; stage 0 — comment 7895781935 in #4996): «Для новых …» of a Gutters drawing — the properties
-- of NEW gutters / downspouts of one measurement (founder 20.12, #4899: «настройка всего чертежа») — kept WITH THE MEASUREMENT, so
-- every phone, tablet and the office draw with it (before: one phone's AsyncStorage only).
--   * gutter_measurements.new_defaults — jsonb, null = the company's defaults. Format (apps/mobile/src/modules/gutters/canvas/
--     toolDefaults.ts NewDefaults): {run?: {profile, size, material, …}, ds?: {shape, size, …}}. The server keeps what the data
--     needs not to break: an object, at most 4 KB, only the keys run / ds, each an object. The words inside are the module's
--     (as the elements' attrs): the app's read takes only what it knows.
--   * written by its own op (measurement.newDefaults: update of this column only, as the underlay, #3557). Old phones send
--     measurement.save as a full row WITHOUT it — the PostgREST upsert updates only the columns sent: it is never cleared (T783).
--   * who writes it: whoever writes the measurement (gutter_measurements' row rules, unchanged).
-- Rule 16, step 1: one new column, null by default; nothing renamed or dropped. Rule 18: no new function.
-- rule16: add gutter_measurements.new_defaults (the phone's key octo.mod.gutters.newDefaults.v1 goes in a later PR, step 2)
alter table public.gutter_measurements add column if not exists new_defaults jsonb null;
alter table public.gutter_measurements drop constraint if exists gutter_measurements_new_defaults_check;
alter table public.gutter_measurements add constraint gutter_measurements_new_defaults_check check (
  new_defaults is null or (
    jsonb_typeof(new_defaults) = 'object'
    and octet_length(new_defaults::text) <= 4096
    and (new_defaults - 'run' - 'ds') = '{}'::jsonb
    and (not (new_defaults ? 'run') or jsonb_typeof(new_defaults -> 'run') = 'object')
    and (not (new_defaults ? 'ds') or jsonb_typeof(new_defaults -> 'ds') = 'object')
  )
);
-- the column's rights: none for anon; the app reads and writes it (the table is granted to authenticated already —
-- 20261107180000:202; said here once more, column by column, so the column never depends on that line alone)
revoke all (new_defaults) on public.gutter_measurements from anon;
grant select (new_defaults), insert (new_defaults), update (new_defaults) on public.gutter_measurements to authenticated;
