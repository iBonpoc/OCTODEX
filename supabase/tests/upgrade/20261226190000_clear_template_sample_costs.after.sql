-- After 20261226190000 (#5275): the made-up costs are out of the templates, the rest as it was.
do $$
declare v text;
begin
  select string_agg(line_id || ':' || unit_cost_cents, ',' order by substr(line_id, 2)::int) into v
    from public.estimate_template_line_costs where company_id = 'ca527500-0000-4000-8000-000000000001';
  if v is distinct from 'l4:0,l5:1450,l6:1500,l7:1500,l8:1500,l9:1500,l10:1500,l12:1500,l13:1500,l14:1500,l17:800' then raise exception 'FAILED #5275: template costs %', v; end if;
  if exists (select 1 from public.upg5275_before b join public.estimate_templates t on t.id = b.id where (t.doc, t.row_version) is distinct from (b.doc, b.row_version))
     or (select doc #>> '{options,0,lines,0,unitPriceCents}' from public.upg5275_before where id = '05275000-0000-4000-8000-000000000100') is distinct from '1902' then
    raise exception 'FAILED #5275: a template document changed';
  end if;
  raise notice 'ok #5275: made-up sample costs cleared from templates, the rest as it was';
end;
$$;
drop table public.upg5275_before;
