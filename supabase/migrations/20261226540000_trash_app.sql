-- #5432 (К1): the app deletes into «Корзина» and brings back (docs/specs/38-deletion.md §4, §6; the server part is 20261111030000).
--   1. app.trash_reason, stricter: a lead with a measurement, a client with a measurement or a visit at his address have documents — not
--      deleted.
--   2. app.trash_note_row: the tasks of a lead, a client (and his addresses) or an estimate go into «Корзина» with it and come back with it,
--      as a client's addresses and people do. A task the person deleted before stays deleted; another person's task is not a technician's to
--      remove (tg_task_guard) — it stays.
--   3. public.trash_state: what the screen «Корзина» shows (public.trash_list with the address, the number, the sum, the phone, what it stands on) and the ids of
--      ALL deleted estimates, also those older than 30 days (#4561, #5513): an estimate made of a measurement has an id counted from the
--      measurement — the phone must take the next free one, the server keeps the deleted row for good.
--   4. app.tg_parent_in_trash (t03 on estimates, leads, tasks): nothing new is added to a client or a lead that is in the Trash.
-- Nobody gets a right he did not have. Rule 16: functions and three triggers, the same signatures; no column, no data. Rule 18: revoke, then grant.
-- Tests: core_rls.sql T822.

create or replace function app.gutters_client_measured(p_customer_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gutter_measurements m join public.properties p on p.company_id = m.company_id and p.id = m.property_id
                  where p.customer_id = p_customer_id and m.deleted_at is null);
$$;
revoke all on function app.gutters_client_measured(uuid) from public, anon, authenticated;

create or replace function app.trash_reason(p_kind text, p_id uuid, p_deleting boolean)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v_company  uuid;
  v_by       uuid;
  v_del      timestamptz;
  v_status   text;
  v_sent     uuid;
  v_customer uuid;
  v_lead     uuid;
  v_job      uuid;
  v_subj_t   text;
  v_subj     uuid;
  v_all      boolean;
  v_entry    timestamptz;
  v_entry_by uuid;
begin
  if v_uid is null or p_id is null then return 'noRight'; end if;
  case p_kind
    when 'estimate' then
      select company_id, created_by, deleted_at, status, sent_version_id, customer_id, lead_id
        into v_company, v_by, v_del, v_status, v_sent, v_customer, v_lead from public.estimates where id = p_id;
    when 'task' then
      select company_id, created_by, deleted_at, subject_type, subject_id
        into v_company, v_by, v_del, v_subj_t, v_subj from public.tasks where id = p_id;
    when 'expense' then
      select company_id, created_by, deleted_at, customer_id, job_id
        into v_company, v_by, v_del, v_customer, v_job from public.expenses where id = p_id;
    when 'catalog_item' then
      select company_id, created_by, deleted_at into v_company, v_by, v_del from public.catalog_items where id = p_id;
    when 'customer' then
      select company_id, created_by, deleted_at into v_company, v_by, v_del from public.customers where id = p_id;
    when 'lead' then
      select company_id, created_by, deleted_at, customer_id into v_company, v_by, v_del, v_customer from public.leads where id = p_id;
    else
      return 'noRight';
  end case;
  if v_company is null or not app.is_member(v_company) then return 'noRight'; end if;
  v_all := app.has_role(v_company, array['owner', 'admin', 'office']);
  -- чужое — владелец, админ, офис; остальные — только своё, которое видят и могут менять сейчас (основатель 11.11).
  -- notYours — тому, кто видит всю компанию (продажи); мастер и субподрядчик чужого не видят: им один ответ noRight
  if not v_all and (v_by is distinct from v_uid or not app.trash_own_ok(p_kind, v_company)) then
    return case when app.is_staff(v_company) and app.trash_own_ok(p_kind, v_company) then 'notYours' else 'noRight' end;
  end if;
  -- #1637: a lead's task is not a subcontractor's to remove or bring back (his task on a property is, as before)
  if not v_all and p_kind = 'task' and v_subj_t = 'lead' and app.has_role(v_company, array['subcontractor']) then
    return 'noRight';
  end if;

  if p_deleting then
    -- уже удалённое: повтор своего удаления (запись Корзины есть) — можно; удалённое сервером (отмена импорта, склейка)
    -- «удалить ещё раз» нельзя — иначе появилась бы запись Корзины и «Вернуть» обошло бы сервер (security-check PR-1 №1)
    if v_del is not null then
      return case when exists (select 1 from public.trash_entries t where t.company_id = v_company and t.kind = p_kind
                                  and t.object_id = p_id and t.restored_at is null) then null else 'noRight' end;
    end if;
    if p_kind = 'estimate' then
      if v_status in ('awaiting_countersign', 'approved') then return 'signed'; end if;
      -- черновик — это ни разу не отправленная смета: правка после отправки тоже draft (ход sent → draft)
      if v_status <> 'draft' or v_sent is not null then return 'sentOnce'; end if;
    elsif p_kind = 'customer' then
      if exists (select 1 from public.leads x where x.company_id = v_company and x.customer_id = p_id and x.deleted_at is null)
         or exists (select 1 from public.estimates x where x.company_id = v_company and x.customer_id = p_id and x.deleted_at is null)
         or exists (select 1 from public.jobs x where x.company_id = v_company and x.customer_id = p_id and x.deleted_at is null)
         or exists (select 1 from public.invoices x where x.company_id = v_company and x.customer_id = p_id)
         or exists (select 1 from public.payments x where x.company_id = v_company and x.customer_id = p_id)
         -- #5432: a visit to his address with no lead (an inspection), a measurement made there
         or exists (select 1 from public.visits x join public.properties p on p.company_id = x.company_id and p.id = x.property_id
                     where x.company_id = v_company and p.customer_id = p_id and x.deleted_at is null)
         or app.gutters_client_measured(p_id) then
        return 'hasDocs';
      end if;
    elsif p_kind = 'lead' then
      if exists (select 1 from public.estimates x where x.company_id = v_company and x.lead_id = p_id and x.deleted_at is null)
         or exists (select 1 from public.visits x where x.company_id = v_company and x.lead_id = p_id and x.deleted_at is null)
         or app.gutters_lead_measured(p_id) then
        return 'hasDocs';
      end if;
    end if;
    return null;
  end if;

  -- вернуть: только то, что лежит в Корзине (удалено человеком, не отменой импорта или склейкой), не старше 30 дней;
  -- не владелец, админ, офис — только то, что удалил сам (спека §6.2; проверка руководителя #752 №1).
  -- Каталог — исключение: «добавить снова» удалённую позицию было и до Корзины (ops.ts catalog.save), без срока.
  if v_del is null then return null; end if;
  if p_kind = 'catalog_item' then return null; end if;
  select t.deleted_at, t.deleted_by into v_entry, v_entry_by from public.trash_entries t
   where t.company_id = v_company and t.kind = p_kind and t.object_id = p_id and t.restored_at is null;
  if v_entry is null then return 'noRight'; end if;
  if not v_all and v_entry_by is distinct from v_uid then
    return case when app.is_staff(v_company) then 'notYours' else 'noRight' end;
  end if;
  if v_entry < now() - make_interval(days => app.trash_days()) then return 'expired'; end if;
  -- родитель в Корзине или удалён — сначала родитель
  if (v_customer is not null and exists (select 1 from public.customers c where c.id = v_customer and c.deleted_at is not null))
     or (v_lead is not null and exists (select 1 from public.leads l where l.id = v_lead and l.deleted_at is not null))
     or (v_job is not null and exists (select 1 from public.jobs j where j.id = v_job and j.deleted_at is not null))
     or (v_subj_t = 'customer' and exists (select 1 from public.customers c where c.id = v_subj and c.deleted_at is not null))
     or (v_subj_t = 'lead' and exists (select 1 from public.leads l where l.id = v_subj and l.deleted_at is not null))
     or (v_subj_t = 'job' and exists (select 1 from public.jobs j where j.id = v_subj and j.deleted_at is not null))
     or (v_subj_t = 'property' and exists (select 1 from public.properties p where p.id = v_subj and p.deleted_at is not null)) then
    return 'parentDeleted';
  end if;
  return null;
end;
$$;
revoke all on function app.trash_reason(text, uuid, boolean) from public, anon;
grant execute on function app.trash_reason(text, uuid, boolean) to authenticated;

create or replace function app.trash_note_row(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_del     timestamptz;
  v_old     timestamptz;
begin
  case p_kind
    when 'estimate' then select company_id, deleted_at into v_company, v_del from public.estimates where id = p_id;
    when 'task' then select company_id, deleted_at into v_company, v_del from public.tasks where id = p_id;
    when 'expense' then select company_id, deleted_at into v_company, v_del from public.expenses where id = p_id;
    when 'catalog_item' then select company_id, deleted_at into v_company, v_del from public.catalog_items where id = p_id;
    when 'customer' then select company_id, deleted_at into v_company, v_del from public.customers where id = p_id;
    when 'lead' then select company_id, deleted_at into v_company, v_del from public.leads where id = p_id;
    else return;
  end case;
  if v_company is null or not app.is_member(v_company) then return; end if;
  if v_del is not null then
    insert into public.trash_entries (company_id, kind, object_id, deleted_by, deleted_at)
    values (v_company, p_kind, p_id, auth.uid(), v_del)
    on conflict (company_id, kind, object_id) where restored_at is null do nothing;
    if p_kind = 'customer' then
      update public.properties set deleted_at = v_del where company_id = v_company and customer_id = p_id and deleted_at is null;
      update public.contacts set deleted_at = v_del where company_id = v_company and customer_id = p_id and deleted_at is null;
    end if;
    -- #5432: the tasks of what is deleted go with it (else they stay in «Задачи» with no name)
    if p_kind in ('customer', 'lead', 'estimate') then
      -- by tasks_subject_idx: the record's own tasks, a client's — of his addresses too
      update public.tasks k set deleted_at = v_del
        from (select p_kind as t, p_id as id union all select 'property', p.id from public.properties p where p_kind = 'customer' and p.company_id = v_company and p.customer_id = p_id) o
       where k.company_id = v_company and k.subject_type = o.t and k.subject_id = o.id and k.deleted_at is null
         and (app.is_staff(v_company) or k.created_by = auth.uid());
    end if;
  else
    update public.trash_entries set restored_at = now(), restored_by = auth.uid()
     where company_id = v_company and kind = p_kind and object_id = p_id and restored_at is null
    returning deleted_at into v_old;
    if p_kind = 'customer' and v_old is not null then
      update public.properties set deleted_at = null where company_id = v_company and customer_id = p_id and deleted_at = v_old;
      -- while he was away a form still open on another phone gave him a new main person (update_customer_checked): that one stays main, the
      -- returning one comes back beside it (contacts_one_primary_idx; else he could never be brought back)
      update public.contacts k
         set deleted_at = null,
             is_primary = k.is_primary and not exists (select 1 from public.contacts x where x.customer_id = p_id and x.is_primary and x.deleted_at is null)
       where k.company_id = v_company and k.customer_id = p_id and k.deleted_at = v_old;
    end if;
    if p_kind in ('customer', 'lead', 'estimate') and v_old is not null then
      update public.tasks k set deleted_at = null
        from (select p_kind as t, p_id as id union all select 'property', p.id from public.properties p where p_kind = 'customer' and p.company_id = v_company and p.customer_id = p_id) o
       where k.company_id = v_company and k.subject_type = o.t and k.subject_id = o.id and k.deleted_at = v_old
         and not exists (select 1 from public.trash_entries t where t.company_id = v_company and t.kind = 'task' and t.object_id = k.id and t.restored_at is null);
    end if;
  end if;
end;
$$;
revoke all on function app.trash_note_row(text, uuid) from public, anon, authenticated;

-- A new estimate, lead or task of a client or a lead that is in «Корзина» (a phone that has not read it yet, a queue made with no network):
-- refused with its own hint, else the row stays with nobody to open it from. 22023 — a refusal for good of this one change (never 42501: «no
-- rights» in the whole company): a released app takes it out of the queue and shows a card. The message carries the parent's id — the
-- card brings it back and sends the change again. Only a parent in the Trash: one taken away by an import's undo or a merge — as before.
-- An upsert of a row already there fires as an insert too: only a new parent counts.
create or replace function app.tg_parent_in_trash()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_new jsonb := to_jsonb(new); v_was jsonb; v_customer uuid; v_lead uuid;
begin
  if auth.uid() is null or new.deleted_at is not null or not app.is_member(new.company_id) then return new; end if;
  if tg_op = 'UPDATE' then v_was := to_jsonb(old);
  elsif tg_table_name = 'estimates' then select to_jsonb(x) into v_was from public.estimates x where x.id = new.id;
  elsif tg_table_name = 'leads' then select to_jsonb(x) into v_was from public.leads x where x.id = new.id;
  else select to_jsonb(x) into v_was from public.tasks x where x.id = new.id;
  end if;
  if tg_table_name = 'tasks' then
    if v_was is not null and v_was -> 'subject_type' = v_new -> 'subject_type' and v_was -> 'subject_id' = v_new -> 'subject_id' then return new; end if;
    case v_new ->> 'subject_type'
      when 'customer' then v_customer := (v_new ->> 'subject_id')::uuid;
      when 'property' then select p.customer_id into v_customer from public.properties p where p.id = (v_new ->> 'subject_id')::uuid and p.company_id = new.company_id;
      when 'lead' then v_lead := (v_new ->> 'subject_id')::uuid;
      else return new;
    end case;
  else
    if v_was is null or v_was ->> 'customer_id' is distinct from v_new ->> 'customer_id' then v_customer := (v_new ->> 'customer_id')::uuid; end if;
    if tg_table_name = 'estimates' and (v_was is null or v_was ->> 'lead_id' is distinct from v_new ->> 'lead_id') then v_lead := (v_new ->> 'lead_id')::uuid; end if;
  end if;
  -- the lock its foreign key takes anyway: a deletion at this moment (public.trash_items, for update) is waited for and seen
  if v_customer is not null then
    perform 1 from public.customers c where c.id = v_customer and c.company_id = new.company_id for key share;
    if exists (select 1 from public.customers c join public.trash_entries t on t.company_id = c.company_id and t.kind = 'customer' and t.object_id = c.id and t.restored_at is null
                where c.id = v_customer and c.company_id = new.company_id and c.deleted_at is not null) then
      raise exception 'customer_in_trash: %', v_customer using errcode = '22023', hint = 'customer_in_trash';
    end if;
  end if;
  if v_lead is not null then
    perform 1 from public.leads l where l.id = v_lead and l.company_id = new.company_id for key share;
    if exists (select 1 from public.leads l join public.trash_entries t on t.company_id = l.company_id and t.kind = 'lead' and t.object_id = l.id and t.restored_at is null
                where l.id = v_lead and l.company_id = new.company_id and l.deleted_at is not null) then
      raise exception 'lead_in_trash: %', v_lead using errcode = '22023', hint = 'lead_in_trash';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_parent_in_trash() from public, anon, authenticated;
create or replace trigger t03_parent_in_trash before insert or update of customer_id, lead_id on public.estimates for each row execute function app.tg_parent_in_trash();
create or replace trigger t03_parent_in_trash before insert or update of customer_id on public.leads for each row execute function app.tg_parent_in_trash();
create or replace trigger t03_parent_in_trash before insert or update of subject_type, subject_id on public.tasks for each row execute function app.tg_parent_in_trash();

-- Who sees what — public.trash_list (called, not copied): the owner, the admin, the office — the company's; the others — what they
-- deleted; no name — nothing more about it either. The ids of deleted estimates: the staff — the company's (as estimates_select), a
-- technician — those he made and those of his addresses and leads (he may draw there, and the id is counted from the drawing); ids only.
create or replace function public.trash_state(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_staff boolean; v_tech boolean;
begin
  if v_uid is null or not app.is_member(p_company) then return jsonb_build_object('items', '[]'::jsonb, 'estimate_ids', '[]'::jsonb); end if;
  v_staff := app.is_staff(p_company);
  v_tech := app.has_role(p_company, array['tech']);
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_strip_nulls(to_jsonb(t) || case when t.label is null then '{}'::jsonb else coalesce(
        case t.kind
          when 'estimate' then (select jsonb_build_object('number', e.number, 'title', e.title, 'customer_id', e.customer_id, 'lead_id', e.lead_id,
                                         'parent', case when c.deleted_at is not null then 'customer'
                                                        when exists (select 1 from public.leads l where l.id = e.lead_id and l.deleted_at is not null) then 'lead' end,
                                         'address', case when see.it then p.address_line1 end, 'city', case when see.it then p.address_city end, 'customer', case when see.it then c.display_name end,
                                         'amount_cents', case when see.it then (select v.totals -> 'total' from public.estimate_versions v where v.id = e.current_version_id and v.estimate_id = e.id) end)
                                  from public.estimates e left join public.properties p on p.id = e.property_id left join public.customers c on c.id = e.customer_id
                                       -- the client, his address and the sum: the staff, or who sees this client now (customers_select)
                                       cross join lateral (select v_staff or (v_tech and c.deleted_at is null and (app.is_customer_assignee(c.id) or app.tech_added(c.id, p_company))) as it) see
                                 where e.id = t.object_id and e.company_id = p_company)
          when 'lead' then (select jsonb_build_object('number', l.number, 'customer_id', l.customer_id, 'address', coalesce(l.address_line1, l.address_text), 'city', l.address_city, 'phone', l.phone,
                                     'parent', case when exists (select 1 from public.customers c where c.id = l.customer_id and c.deleted_at is not null) then 'customer' end)
                              from public.leads l where l.id = t.object_id and l.company_id = p_company)
          when 'customer' then (select jsonb_build_object('number', c.number, 'address', p.address_line1, 'city', p.address_city,
                                         'phone', (select k.phone from public.contacts k where k.company_id = c.company_id and k.customer_id = c.id and k.deleted_at = t.deleted_at
                                                    order by k.is_primary desc, k.created_at, k.id limit 1))
                                  from public.customers c left join lateral (select q.address_line1, q.address_city from public.properties q
                                         where q.company_id = c.company_id and q.customer_id = c.id and q.deleted_at = t.deleted_at order by q.created_at, q.id limit 1) p on true
                                 where c.id = t.object_id and c.company_id = p_company)
          when 'expense' then (select jsonb_build_object('vendor', x.vendor, 'category', x.category, 'amount_cents', x.amount_cents, 'entered_at', x.created_at, 'job_id', x.job_id,
                                        'parent', case when exists (select 1 from public.customers c where c.id = x.customer_id and c.deleted_at is not null) then 'customer' end)
                                 from public.expenses x where x.id = t.object_id and x.company_id = p_company)
          when 'task' then (select jsonb_build_object('subject_type', k.subject_type, 'subject_id', k.subject_id,
                                     'customer_id', case when k.subject_type = 'property' then (select p.customer_id from public.properties p where p.id = k.subject_id and p.company_id = p_company) end,
                                     'parent', case
                                       when k.subject_type = 'lead' and exists (select 1 from public.leads l where l.id = k.subject_id and l.deleted_at is not null) then 'lead'
                                       when (k.subject_type = 'customer' and exists (select 1 from public.customers c where c.id = k.subject_id and c.deleted_at is not null))
                                         or (k.subject_type = 'property' and exists (select 1 from public.properties p where p.id = k.subject_id and p.deleted_at is not null)) then 'customer' end)
                              from public.tasks k where k.id = t.object_id and k.company_id = p_company)
        end, '{}'::jsonb) end) order by t.deleted_at desc, t.object_id)
        from public.trash_list(p_company) t), '[]'::jsonb),
    'estimate_ids', coalesce((
      select jsonb_agg(e.id order by e.id) from public.estimates e
       where e.company_id = p_company and e.deleted_at is not null
         and (v_staff or (v_tech and (e.created_by = v_uid or app.is_property_assignee(e.property_id) or (e.lead_id is not null and app.can_see_lead(e.lead_id)))))), '[]'::jsonb));
end;
$$;
revoke all on function public.trash_state(uuid) from public, anon;
grant execute on function public.trash_state(uuid) to authenticated;

-- the new screen /settings/trash: its word joins the ones a client error report keeps (the list of 20261118020000 plus 'trash';
-- the guard apps/mobile/test/errorReport.test.ts compares it to the app's routes)
create or replace function app.client_error_route_words()
returns text[] language sql immutable set search_path = '' as $$
  select array['+not-found', 'auth', 'callback', 'calls', 'catalog', 'change-order', 'checklist', 'checklists', 'client', 'clients',
               'company', 'credit-note', 'delete-account', 'design-system', 'edit', 'estimate', 'estimates', 'expense', 'f', 'figures', 'files',
               'finance', 'help', 'import', 'imports', 'inbox', 'intake', 'invite', 'invoice', 'job', 'jobs', 'lead', 'leads',
               'legal', 'messages', 'module', 'modules', 'money', 'more', 'new', 'notifications', 'p', 'payments', 'plan',
               'profile', 'property', 'purchase-order', 'purchase-orders', 'receipt', 'reports', 'schedule', 'search', 'settings',
               'sign-in', 'signature', 'suppliers', 'tasks', 'team', 'templates', 'terms', 'today', 'trade', 'trash', 'triage', 'visit',
               'visits', 'customer', 'customers', 'index']
$$;
revoke all on function app.client_error_route_words() from public, anon, authenticated;
