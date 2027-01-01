-- Before #5571 PR 2: what the client reads of estimates of today, sent and signed — kept word for word, to be read again after the migration.
create schema up5571;
create table up5571.docs as
  select d.n, s.signed, d.whole, d.doc, app.client_doc(d.doc, s.signed) as was
    from (values
      -- sections with lines, a subsection, an add-on, a hidden $0 line beside a seen one, a priced one marked hidden, quantity 0, tax, a module's source, Terms
      (1, true, '{"note": "N", "terms": "T", "savedAt": "x", "settings": {"discount": {"kind": "pct", "value": 0.05}, "tax": {"enabled": true, "rateBps": 888, "ratePpm": 88750, "groups": {"material": true}}, "deposit": {"kind": "pct", "bps": 1000}, "caHic": true},
         "options": [{"id": "o1", "name": "Good", "recommended": true, "sections": [{"id": "s1", "title": "Gutters", "module": "gutters"}, {"id": "s2", "title": "Front", "parentId": "s1"}, {"id": "s3", "kind": "labor"}],
           "lines": [{"id": "a", "name": "Gutter", "description": "6 in", "group": "material", "quantity": "40.4167", "unit": "ft", "unitPriceCents": 1234, "sectionId": "s2", "source": {"module": "gutters", "key": "k"}},
                     {"id": "b", "name": "Work", "group": "labor", "quantity": 2, "unit": "h", "unitPriceCents": 5000, "sectionId": "s3"}, {"id": "c", "name": "Guards", "group": "material", "quantity": "1", "unit": "ea", "unitPriceCents": 9900, "optional": true, "selected": false},
                     {"id": "d", "name": "Kit", "group": "material", "quantity": "1", "unitPriceCents": 0, "clientVisible": false, "sectionId": "s3"}, {"id": "e", "name": "Old hidden", "group": "labor", "quantity": "1", "unitPriceCents": 500, "clientVisible": false},
                     {"id": "f", "name": "Out", "group": "labor", "quantity": "0", "unitPriceCents": 500}]},
           {"id": "o2", "name": "Better", "lines": [{"id": "g", "name": "Gift", "group": "service", "quantity": "1", "unit": "", "unitPriceCents": 0}]}]}'::jsonb),
      -- sections nobody saw: their words go, nothing else
      (2, false, '{"options": [{"id": "o1", "name": "A", "sections": [{"id": "s1", "title": "Empty"}, {"id": "s2", "title": "Ads", "kind": "service"}, {"id": "s3", "title": "Seen"}],
           "lines": [{"id": "a", "name": "Ad", "group": "service", "quantity": "1", "unitPriceCents": 0, "clientVisible": false, "sectionId": "s2"}, {"id": "b", "name": "Work", "group": "labor", "quantity": "1", "unitPriceCents": 100, "sectionId": "s3"}]}]}'),
      -- broken and empty ones
      (3, true, '{"options": [{"id": "o1", "name": "A", "lines": []}, 5, {"id": "o2", "sections": [], "lines": "x"}, {"id": "o3", "sections": "x", "lines": [7, {"id": "z"}]}]}'), (4, true, '{"options": "x", "settings": 1}'), (5, true, '{}'), (6, true, '[]'), (7, true, 'null'), (8, true, null)
    ) d(n, whole, doc) cross join (values (false), (true)) s(signed);
