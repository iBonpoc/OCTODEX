-- After #5571 PR 2: a document without `bundled` is read by the client as before; only the words of a section where he sees no line are gone.
do $$
declare bad text;
begin
  select string_agg(format('%s signed=%s: %s, it was %s', n, signed, app.client_doc(doc, signed), was), '; ') into bad
    from up5571.docs where whole and app.client_doc(doc, signed) is distinct from was;
  if bad is not null then raise exception 'upgrade: the client reads another document: %', bad; end if;
  select string_agg(format('%s signed=%s: %s', n, signed, app.client_doc(doc, signed)), '; ') into bad from up5571.docs
   where not whole and app.client_doc(doc, signed) is distinct from jsonb_set(was, '{options,0,sections}', '[{"id": "s1"}, {"id": "s2"}, {"id": "s3", "title": "Seen"}]');
  if bad is not null then raise exception 'upgrade: more than the words of the empty sections changed: %', bad; end if;
  if (select count(*) from up5571.docs) <> 16 or (select count(*) from up5571.docs where was #>> '{options,0,sections,0,title}' in ('Gutters', 'Empty')) <> 4 then raise exception 'upgrade: the examples are not there'; end if;
end $$;
drop schema up5571 cascade;
\echo 'upgrade 20261226660000_bundled_lines ok'
