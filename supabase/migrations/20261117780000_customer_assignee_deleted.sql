-- #3170 (находка security-check при сдаче #3168): исполнитель не видит клиента, удалённого в корзину.
-- app.is_customer_assignee решала «клиент мой» только по выездам и не смотрела customers.deleted_at. Сама строка клиента
-- исполнителю уже закрыта (политика customers: deleted_at is null), но через эту функцию оставались открыты его контакты,
-- заметки, файлы и расходы (20261104000000_core.sql:1597, 20261115150000_note_subject_tech.sql:19, files / expenses).
-- Через интерфейс клиента с живым выездом в корзину не положить (app.tg_trash_guard: живые лиды, сметы, работы), но
-- серверные пути ставят deleted_at мимо стража (склейка клиентов, отмена импорта; страж пропускает не-authenticated) —
-- правило должно держаться само. Восстановили клиента — видимость возвращается (функция ничего не хранит).
-- Правило 16: тело функции, подпись та же — старые версии приложения не задеты. Правило 18: права те же (authenticated).
create or replace function app.is_customer_assignee(p_customer_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.customers c where c.id = p_customer_id and c.deleted_at is null)
     and exists (
    select 1 from public.visits v
      left join public.jobs j on j.id = v.job_id and j.company_id = v.company_id
      left join public.leads l on l.id = v.lead_id and l.company_id = v.company_id
      left join public.properties p on p.id = v.property_id and p.company_id = v.company_id and p.deleted_at is null
     where coalesce(j.customer_id, l.customer_id, p.customer_id) = p_customer_id and v.deleted_at is null
       and app.tech_visit_counts(v.id)
  );
$$;
revoke all on function app.is_customer_assignee(uuid) from public, anon;
grant execute on function app.is_customer_assignee(uuid) to authenticated;
