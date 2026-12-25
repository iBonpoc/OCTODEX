-- #5384: the signed copy of an estimate says what was signed. Its lines, sums, Terms and signature never change, but the PDF took the
-- company's letterhead, the address, the client's name, the title and the language from today's cards: a new license or a new name
-- changed a copy signed long ago, and the old one was nowhere. The same as 20261226360000 did for a change order.
-- * estimate_approvals.signed_copy — written by the server in the moment of the CLIENT's signature (the page is of today until then), not when the company signs after it: number, title, the client's name, the letterhead, the place, the
--   language. By the trigger only; what an insert says is replaced. A refusal, the company's own signature — empty.
--   Signatures made before — empty, never guessed (spec 49 В4 stays with #1611).
--   As the cards are when the signature is written: one that waited in the queue, or a page opened before a card was changed, showed the
--   older head (the sum is checked at that moment, the head is not — #1611).
--   One statement reads all of it: a card being saved at that moment is in the copy whole or not at all.
--   Not kept: the people of the letterhead (the paper prints one phone — the company's, else the first contact's number), the client's phone and mail (a record nobody can change must not
--   hold them), the logo.
-- * portal_estimate: + `signed_copy` — a signed estimate by a live link; no kept value — no key. The rest of the page is of today, the logo
--   too: it is in `company`, not sent twice.
-- * app.tg_signed_copy (a change order's, 20261226360000) read the letterhead by one statement and the rest by another: a card saved between
--   them left a copy of two moments. Now one statement; what is kept is the same.
-- * public.sales_foreign_estimate_approvals: the new column is on its list of what is not given. The technician's reader names its columns.
-- * public.sales_change_order_signatures: + `paper` — of what is kept of the change order: the letterhead, the place, the job's title and the
--   language, so that the PDF of the deal's salesman is the office's. No sum, line, name, drawing. The logo is not there: the app has it.
-- Rule 16: one empty column, a trigger, four bodies replaced — the last ones plus the above; an older app reads the columns it names. The
-- reader is dropped and made anew: its answer has one more column. No sum, policy or function that signs is changed.
-- Rule 18: the trigger is nobody's; the grants stand, repeated here. Test: core_rls.sql T811; upgrade/20261226420000; lead_link_races.sh T811.

set lock_timeout = '5s';   -- a live table: rather fail and be run again than hold every signature behind a long read

alter table public.estimate_approvals add column signed_copy jsonb;

create function app.tg_estimate_signed_copy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.signed_copy := null;
  if new.decision <> 'approved' or new.party is distinct from 'customer' or new.esign_consent is not true or new.signature_svg is null then return new; end if;
  -- one statement — one moment of every card (the functions are stable: they read what this statement reads)
  select jsonb_build_object(
      'number', e.number, 'title', e.title,
      'customer_name', (select cu.display_name from public.customers cu where cu.id = e.customer_id),
      'company', (h.head - 'logo' - 'contacts') || jsonb_build_object('phone', coalesce(nullif(h.head ->> 'phone', ''),
                   (select x.p ->> 'phone' from jsonb_array_elements(h.head -> 'contacts') with ordinality x(p, n) where nullif(x.p ->> 'phone', '') is not null order by x.n limit 1))),
      'property', app.client_job_place(e.property_id),
      'doc_language', app.estimate_doc_language(e.id))
    into new.signed_copy
    from public.estimates e cross join lateral (select app.client_letterhead(e.company_id) as head offset 0) h
   where e.id = new.estimate_id and e.company_id = new.company_id;
  return new;
end;
$$;
revoke all on function app.tg_estimate_signed_copy() from public, anon, authenticated;
create trigger t06_signed_copy before insert on public.estimate_approvals for each row execute function app.tg_estimate_signed_copy();

-- ---- a change order's copy: the body of 20261226360000, read by one statement --------------------------------------------
create or replace function app.tg_signed_copy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.signed_copy := null;
  if new.decision <> 'approved' or new.esign_consent is not true or new.signature_svg is null then return new; end if;
  select jsonb_build_object(
      'number', co.number, 'reason', nullif(btrim(app.co_text_clean(co.reason, true)), ''),
      'lines', app.change_order_client_lines(co.doc), 'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents,
      'estimate_number', (select e.number from public.estimates e where e.id = j.estimate_id), 'job_title', j.title,
      'company', (h.head - 'logo' - 'contacts') || jsonb_build_object('phone', coalesce(nullif(h.head ->> 'phone', ''),
                   (select x.p ->> 'phone' from jsonb_array_elements(h.head -> 'contacts') with ordinality x(p, n) where nullif(x.p ->> 'phone', '') is not null order by x.n limit 1))),
      'property', app.client_job_place(j.property_id),
      -- as the page counts it (portal_change_order): the language of the document, …
      'doc_language', app.doc_language(co.company_id, (select cu.id from public.customers cu where cu.id = j.customer_id and cu.deleted_at is null), null, co.approved_at),
      -- … and the raw facts of the job's price; no invoice and no payment
      'job_total', jsonb_build_object('contract_total_cents', j.contract_total_cents, 'this_seq', co.seq,
        'change_orders', coalesce((select jsonb_agg(jsonb_build_object('seq', x.seq, 'number', x.number, 'cents', x.amount_cents, 'approved_at', x.approved_at) order by x.seq)
                                     from public.change_orders x
                                    where x.job_id = j.id and x.company_id = co.company_id and x.status = 'approved' and x.deleted_at is null), '[]'::jsonb)))
    into new.signed_copy
    from public.change_orders co join public.jobs j on j.id = co.job_id and j.company_id = co.company_id
         cross join lateral (select app.client_letterhead(co.company_id) as head offset 0) h   -- #5384: one statement — one moment
   where co.id = new.change_order_id and co.company_id = new.company_id;
  return new;
end;
$$;
revoke all on function app.tg_signed_copy() from public, anon, authenticated;

-- ---- the client's page: the body of 20261226380000 plus the last key ---------------------------------------------------
create or replace function app.portal_estimate_base(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  e   public.estimates;
  v   public.estimate_versions;
  co  public.companies;
  a   public.estimate_approvals;
  ca  public.estimate_approvals;
  dep_paid boolean;
begin
  select * into e from public.estimates where id = app.estimate_of_token(p_token) and deleted_at is null;
  if not found or p_token is null then
    return null;
  end if;
  select * into co from public.companies where id = e.company_id;
  -- 7а-3 (S22a): the company was closed by its owner — only its name; before «expired»/«declined» (they give the phone),
  -- before sent → viewed and the notification (nobody works there any more)
  if co.closed_at is not null then
    return jsonb_build_object('status', 'closed', 'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name)));
  end if;
  if not app.estimate_link_open(e) then
    -- past "valid until" (unsigned): only who to call, nothing of the estimate (E2b, plan audit 05.11).
    -- A revoked link has no token any more, so it never reaches here (the page says "link not valid").
    return jsonb_build_object('status', 'expired',
      'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name), 'phone', co.phone));
  end if;
  if e.status = 'declined' then
    -- the company declined (E2b, security-check 05.11): only what the page shows — who declined and who to call
    return jsonb_build_object('status', 'declined',
      'company', jsonb_build_object('name', coalesce(nullif(co.dba, ''), co.name), 'phone', co.phone));
  end if;
  select * into v from public.estimate_versions where id = coalesce(e.sent_version_id, e.current_version_id);
  select * into a from public.estimate_approvals where estimate_id = e.id and decision = 'approved' and party = 'customer' order by signed_at desc limit 1;
  select * into ca from public.estimate_approvals where estimate_id = e.id and decision = 'approved' and party = 'contractor' order by signed_at desc limit 1;
  select exists (
    select 1 from public.jobs j join public.invoices i on i.job_id = j.id
     where j.estimate_id = e.id and i.kind = 'deposit' and i.paid_cents > 0
  ) into dep_paid;

  -- first view by the client (not by an employee): sent → viewed, a notification to the contractor
  if e.status = 'sent' and not app.is_member(e.company_id) then
    update public.estimates set status = 'viewed', viewed_count = viewed_count + 1, last_viewed_at = now() where id = e.id;
    insert into public.notifications (company_id, kind, estimate_id, payload)
    select e.company_id, 'estimate.viewed', e.id,
           jsonb_build_object('customer', c.display_name, 'number', e.number)
      from public.customers c where c.id = e.customer_id;
    e.status := 'viewed';
  elsif e.status in ('viewed', 'awaiting_countersign', 'approved') and not app.is_member(e.company_id) then
    update public.estimates set viewed_count = viewed_count + 1, last_viewed_at = now() where id = e.id;
  end if;

  return jsonb_build_object(
    'number', e.number,
    'title', e.title,
    'status', e.status,
    'sent_at', v.sent_at,
    'valid_until', e.expires_at,
    'doc', app.client_doc(v.calc_inputs, v.locked_at is not null),  -- 20261106180000: never our costs
    -- #5330: one letterhead for every document of the client; the Terms are the estimate's own
    'company', app.client_letterhead(co.id) || jsonb_build_object('terms', co.estimate_settings ->> 'terms'),
    -- the client sees their own main phone and email on their document
    'customer', (select jsonb_build_object('name', cu.display_name, 'phone', pc.phone, 'email', pc.email)
                   from public.customers cu left join public.contacts pc on pc.id = cu.primary_contact_id and pc.deleted_at is null
                  where cu.id = e.customer_id),
    'property', app.client_job_place(e.property_id),
    'approval', case when a.id is null then null else jsonb_build_object(
                  'option_id', a.option_id, 'signer_name', a.signer_name, 'signed_at', a.signed_at,
                  'signature_svg', a.signature_svg, 'selection', a.selection - 'job_id' - 'invoice_id',
                  'channel', a.channel,
                  -- on site: the employee whose device the client signed on (signature record, security-check 05.11)
                  'device_user', (select u.full_name from public.users u where u.id = a.signer_user_id)) end,
    'countersign', case when ca.id is null then null else jsonb_build_object(
                  'signer_name', ca.signer_name, 'signer_title', ca.signer_title, 'his', ca.signer_his,
                  'signed_at', ca.signed_at, 'signature_svg', ca.signature_svg) end,
    'deposit_paid', dep_paid,
    -- #5205: the company's day — «overdue» is never counted by the browser's
    'company_today', (now() at time zone coalesce(co.timezone, 'America/Los_Angeles'))::date,
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'title', i.title, 'kind', i.kind,
                                                            'total', i.total_cents, 'paid', i.paid_cents, 'due_date', i.due_date)
                                           -- #5205: what came of it — only once the client signed, of a live job, and an invoice of this very client
                                           || case when e.status in ('awaiting_countersign', 'approved') and j.deleted_at is null
                                                        and i.company_id = e.company_id and j.company_id = e.company_id and i.customer_id = e.customer_id
                                                   then app.client_invoice_money(i) else '{}'::jsonb end
                                           order by i.created_at)
                            from public.invoices i join public.jobs j on j.id = i.job_id
                           where j.estimate_id = e.id and i.status = 'sent' and i.deleted_at is null), '[]'::jsonb)
  )
  -- #5384: the document's head as it was signed (no logo: today's is in «company») — only while that signature stands: an estimate opened again keeps
  -- the old row; none kept — no key
  || case when e.status in ('awaiting_countersign', 'approved') and a.signed_copy is not null
          then jsonb_build_object('signed_copy', a.signed_copy)
          else '{}'::jsonb end;
end;
$$;
revoke all on function app.portal_estimate_base(text) from public, anon, authenticated;  -- only the public wrapper calls it

-- ---- the salesmen's readers -------------------------------------------------------------------------------------------
create or replace function public.sales_foreign_estimate_approvals(p_company_id uuid)
returns table (id text, doc jsonb) language sql stable security definer set search_path = '' as $$
  select a.id::text, to_jsonb(a) - array['selection', 'signature_svg', 'document_hash', 'consent_version', 'consent_lang', 'consent_text', 'signed_copy']
    from public.estimate_approvals a
   where a.company_id = p_company_id and a.deleted_at is null
     and app.has_role(p_company_id, array['sales']) and app.sales_foreign_estimate(a.estimate_id)
   order by 1;
$$;
revoke all on function public.sales_foreign_estimate_approvals(uuid) from public, anon, authenticated;
grant execute on function public.sales_foreign_estimate_approvals(uuid) to authenticated;

drop function public.sales_change_order_signatures(uuid);
create function public.sales_change_order_signatures(p_company_id uuid)
returns table (id uuid, channel text, paper jsonb) language sql stable security definer set search_path = '' as $$
  with signed as materialized (
    select distinct on (a.change_order_id) a.change_order_id, a.channel, c.job_id,
           -- #5384: by a list; a signature made before the copy was kept — none
           case when a.signed_copy is not null then jsonb_build_object('company', a.signed_copy -> 'company', 'property', a.signed_copy -> 'property',
             'job_title', a.signed_copy -> 'job_title', 'doc_language', a.signed_copy -> 'doc_language') end as paper
      from public.change_order_approvals a
      join public.change_orders c on c.id = a.change_order_id and c.company_id = a.company_id and c.deleted_at is null
     where a.company_id = p_company_id and a.decision = 'approved' and a.channel in ('on_site', 'portal') and a.signature_svg is not null
       and (select app.has_role(p_company_id, array['sales']))
       and exists (select 1 from public.companies co where co.id = p_company_id and co.closed_at is null)
     order by a.change_order_id, a.signed_at, a.id
  ), his as materialized (
    select j.job_id from (select distinct s.job_id from signed s) j where app.change_order_sales_job(j.job_id)
  )
  select s.change_order_id, s.channel, s.paper from signed s join his h on h.job_id = s.job_id order by 1;
$$;
revoke all on function public.sales_change_order_signatures(uuid) from public, anon;
grant execute on function public.sales_change_order_signatures(uuid) to authenticated;
