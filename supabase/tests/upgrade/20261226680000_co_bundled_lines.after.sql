-- After #5571 PR 3: a document without the mark — the very lines as before.
do $$ begin
  if (select count(*) from app.up_5571_co) <> 3 or exists (select 1 from app.up_5571_co where app.change_order_client_lines(d) is distinct from was)
     or (select jsonb_array_length(was) from app.up_5571_co limit 1) is null then
    raise exception 'upgrade: a change order written before the mark is read as it was';
  end if;
end $$;
drop table app.up_5571_co;
\echo 'upgrade 20261226680000_co_bundled_lines ok'
