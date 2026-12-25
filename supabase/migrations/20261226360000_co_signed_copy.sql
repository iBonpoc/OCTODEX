-- #5330: the signed copy of a change order says what was signed. «Download signed PDF» took the company's letterhead, the address and
-- the title of the job from today's cards: a new license or a new name changed a copy signed long ago, and the old one was nowhere
-- (these tables have no «was → now» journal). And the words of the E-SIGN consent, kept since 20261226330000, were not on the page.
-- * change_order_approvals.signed_copy — what the paper prints, written by the server in the moment of the client's signature: the
--   number, the reason, the client's lines, the sums, the estimate's number, the job's title, the letterhead, the place, the
--   language, and the job's price as this change order makes it (the contract and its approved change orders). Set by the trigger only; what an
--   insert says is replaced. By word, a refusal — empty. Signatures made before — empty, never guessed.
--   A signature that waited in the queue — as the cards are when it is written.
--   Not kept: the people of the letterhead (the paper prints one phone — the company's, else the first contact's; a record nobody can
--   change must not hold the name and the mail of somebody who left); the logo (heavy, not of the contract — today's is given) and the job's invoices and payments (the paper prints them
--   «as of today»; the signature itself changes them in the same transaction).
-- * public.portal_change_order: + `signed_copy` (with today's logo) and `signature.consent_text` — only once signed, by a live link; no
--   kept value — no key. The rest of the page is of today (the phone to call is the one that answers).
-- * app.change_order_client_lines(doc) — new: the page's list of a line's printed keys, moved word for word, and now by the rule of the
--   app's own copy (coShownLines): no hidden line, an optional one only when chosen. The sums do not move: a hidden line has no price,
--   an optional one not chosen is not counted (app.change_order_count).
-- Rule 16: one empty column, a trigger, two functions; one body replaced — that of 20261226320000 plus the above. No sum, policy or
-- function that signs is changed. The table stays the office's: neither a technician nor a salesman reads the copy.
-- Rule 18: the helper and the trigger — nobody's; the page's grants stand, repeated here. Test: core_rls.sql T807; upgrade/20261226360000.

set lock_timeout = '5s';   -- a live table: rather fail and be run again than hold every signature behind a long read

alter table public.change_order_approvals add column signed_copy jsonb;

-- only what the client's paper prints, by a list (never a cost, a markup or a note of the office, whatever the phone wrote)
create function app.change_order_client_lines(p_doc jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((select jsonb_agg((select coalesce(jsonb_object_agg(e.key, case
                                            -- #3785: a row saved before the checks (20261117950000, 960000) is printed clean
                                            when jsonb_typeof(e.value) = 'string' and e.key in ('name', 'unit')
                                              then to_jsonb(btrim(app.co_text_clean(e.value #>> '{}', false)))
                                            when jsonb_typeof(e.value) = 'string' and e.key = 'description'
                                              then to_jsonb(app.co_text_clean(e.value #>> '{}', true))
                                            else e.value end), '{}'::jsonb) from jsonb_each(l) e
                                          where e.key in ('id', 'name', 'description', 'quantity', 'unit', 'unitPriceCents', 'taxable'))
                                        order by n)
                         from jsonb_array_elements(case when jsonb_typeof(p_doc -> 'lines') = 'array' then p_doc -> 'lines' else '[]'::jsonb end)
                              with ordinality x(l, n)
                        -- the lines a client's copy prints (coShownLines in the app): not a hidden one, and an optional one only when chosen —
                        -- the very lines the total counts (app.change_order_count)
                        where l -> 'clientVisible' is distinct from 'false'::jsonb
                          and (l -> 'isOptional' is distinct from 'true'::jsonb or l -> 'selected' is not distinct from 'true'::jsonb)), '[]'::jsonb);
$$;
revoke all on function app.change_order_client_lines(jsonb) from public, anon, authenticated;

create function app.tg_signed_copy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_head jsonb := app.client_letterhead(new.company_id);
begin
  new.signed_copy := null;
  if new.decision <> 'approved' or new.esign_consent is not true or new.signature_svg is null then return new; end if;
  select jsonb_build_object(
      'number', co.number, 'reason', nullif(btrim(app.co_text_clean(co.reason, true)), ''),
      'lines', app.change_order_client_lines(co.doc), 'amount_cents', co.amount_cents, 'tax_cents', co.tax_cents,
      'estimate_number', (select e.number from public.estimates e where e.id = j.estimate_id), 'job_title', j.title,
      'company', (v_head - 'logo' - 'contacts') || jsonb_build_object('phone', coalesce(nullif(v_head ->> 'phone', ''),
                   (select x.p ->> 'phone' from jsonb_array_elements(v_head -> 'contacts') with ordinality x(p, n) where nullif(x.p ->> 'phone', '') is not null order by x.n limit 1))),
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
   where co.id = new.change_order_id and co.company_id = new.company_id;
  return new;
end;
$$;
revoke all on function app.tg_signed_copy() from public, anon, authenticated;
create trigger t06_signed_copy before insert on public.change_order_approvals for each row execute function app.tg_signed_copy();

create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text; inv public.invoices; v_inv jsonb;
        v_note public.credit_notes; v_cn jsonb;
        v_job jsonb; v_was jsonb; v_sig jsonb; v_copy jsonb;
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
  -- #5330: the client's own signature — a list of four, and the words of the consent when they were kept (T804): never the IP, the
  -- device, the employee, the hash, an id, the version or the language of the words. One signature
  -- (the approval takes no second one); were there two rows, the first — it is the one that made the document signed
  if co.status = 'approved' then
    select jsonb_build_object('signer_name', a.signer_name, 'signed_at', a.signed_at, 'signature_svg', a.signature_svg, 'esign_consent', a.esign_consent)
           || case when a.consent_text is null then '{}'::jsonb else jsonb_build_object('consent_text', a.consent_text) end,
           -- the logo is of today: it is not kept
           case when a.signed_copy is not null then jsonb_set(a.signed_copy, '{company,logo}', coalesce(to_jsonb(c.brand ->> 'logo'), 'null'::jsonb)) end
      into v_sig, v_copy
      from public.change_order_approvals a
     where a.change_order_id = co.id and a.company_id = co.company_id and a.decision = 'approved' and a.signature_svg is not null
     order by a.signed_at, a.id limit 1;
  end if;
  return jsonb_build_object(
    'credit_note', v_cn,
    'status', co.status, 'number', co.number, 'reason', nullif(btrim(app.co_text_clean(co.reason, true)), ''),
    'lines', app.change_order_client_lines(co.doc),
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
            else jsonb_build_object('signature', v_sig, 'company', app.client_letterhead(c.id), 'property', app.client_job_place(j.property_id)) end
    -- the document as it was signed; none — a signature made before it was kept
    || case when v_copy is null then '{}'::jsonb else jsonb_build_object('signed_copy', v_copy) end;
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;
