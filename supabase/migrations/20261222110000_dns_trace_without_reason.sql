-- The free text of the «do not service» reason is not repeated in the journal: public.activities keeps who, when and
-- from → to; the reason itself stays in one place, customers.do_not_service_reason (docs/specs/04 §12.8). Before
-- (20261106120000_dns_who) the trigger copied it into meta.reason. Nobody reads that key of a client's line: the app reads
-- meta.reason of a lead's status line only (features/leads.ts leadTimeline, subjectType «lead»), no server function does.
-- Lines written before stay as they are.
-- rule16: the body of one trigger function; its signature, its trigger and the rights are the same.
-- rule18: rights restated as they were (a trigger function: nobody calls it directly).
-- Tests: supabase/tests/core_rls.sql T58; upgrade/20261222110000_dns_trace_without_reason.{before,after}.sql.
create or replace function app.tg_customer_dns_trace()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' and new.status = 'do_not_service')
     or (tg_op = 'UPDATE' and (old.status = 'do_not_service') is distinct from (new.status = 'do_not_service')) then
    insert into public.activities (company_id, subject_type, subject_id, kind, body, meta, actor_id)
    values (new.company_id, 'customer', new.id, 'status', new.status,
            jsonb_build_object('action', case when new.status = 'do_not_service' then 'do_not_service_set' else 'do_not_service_lifted' end,
                               'from', case when tg_op = 'UPDATE' then old.status end, 'to', new.status),
            auth.uid());
  end if;
  return null;
end;
$$;
revoke all on function app.tg_customer_dns_trace() from public, anon, authenticated;
