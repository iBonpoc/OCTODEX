-- #3169 (находка security-check при сдаче #3168): файл клиента (files.customer_id) нельзя связать с выездом или работой
-- другого клиента той же компании. Внешние ключи проверяют только компанию (files_company_id_visit_id_fkey,
-- files_company_id_job_id_fkey); кто клиент выезда — нет. Приложение такие пары не шлёт (ops.ts: file.add — только
-- customer_id, photo.add — только visit_id/job_id), поэтому проверка никого не ломает и держит правило на сервере.
-- Клиент выезда — как в app.is_customer_assignee: работа → лид → объект. Склейка клиентов переносит работы, лиды и
-- объекты раньше файлов (merge_customers: properties, leads, jobs, потом files) — она проходит.
-- Правило 16: только добавление (функция и триггер). Правило 18: функция триггера — ни у кого нет execute.
create or replace function app.tg_files_customer_match()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_cust uuid;
begin
  if new.customer_id is null then return new; end if;
  if new.visit_id is not null then
    select coalesce(j.customer_id, l.customer_id, p.customer_id) into v_cust
      from public.visits v
      left join public.jobs j on j.id = v.job_id and j.company_id = v.company_id
      left join public.leads l on l.id = v.lead_id and l.company_id = v.company_id
      left join public.properties p on p.id = v.property_id and p.company_id = v.company_id
     where v.id = new.visit_id and v.company_id = new.company_id;
    if v_cust is distinct from new.customer_id then
      raise exception 'file_customer_mismatch: the visit is not of this client' using errcode = '23514';
    end if;
  end if;
  if new.job_id is not null then
    select j.customer_id into v_cust from public.jobs j where j.id = new.job_id and j.company_id = new.company_id;
    if v_cust is distinct from new.customer_id then
      raise exception 'file_customer_mismatch: the job is not of this client' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app.tg_files_customer_match() from public, anon, authenticated;
drop trigger if exists t13_customer_match on public.files;
create trigger t13_customer_match before insert or update of customer_id, visit_id, job_id on public.files
  for each row execute function app.tg_files_customer_match();
