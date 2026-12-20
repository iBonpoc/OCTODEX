-- After #4858 PR1: the old rows are as they were; the page shows the old keys' ways; an older app still saves the old keys.
do $$ begin
  if (select (method, method_label) is distinct from ('zelle', null) from public.payments where id = '9acc0000-0000-4000-8000-000000004858') then
    raise exception 'upgrade: an old payment keeps its method and has no name';
  end if;
  if (select app.pay_ways_public(payment_settings) from public.companies where id = 'cacc0000-0000-4000-8000-000000004858')
     is distinct from '[{"kind": "zelle", "label": null, "handle": "pay@up4858.test"}, {"kind": "check", "label": null, "handle": "Up 4858 LLC"}]'::jsonb then
    raise exception 'upgrade: a company without the list shows Zelle and the check from the old keys';
  end if;
  if app.pay_ways_public('{"zelle": "​​", "check_payable_to": " "}') <> '[]'::jsonb then
    raise exception 'upgrade: an old key of only invisible characters or spaces shows no way';
  end if;
  update public.companies set payment_settings = payment_settings || '{"zelle": "(626) 555-4858"}' where id = 'cacc0000-0000-4000-8000-000000004858';
end $$;
\echo 'upgrade 20261220140000_company_pay_ways ok'
