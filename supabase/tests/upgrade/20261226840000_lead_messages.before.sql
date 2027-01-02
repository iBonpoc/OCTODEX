-- T844 (#5594) on a database where messages came before this: the copies are kept, no lead was made of them (rule 15)
insert into public.companies (id, name) values ('c8440000-0000-4000-8000-000000000001', 'T844 upgrade co');
insert into public.lead_sources (id, company_id, name, kind) values ('c8440000-0000-4000-8000-0000000000a1', 'c8440000-0000-4000-8000-000000000001', 'Thumbtack (test)', 'marketplace');
insert into public.intake_endpoints (id, company_id, kind, token_hash, token_hint, source_id) values
  ('c8440000-0000-4000-8000-0000000000e1', 'c8440000-0000-4000-8000-000000000001', 'webhook', repeat('8', 63) || '4', '8444', 'c8440000-0000-4000-8000-0000000000a1');
select public.intake_submit('webhook', repeat('8', 63) || '4', 'e:tt:up-844', repeat('a', 64), null, '{"name":"Was Here","phone":"+13235558441","provider":"thumbtack","provider_ref":"up-844"}', '{}');
select public.intake_keep_original(repeat('8', 63) || '4', 'message', b) from unnest(array[
  '{"event":{"eventType":"MessageCreatedV4"},"data":{"negotiationID":"up-845","messageID":"1","from":"Business","text":"Hello","customer":{"displayName":"Old Q."}}}',
  '{"event":{"eventType":"MessageCreatedV4"},"data":{"negotiationID":"up-844","messageID":"2","from":"Customer","text":"By a known request"}}', 'not json']) b;
