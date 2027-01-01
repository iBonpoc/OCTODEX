-- After #5571 PR 4: a template without the key is taken, or refused, as before.
do $$ begin
  if (select count(*) filter (where was) <> 4 or count(*) filter (where not was) <> 2 from app.up_5571_tpl) or exists (select 1 from app.up_5571_tpl where app.valid_estimate_template_doc(d) is distinct from was) then
    raise exception 'upgrade: a template of before is read as it was';
  end if;
end $$;
drop table app.up_5571_tpl;
\echo 'upgrade 20261226700000_template_bundled ok'
