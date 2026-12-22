-- After #5046: one add_customer (no second one beside it), with the language as its last, optional argument; the same rights.
do $$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'add_customer') <> 1
     or to_regprocedure('public.add_customer(uuid,uuid,uuid,uuid,text,text,text,uuid,text,text,text,text,text,text)') is null then
    raise exception 'UPG5046: add_customer is not the one function with the language';
  end if;
  if (select pronargdefaults from pg_proc where oid = 'public.add_customer(uuid,uuid,uuid,uuid,text,text,text,uuid,text,text,text,text,text,text)'::regprocedure) <> 9 then
    raise exception 'UPG5046: the language is not optional';
  end if;
end $$;
\echo 'UPG5046 one add_customer, the language is optional'
