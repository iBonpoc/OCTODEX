-- Before #5571 PR 4 (T835): which template documents of today the server takes — kept to be asked again after.
create table app.up_5571_tpl as select d, app.valid_estimate_template_doc(d) as was from (select jsonb_build_object('options', jsonb_build_array(jsonb_build_object('id', 'o', 'name', 'A', 'lines',
    jsonb_build_array('{"id": "l", "name": "Work", "group": "labor", "quantity": "1", "unit": "ea", "unitPriceCents": 100}'::jsonb || x.l))),
  'settings', '{"discount": null, "tax": {"enabled": false, "rateBps": 0, "groups": {"service": true}}, "deposit": {"kind": "none"}}'::jsonb) as d
  from (values ('{}'::jsonb), ('{"optional": true, "selected": false}'), ('{"unitPriceCents": 0, "clientVisible": false}'), ('{"sectionId": "s", "unitCostCents": 5}'), ('{"clientVisible": false}'), ('{"unknown": 1}')) x(l)) v;
