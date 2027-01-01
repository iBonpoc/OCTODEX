-- Before #5571 PR 3 (T834): a sent change order of before — what the client reads of it is kept here to be compared after.
create table app.up_5571_co as select d, app.change_order_client_lines(d) as was from (values
  ('{"lines": [{"id": "a", "name": "Gutter", "description": "white", "quantity": "40", "unit": "ft", "unitPriceCents": 1250, "taxable": true},
               {"id": "h", "name": "Ad", "quantity": "1", "unitPriceCents": 0, "clientVisible": false},
               {"id": "o", "name": "Guard", "quantity": 2, "unitPriceCents": 300, "isOptional": true, "selected": true},
               {"id": "n", "name": "Not taken", "quantity": 2, "unitPriceCents": 300, "isOptional": true}]}'::jsonb), ('{"lines": []}'), ('{}')) v(d);
