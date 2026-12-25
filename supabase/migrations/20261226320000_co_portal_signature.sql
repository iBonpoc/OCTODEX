-- #5330: «Download signed PDF» of a change order on the client's page (/p/) — the signed copy the E-SIGN consent promises. The page
-- knew only THAT it is signed (#3797), the company's name and phone; an estimate's page has always given the client their own
-- signature, the company's letterhead and the address of the work. Now a SIGNED change order's page gives the same.
-- Rule 16: only additions; older builds do not read the new keys.
-- * app.client_letterhead(company), app.client_job_place(property) — new: the two lists, once. Moved word for word out of
--   app.portal_estimate_base (20261112150000), which now calls them: an estimate's answer stays the same to the letter. No costs,
--   no notes, no access notes or gate code, no contact of the property.
-- * public.portal_change_order — the body of 20261226260000 plus, only when approved WITH the client's signature: `signature`
--   (signer_name, signed_at, signature_svg, esign_consent), `property`, and the letterhead in `company`. By word, sent, declined —
--   no such keys; an ended link, a deleted change order, a cancelled or deleted job, a closed company answer before it, as they
--   did. This replaces #3797 «never the signature or the name». Never the IP, the device, who held the phone, the hash or an id.
-- Rule 18: the helpers — nobody's (called inside security definer); the two pages' grants stand, repeated here. Test: core_rls T803.

create function app.client_letterhead(p_company_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
      'name', coalesce(nullif(co.dba, ''), co.name), 'legal_name', co.legal_name, 'phone', co.phone, 'email', co.email,
      'website', co.website, 'license', co.license_number,
      'address', concat_ws(', ', co.address_line1, co.address_city, concat_ws(' ', co.address_state, co.address_zip)),
      'logo', co.brand ->> 'logo', 'color', co.brand ->> 'color',
      'timezone', co.timezone,
      'licenses', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'number', l.number, 'classes', l.classes) order by l.created_at)
                              from public.company_licenses l
                             where l.company_id = co.id and l.on_documents and l.deleted_at is null), '[]'::jsonb),
      'contacts', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'title', c.title, 'phone', c.phone, 'email', c.email)
                                             order by c.is_primary desc, c.position)
                              from public.company_contacts c
                             where c.company_id = co.id and c.on_documents and c.deleted_at is null), '[]'::jsonb))
    from public.companies co where co.id = p_company_id;
$$;
revoke all on function app.client_letterhead(uuid) from public, anon, authenticated;

create function app.client_job_place(p_property_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('address', p.address_line1, 'city', p.address_city, 'state', p.address_state, 'zip', p.address_zip)
    from public.properties p where p.id = p_property_id;
$$;
revoke all on function app.client_job_place(uuid) from public, anon, authenticated;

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
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'title', i.title, 'kind', i.kind,
                                                            'total', i.total_cents, 'paid', i.paid_cents, 'due_date', i.due_date)
                                           order by i.created_at)
                            from public.invoices i join public.jobs j on j.id = i.job_id
                           where j.estimate_id = e.id and i.status = 'sent' and i.deleted_at is null), '[]'::jsonb)
  );
end;
$$;
revoke all on function app.portal_estimate_base(text) from public, anon, authenticated;  -- only the public wrapper calls it

create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text; inv public.invoices; v_inv jsonb;
        v_note public.credit_notes; v_cn jsonb;
        v_job jsonb; v_was jsonb; v_sig jsonb;
begin
  if p_token is null or char_length(p_token) not between 20 and 128 then return null; end if;
  select * into t from app.change_order_of_token(p_token);
  if t.co_id is null then return null; end if;
  select * into co from public.change_orders where id = t.co_id;
  select * into c from public.companies where id = co.company_id;
  select * into j from public.jobs where id = co.job_id;
  -- the client's language (rule 7), as it was when this change order was answered, else first sent (#5062)
  v_lang := app.doc_language(co.company_id, (select cu.id from public.customers cu where cu.id = j.customer_id and cu.deleted_at is null), null,
                             coalesce(co.approved_at, co.declined_at, (select min(k.created_at) from app.change_order_tokens k where k.change_order_id = co.id)));
  if c.closed_at is not null then
    return jsonb_build_object('status', 'closed', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name)));
  end if;
  -- an ended link, a deleted change order, a cancelled or deleted job: nothing of the document (security-check п.4);
  -- a closed job: a change order still waiting for the client (sent) is no longer open to sign or decline (#3736)
  if t.revoked or co.deleted_at is not null or j.deleted_at is not null or j.status = 'cancelled'
     or (j.status = 'closed' and co.status = 'sent') then
    return jsonb_build_object('status', 'revoked', 'doc_language', v_lang, 'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
  end if;
  select e.number into v_est from public.estimates e where e.id = j.estimate_id;
  -- #3866 (spec 82 §14.3 Ф4, Ф5): the change order's own new invoice (not the final it grew) — what the page prints of it
  -- and, while it is owed, the estimate's live link where the client pays it (stripe_pay_open takes the estimate's token);
  -- a void, deleted or paid one — no link
  if co.status = 'approved' and co.billed_invoice_id is not null then
    select * into inv from public.invoices i
     where i.id = co.billed_invoice_id and i.company_id = co.company_id and i.kind = 'progress'
       and i.status = 'sent' and i.deleted_at is null;
    if inv.id is not null then
      v_inv := jsonb_build_object('title', inv.title, 'total_cents', inv.total_cents, 'due_date', inv.due_date,
                                  'paid', inv.paid_cents >= inv.total_cents,
                                  -- the estimate's page only while its own link is open (not deleted, not revoked or past
                                  -- «valid until»: stripe_pay_open checks the same) and it is this client's (security-check)
                                  'pay_token', case when inv.paid_cents < inv.total_cents
                                                     and exists (select 1 from public.estimates e
                                                                  where e.id = j.estimate_id and e.company_id = co.company_id
                                                                    and e.customer_id = j.customer_id and e.deleted_at is null
                                                                    and app.estimate_link_open(e))
                                                    then app.estimate_current_token(j.estimate_id) end);
    end if;
  end if;
  -- #3867 (spec 82 §15.7): the credit note of this change order — «Вам причитается $X», then what became of it: refunded,
  -- credited (to which invoices of this client), «в следующий счёт». Never a payment's details beyond its kind.
  if co.status = 'approved' then
    select * into v_note from public.credit_notes x where x.change_order_id = co.id and x.company_id = co.company_id;
    if v_note.id is not null then
      v_cn := jsonb_build_object('number', v_note.number, 'amount_cents', v_note.amount_cents, 'tax_cents', v_note.tax_cents,
                                 'refunded_cents', v_note.refunded_cents, 'applied_cents', v_note.applied_cents,
                                 -- #5161: of the refund — sent by Stripe; of the credit — to an invoice outside this job's sum; given back as money
                                 'refund_sent_cents', v_note.refund_sent_cents, 'applied_out_cents', app.credit_note_out_cents(v_note.id),
                                 'pay_back', v_note.pay_back,
                                 'remaining_cents', v_note.amount_cents - v_note.refunded_cents - v_note.applied_cents, 'auto_credit', v_note.auto_credit,
                                 'applied_to', coalesce((select jsonb_agg(distinct i.number) from public.credit_applications a
                                                           join public.invoices i on i.id = a.invoice_id
                                                          where a.credit_note_id = v_note.id and a.voided_at is null and i.number is not null), '[]'::jsonb));
    end if;
  end if;
  -- #5161: what became of the notes of the job's OTHER change orders — sums only, no number or id of a note
  select jsonb_build_object(
           'credit_notes_refunded_cents', coalesce(sum(n.refunded_cents), 0),
           'credit_notes_sent_cents', coalesce(sum(n.refund_sent_cents), 0),
           'credit_notes_applied_cents', coalesce(sum(n.applied_cents), 0),
           'credit_notes_applied_out_cents', coalesce(sum(app.credit_note_out_cents(n.id)), 0),
           -- «to the next invoice» is chosen for all of what is left
           'credit_notes_left_next', coalesce(bool_and(n.auto_credit) filter (where n.status = 'open'), false),
           -- … or to give all of it back as money
           'credit_notes_left_pay_back', coalesce(bool_and(n.pay_back) filter (where n.status = 'open'), false))
    into v_was
    from public.credit_notes n join public.change_orders x on x.id = n.change_order_id and x.company_id = n.company_id
   where x.job_id = j.id and n.company_id = co.company_id and x.id <> co.id and x.status = 'approved' and x.deleted_at is null;
  -- #4918 PR В (CA B&P §7159): the contract as this change order changes it — the job's contract today, its approved change
  -- orders, the contract's invoices (the payment schedule) and the credit notes of the earlier change orders. Amounts only:
  -- never a cost, a markup, a note of the office or an id; a draft invoice has no number yet (null).
  v_job := jsonb_build_object(
    'contract_total_cents', j.contract_total_cents,
    -- the company's day (as the approval counts «overdue»): the page never takes the browser's day
    'company_today', (now() at time zone coalesce(c.timezone, 'UTC'))::date,
    'this_seq', co.seq,
    'change_orders', coalesce((select jsonb_agg(jsonb_build_object('seq', x.seq, 'number', x.number, 'cents', x.amount_cents,
                                                                    'approved_at', x.approved_at) order by x.seq)
                                 from public.change_orders x
                                where x.job_id = j.id and x.company_id = co.company_id and x.status = 'approved' and x.deleted_at is null), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object(
                                   'number', case when i.status = 'sent' then nullif(i.number, '') end,
                                   'kind', i.kind, 'total_cents', i.total_cents, 'paid_cents', i.paid_cents,
                                   'credited_cents', i.credited_cents, 'due_date', i.due_date,
                                   'paid_at', case when i.paid_cents >= i.total_cents and i.total_cents > 0
                                                   then greatest(
                                                     (select max(p.received_at) from public.payments p
                                                       where p.invoice_id = i.id and p.company_id = i.company_id
                                                         and p.status in ('succeeded', 'partially_refunded', 'refunded') and p.deleted_at is null),
                                                     (select max(a.created_at) from public.credit_applications a
                                                       where a.invoice_id = i.id and a.company_id = i.company_id and a.voided_at is null)) end,
                                   'sent', i.status = 'sent',
                                   -- what is on its way (an ACH not settled yet): the page holds and credits by the sum
                                   'pending_cents', coalesce((select sum(p.amount_cents) from public.payments p
                                                               where p.invoice_id = i.id and p.company_id = i.company_id
                                                                 and p.status = 'pending' and p.deleted_at is null), 0))
                                 order by i.sent_at nulls last, i.created_at, i.id)
                            from public.invoices i
                           where i.job_id = j.id and i.company_id = co.company_id and i.kind in ('deposit', 'progress', 'final')
                             and i.status <> 'void' and i.deleted_at is null), '[]'::jsonb),
    -- the credit notes of the job's OTHER change orders (this one's own is credit_note above) — as the app's payWay counts
    'credit_notes_cents', coalesce((select sum(n.amount_cents) from public.credit_notes n
                                      join public.change_orders x on x.id = n.change_order_id and x.company_id = n.company_id
                                     where x.job_id = j.id and n.company_id = co.company_id and x.id <> co.id
                                       and x.status = 'approved' and x.deleted_at is null), 0),
    -- this change order's own invoice («a separate invoice INV-…»): its number while it stands (not void, not deleted)
    'billed_separately', co.status = 'approved' and exists (select 1 from public.invoices b
                               where b.id = co.billed_invoice_id and b.company_id = co.company_id and b.kind <> 'final'),
    'billed_invoice_number', (select nullif(b.number, '') from public.invoices b
                               where b.id = co.billed_invoice_id and b.company_id = co.company_id
                                 and b.status <> 'void' and b.deleted_at is null)) || v_was;
  -- #5330: the client's own signature — a list of four: never the IP, the device, the employee, the hash or an id. One signature
  -- (the approval takes no second one); were there two rows, the first — it is the one that made the document signed
  if co.status = 'approved' then
    select jsonb_build_object('signer_name', a.signer_name, 'signed_at', a.signed_at, 'signature_svg', a.signature_svg, 'esign_consent', a.esign_consent)
      into v_sig
      from public.change_order_approvals a
     where a.change_order_id = co.id and a.company_id = co.company_id and a.decision = 'approved' and a.signature_svg is not null
     order by a.signed_at, a.id limit 1;
  end if;
  return jsonb_build_object(
    'credit_note', v_cn,
    'status', co.status, 'number', co.number, 'reason', nullif(btrim(app.co_text_clean(co.reason, true)), ''),
    -- only what the page prints, by a list (never a cost, a markup or a note of the office, whatever the phone wrote)
    'lines', coalesce((select jsonb_agg((select coalesce(jsonb_object_agg(e.key, case
                                            -- #3785: a row saved before the checks (20261117950000, 960000) is printed clean
                                            when jsonb_typeof(e.value) = 'string' and e.key in ('name', 'unit')
                                              then to_jsonb(btrim(app.co_text_clean(e.value #>> '{}', false)))
                                            when jsonb_typeof(e.value) = 'string' and e.key = 'description'
                                              then to_jsonb(app.co_text_clean(e.value #>> '{}', true))
                                            else e.value end), '{}'::jsonb) from jsonb_each(l) e
                                          where e.key in ('id', 'name', 'description', 'quantity', 'unit', 'unitPriceCents', 'taxable'))
                                        order by n)
                         from jsonb_array_elements(case when jsonb_typeof(co.doc -> 'lines') = 'array' then co.doc -> 'lines' else '[]'::jsonb end)
                              with ordinality x(l, n)), '[]'::jsonb),
    'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents,
    'estimate_number', v_est, 'job_title', j.title, 'doc_language', v_lang,
    'approved_at', co.approved_at, 'declined_at', co.declined_at,
    -- how it was approved (manual — the office by word; on_site — at the job; portal — on this page) and whether the client
    -- has signed (on_site / portal, or a signature added after the office's «yes») (#3797)
    'approval_method', case when co.status = 'approved' then co.approval_method end,
    'signed', v_sig is not null,
    'invoice', v_inv,
    'job_total', v_job,
    'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone))
    -- #5330: what the signed copy prints more — only once signed (else no such keys): the signature, the company's letterhead and
    -- where the work is, as on an estimate's page
    || case when v_sig is null then '{}'::jsonb
            else jsonb_build_object('signature', v_sig, 'company', app.client_letterhead(c.id), 'property', app.client_job_place(j.property_id)) end;
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;
