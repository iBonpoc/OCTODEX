-- #543 + #732 (spec 19 §9.1 «Остаток», spec 33 П24.7): a cost the office cleared never comes back; a page a newer phone
-- attached is not lost by an older build's save. Functions and a trigger only: no column, no data (rule 16 — nothing an
-- older phone reads changes).
--
-- #543, two ways a cleared cost came back:
--  (a) t96_cost_copy: a tech (no costs) edits a sent estimate — the new version's lines copy the cost of the locked one.
--      The office clears it; the tech's save goes again (a lost answer, the queue): the lines are deleted and inserted
--      again with copied_from_line_id — t96 copied the cost once more. Now save_estimate_version sends no
--      copied_from_line_id for a line this version already had: its own cost (none, the office cleared it) is the truth.
--  (b) t95_cost_restore: a cost kept aside by a tech's save (estimate_line_costs_kept) came back on ANY insert of that
--      line, the office's too — the office cleared it, its save brought it back. Now the lines of save_estimate_version
--      by who sees costs restore nothing (its own list, sent in the same call, is the truth; a transaction-local flag
--      `app.cost_list_follows`) and drop the kept row. A bare insert (an office build's separate requests after a
--      tech's broken-off save — review #383 №1, T106) restores as before.
-- #732: a build before #727 does not know EstimateDoc.pages and saves calc_inputs without the key — a drawing page was
--      lost without a word. Every build since #4303 sends the key (its pages, or [] — removed on purpose). A doc without
--      the key on an unlocked version keeps the pages it had; a version just started (after a send: calc_inputs null)
--      takes them from the estimate's previous version. t06 — before t07_doc_pages checks what is kept.

create or replace function public.save_estimate_version(p_estimate_id uuid, p_version_id uuid, p_title text, p_version jsonb,
                                                        p_options jsonb, p_lines jsonb, p_costs jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_company uuid;
  v_costs   jsonb := coalesce(p_costs, '[]'::jsonb);
  n         int;
  v_had     uuid[];
  v_costs_seen boolean;
begin
  if jsonb_typeof(p_version) is distinct from 'object' or jsonb_typeof(p_options) is distinct from 'array'
     or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_typeof(v_costs) is distinct from 'array' then
    raise exception 'save_estimate_version: not the expected shape' using errcode = '22023', hint = 'estimate_save_shape';
  end if;
  if jsonb_array_length(p_options) > 10 or jsonb_array_length(p_lines) > 2000 or jsonb_array_length(v_costs) > 2000
     or length(coalesce(p_title, '')) > 500
     or octet_length(p_version::text) + octet_length(p_options::text) + octet_length(p_lines::text) + octet_length(v_costs::text)
        + octet_length(coalesce(p_title, '')) > 4194304 then
    raise exception 'save_estimate_version: too large' using errcode = '22023', hint = 'estimate_save_size';
  end if;
  -- only this version's rows: a line of an option not sent here, a cost of a line not sent here — refused
  if exists (select 1 from jsonb_array_elements(p_lines) l
              where jsonb_typeof(l) is distinct from 'object'
                 or not exists (select 1 from jsonb_array_elements(p_options) o where jsonb_typeof(o) = 'object' and o ->> 'id' = l ->> 'option_id'))
     or exists (select 1 from jsonb_array_elements(v_costs) c
              where jsonb_typeof(c) is distinct from 'object'
                 or not exists (select 1 from jsonb_array_elements(p_lines) l where jsonb_typeof(l) = 'object' and l ->> 'id' = c ->> 'line_item_id')) then
    raise exception 'save_estimate_version: a line or a cost outside this version' using errcode = '22023', hint = 'estimate_save_shape';
  end if;

  -- the estimate first, then its version — the order of send_estimate and the signing functions (never a deadlock with
  -- an office sending it at the same moment); two saves of one estimate go one after the other
  perform 1 from public.estimates e where e.id = p_estimate_id for update;
  -- the version, as the caller may change it (RLS): locked for the rest of the save
  select v.company_id into v_company from public.estimate_versions v
   where v.id = p_version_id and v.estimate_id = p_estimate_id for update;
  if v_company is null then
    raise exception 'save_estimate_version: no such version' using errcode = '42501';
  end if;

  update public.estimate_versions set
    calc_inputs   = p_version -> 'calc_inputs',
    engine_version = p_version ->> 'engine_version',
    source        = coalesce(p_version ->> 'source', 'scratch'),
    template_id   = nullif(p_version ->> 'template_id', '')::uuid,
    intro_text    = p_version ->> 'intro_text',
    totals        = p_version -> 'totals',
    tax_enabled   = coalesce((p_version ->> 'tax_enabled')::boolean, false),
    tax_rate_bps  = (p_version ->> 'tax_rate_bps')::int,
    -- #1219: the rate in ppm (an older phone sends none: null — its basis points are the rate; t03 writes the basis
    -- points from a ppm)
    tax_rate_ppm  = (p_version ->> 'tax_rate_ppm')::int,
    tax_mode      = p_version ->> 'tax_mode',
    deposit_rule  = p_version -> 'deposit_rule',
    contract_type = p_version ->> 'contract_type'
   where id = p_version_id;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'save_estimate_version: the version was not changed' using errcode = '42501'; end if;

  update public.estimates set title = p_title, current_version_id = p_version_id where id = p_estimate_id;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'save_estimate_version: the estimate was not changed' using errcode = '42501'; end if;

  -- #543 (a): the lines this version already has. Saved again (a repeat of the queue, a lost answer), they keep their own
  -- cost through t35 / t95 — never a second copy from the locked version (t96): a cost the office cleared meanwhile
  -- would come back
  -- who sees costs keeps the link (t08 of an old office build finds the exact value through it; t96 copies nothing to it)
  v_costs_seen := app.can_view_costs(v_company);
  select coalesce(array_agg(li.id), '{}') into v_had
    from public.estimate_line_items li join public.estimate_options o on o.id = li.option_id where o.version_id = p_version_id;
  delete from public.estimate_line_items li using public.estimate_options o where li.option_id = o.id and o.version_id = p_version_id;
  delete from public.estimate_options o where o.version_id = p_version_id;

  insert into public.estimate_options (id, company_id, version_id, name, position, is_recommended, discount_mode, discount_value)
  select x.id, v_company, p_version_id, x.name, coalesce(x.position, 0), coalesce(x.is_recommended, false), x.discount_mode, x.discount_value
    from jsonb_to_recordset(p_options) as x(id uuid, name text, position int, is_recommended boolean, discount_mode text, discount_value bigint);

  -- #543 (b): who sees costs sends its own list right after — the lines it inserts take no kept cost back (t95)
  perform set_config('app.cost_list_follows', case when v_costs_seen then 'on' else '' end, true);
  insert into public.estimate_line_items (id, company_id, option_id, position, line_group, catalog_item_id, origin, name, description,
                                          quantity, unit, unit_price_cents, taxable, is_optional, client_visible, copied_from_line_id)
  select x.id, v_company, x.option_id, coalesce(x.position, 0), x.line_group, x.catalog_item_id, coalesce(x.origin, 'manual'), x.name, x.description,
         x.quantity, x.unit, x.unit_price_cents, coalesce(x.taxable, false), coalesce(x.is_optional, false), coalesce(x.client_visible, true),
         case when x.id = any(v_had) and not v_costs_seen then null else x.copied_from_line_id end
    from jsonb_to_recordset(p_lines) as x(id uuid, option_id uuid, position int, line_group text, catalog_item_id uuid, origin text,
                                          name text, description text, quantity numeric, unit text, unit_price_cents bigint, taxable boolean,
                                          is_optional boolean, client_visible boolean, copied_from_line_id uuid);
  perform set_config('app.cost_list_follows', '', true);

  -- the costs: only for who sees costs (anyone else: left out, the estimate itself is saved — as before)
  if jsonb_array_length(v_costs) > 0 and app.can_view_costs(v_company) then
    -- #1926 PR 2/4: a cost may carry its exact value (unit_cost_millicents, a new build); it wins over the cents sent
    -- with it (the mirror follows, t08). An old build sends the cents only. A row already there (a cost restored for this
    -- line, t95): the exact value sent replaces it, the cents alone change it only when they differ (t08 — an echo of
    -- the mirror keeps the exact cost). Not ON CONFLICT: its EXCLUDED row has passed the BEFORE INSERT trigger already, so
    -- «sent» and «derived» could not be told apart.
    update public.estimate_line_costs c
       set unit_cost_millicents = coalesce(x.unit_cost_millicents, c.unit_cost_millicents),
           unit_cost_cents = case when x.unit_cost_millicents is null then x.unit_cost_cents else c.unit_cost_cents end
      from jsonb_to_recordset(v_costs) as x(line_item_id uuid, unit_cost_cents bigint, unit_cost_millicents bigint)
     where c.line_item_id = x.line_item_id and c.company_id = v_company;
    insert into public.estimate_line_costs as c (line_item_id, company_id, unit_cost_cents, unit_cost_millicents)
    select x.line_item_id, v_company, x.unit_cost_cents, x.unit_cost_millicents
      from jsonb_to_recordset(v_costs) as x(line_item_id uuid, unit_cost_cents bigint, unit_cost_millicents bigint)
     where not exists (select 1 from public.estimate_line_costs e where e.line_item_id = x.line_item_id)
    on conflict (line_item_id) do nothing;
  end if;
end;
$$;
revoke all on function public.save_estimate_version(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_estimate_version(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb) to authenticated;

-- (b) the kept cost does not come back to the lines of a save_estimate_version by who sees costs: its own list follows
-- (the kept row is dropped, never restored over its choice). Any other insert (a tech's save, an office build's separate
-- requests — review #383 №1, T106) — as before
create or replace function app.tg_line_cost_restore()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k public.estimate_line_costs_kept;
begin
  delete from public.estimate_line_costs_kept where kept_at < now() - interval '30 days';
  delete from public.estimate_line_costs_kept
   where line_item_id = new.id and company_id = new.company_id
     and version_id = (select eo.version_id from public.estimate_options eo where eo.id = new.option_id)
  returning * into k;
  if found and coalesce(current_setting('app.cost_list_follows', true), '') <> 'on' then
    -- created_by becomes the tech (t10 stamps the writer); the figure is the office's
    insert into public.estimate_line_costs (line_item_id, company_id, unit_cost_cents, unit_cost_millicents, unit_material_cost_cents,
                                            purchase_tax_bps, markup_bps, line_cost_cents, currency)
    values (k.line_item_id, k.company_id, k.unit_cost_cents, k.unit_cost_millicents, k.unit_material_cost_cents,
            k.purchase_tax_bps, k.markup_bps, k.line_cost_cents, k.currency)
    on conflict (line_item_id) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function app.tg_line_cost_restore() from public, anon, authenticated;

-- #732: the pages an older build does not know are kept
create or replace function app.tg_doc_pages_keep()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_pages jsonb;
begin
  -- a person's save only (a migration, the service role: as written); a locked version is t40's; a doc with the key —
  -- a build that knows pages (`[]` — removed on purpose)
  if auth.uid() is null or old.locked_at is not null
     or jsonb_typeof(new.calc_inputs) is distinct from 'object' or new.calc_inputs ? 'pages' then
    return new;
  end if;
  if old.calc_inputs is null then
    -- a version just started (the edit of a sent estimate): the estimate's previous version, same company
    select pv.calc_inputs -> 'pages' into v_pages
      from public.estimate_versions pv
     where pv.estimate_id = new.estimate_id and pv.company_id = new.company_id and pv.version_no < new.version_no
       and pv.deleted_at is null
     order by pv.version_no desc limit 1;
  elsif jsonb_typeof(old.calc_inputs) = 'object' then
    v_pages := old.calc_inputs -> 'pages';
  end if;
  if jsonb_typeof(v_pages) = 'array' and jsonb_array_length(v_pages) > 0 then
    new.calc_inputs := new.calc_inputs || jsonb_build_object('pages', v_pages);
  end if;
  return new;
end;
$$;
revoke all on function app.tg_doc_pages_keep() from public, anon, authenticated;
drop trigger if exists t06_doc_pages_keep on public.estimate_versions;
create trigger t06_doc_pages_keep before update of calc_inputs on public.estimate_versions
  for each row execute function app.tg_doc_pages_keep();
