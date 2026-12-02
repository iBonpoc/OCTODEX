-- #3169 (находка security-check при сдаче #3168): файл клиента (files.customer_id) нельзя связать с выездом или работой
-- другого клиента той же компании. Внешние ключи проверяют только компанию (files_company_id_visit_id_fkey,
-- files_company_id_job_id_fkey); кто клиент выезда — нет. Приложение такие пары не шлёт (ops.ts: file.add — только
-- customer_id, photo.add — только visit_id/job_id, чек расхода — только job_id), поэтому проверка никого не ломает.
-- Клиент выезда — как в app.is_customer_assignee: работа → лид → объект. security definer — чтобы монтажник, которому
-- RLS прячет чужой выезд, не получил ложный отказ на свой.
-- Старые строки не проверяются задним числом: правка отклоняется, только если строка совпадала (или была без пары),
-- а станет несовпадающей. Так склейка клиентов (merge_customers: properties, leads, jobs, потом files; t01 перед t13)
-- не падает на строке, которая уже была кривой до этой миграции.
-- Правило 16: только добавление (функции и триггер). Правило 18: ни у кого нет execute.
create or replace function app.file_customer_mismatch(p_company uuid, p_customer uuid, p_visit uuid, p_job uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_customer is null then null
    when p_visit is not null and (
      select coalesce(j.customer_id, l.customer_id, p.customer_id)
        from public.visits v
        left join public.jobs j on j.id = v.job_id and j.company_id = v.company_id
        left join public.leads l on l.id = v.lead_id and l.company_id = v.company_id
        left join public.properties p on p.id = v.property_id and p.company_id = v.company_id
       where v.id = p_visit and v.company_id = p_company) is distinct from p_customer then 'the visit is not of this client'
    when p_job is not null and (
      select j.customer_id from public.jobs j where j.id = p_job and j.company_id = p_company) is distinct from p_customer
      then 'the job is not of this client'
  end;
$$;
revoke all on function app.file_customer_mismatch(uuid, uuid, uuid, uuid) from public, anon, authenticated;

create or replace function app.tg_files_customer_match()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_why text;
begin
  v_why := app.file_customer_mismatch(new.company_id, new.customer_id, new.visit_id, new.job_id);
  if v_why is null then return new; end if;
  -- a row that did not match already (before this rule): an update that does not touch the pair passes (merge, t01)
  if tg_op = 'UPDATE' and app.file_customer_mismatch(old.company_id, old.customer_id, old.visit_id, old.job_id) is not null
     and new.visit_id is not distinct from old.visit_id and new.job_id is not distinct from old.job_id then
    return new;
  end if;
  raise exception 'file_customer_mismatch: %', v_why using errcode = '23514';
end;
$$;
revoke all on function app.tg_files_customer_match() from public, anon, authenticated;
drop trigger if exists t13_customer_match on public.files;
create trigger t13_customer_match before insert or update of customer_id, visit_id, job_id on public.files
  for each row execute function app.tg_files_customer_match();
