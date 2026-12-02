-- #3131 В3б («Экраны» №5): the new screen /change-order/[id] — its static segment joins the words a client error report keeps
-- as they are (any other segment becomes [id], so no id or name ever reaches the error log). The same list as
-- 20261117740000 plus 'change-order' (the guard apps/mobile/test/errorReport.test.ts compares it to the app's routes).
-- Rule 16: the same signature; rule 18: the same revoke (an app.* helper — nobody but the server's own functions).
-- Test: core_rls.sql T568.
create or replace function app.client_error_route_words()
returns text[] language sql immutable set search_path = '' as $$
  select array['+not-found', 'auth', 'callback', 'calls', 'catalog', 'change-order', 'checklist', 'checklists', 'client', 'clients',
               'company', 'delete-account', 'design-system', 'edit', 'estimate', 'estimates', 'expense', 'f', 'figures', 'files',
               'finance', 'help', 'import', 'imports', 'inbox', 'intake', 'invite', 'invoice', 'job', 'jobs', 'lead', 'leads',
               'legal', 'messages', 'module', 'modules', 'money', 'more', 'new', 'notifications', 'p', 'payments', 'plan',
               'profile', 'property', 'purchase-order', 'purchase-orders', 'receipt', 'reports', 'schedule', 'search', 'settings',
               'sign-in', 'signature', 'suppliers', 'tasks', 'team', 'templates', 'terms', 'today', 'trade', 'triage', 'visit',
               'visits', 'customer', 'customers', 'index']
$$;
revoke all on function app.client_error_route_words() from public, anon, authenticated;
