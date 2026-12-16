-- After #4503: the rows there are untouched; the select policies know what a tech added; the two functions are there. Clean up.
do $$
begin
  if (select count(*) from public.customers c join public.contacts k on k.customer_id = c.id join public.properties p on p.customer_id = c.id
       where c.id = 'cacc0000-0000-4000-8000-0000000045c1' and c.display_name = 'UPG4503 Ann' and k.phone = '5555550450'
         and p.address_line1 = '1 Upgrade St') <> 1 then
    raise exception 'UPG4503: the existing client, person or address changed';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public'
       and ((tablename = 'customers' and policyname = 'customers_select' and qual like '%tech_added%')
         or (tablename = 'contacts' and policyname = 'contacts_select' and qual like '%tech_added%')
         or (tablename = 'properties' and policyname = 'properties_select' and qual like '%tech_added%'))) <> 3 then
    raise exception 'UPG4503: the select policies were not widened';
  end if;
  if to_regprocedure('public.add_customer(uuid,uuid,uuid,uuid,text,text,text,uuid,text,text,text,text,text)') is null
     or to_regprocedure('public.add_property(uuid,uuid,text,text,text,text,text,text,text,text,uuid[],integer)') is null then
    raise exception 'UPG4503: add_customer / add_property are missing';
  end if;
end $$;
-- clean up past the triggers (the children go by their foreign keys)
do $$
begin
  set local session_replication_role = replica;
  delete from public.properties where company_id = 'cacc0000-0000-4000-8000-000000004503';
  delete from public.contacts where company_id = 'cacc0000-0000-4000-8000-000000004503';
  delete from public.customers where company_id = 'cacc0000-0000-4000-8000-000000004503';
  delete from public.memberships where company_id = 'cacc0000-0000-4000-8000-000000004503';
  delete from public.companies where id = 'cacc0000-0000-4000-8000-000000004503';
  set local session_replication_role = origin;
end $$;
\echo 'UPG4503 the clients there are untouched, the tech''s rights are added'
