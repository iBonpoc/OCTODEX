-- #3867 wave 1 (spec 82 §15, decision of the founder #3855, 03.12.2026: «офис выбирает А или Б (через кредит-ноту)»):
-- the credit note — a change order that takes more than is left to bill and unpaid on the final is no longer refused
-- (change_order_below_billed); the rest becomes a credit note CN-NNNN that pays the job's unpaid invoices at once, and what
-- is left the office refunds (owner/admin, by the job's payments, any way) or credits to the client's invoices
-- (owner/admin/office), in parts and mixed. Paid invoices never change (§14.5).
--
-- Rule 16, step 1 only — additions: two tables, refunds.credit_note_id, invoices.credited_cents, 'credit_note' in the
-- numbering's kinds (the list only grows); every other function is create or replace with its
-- signature kept (old builds call the same doors). The old code change_order_below_billed stays — for a minus larger than
-- the whole job (the contract below 0).
-- Rule 18: the new public functions — revoke all from public, anon (and authenticated where only service_role calls);
-- the app's — grant execute to authenticated. The new tables: revoke all from anon, authenticated first, then select only.
--
-- * public.credit_notes, public.credit_applications (§15.5): read by the office side (app.is_staff — never a tech: sums);
--   written only by the functions below. credit_notes.refunded_cents / applied_cents are the sums of their rows
--   (app.credit_note_sync — the one writer): a refund on its way (pending) holds its part; a failed one gives it back.
-- * app.change_order_approve_as (the body of 20261118010000): (1) unbilled, (2) the final's unpaid part, (3) the rest R →
--   the credit note (tax in proportion), (3а) it pays the job's sent unpaid deposit / progress invoices, the oldest first;
--   the answer {…, credit_note_id, credit_cents} — the replay's too. The engine: approveChangeOrderCredit.
-- * app.tg_job_total_floor: a job without an estimate may go below what is billed by its credit notes only
--   (contract + Σ credit notes ≥ billed) — an invariant instead of a mark of the transaction (spec §15.5 «по метке»):
--   nobody but the approval makes a credit note, so nobody else lowers the floor.
-- * app.recalc_invoice_payment: paid = Σ (amount − refunded) + the refunds by a credit note that are counted (as
--   app.refund_counted) + Σ live credits; credited_cents = Σ live credits. A refund by a credit note never «opens» an invoice.
-- * public.credit_note_refund (not Stripe: a record, succeeded at once) / public.credit_note_stripe_refund_open (service_role,
--   for the Edge Function stripe-refund — wave 2 passes credit_note_id to it); app.refund_guard: a new refund of a payment of a
--   job with an open credit note outside its door — refund_credit_note_open (no double refund, §15.3 п.4).
-- * public.credit_note_apply, public.credit_note_auto, app.credit_autoapply (t44 on invoices: an invoice sent takes the
--   client's «credit the next» notes — the same job first, then the same address, then any; the oldest note first).
-- * a refund by a credit note failed (app.refund_unwind / stripe_refund_settle set it failed or canceled): t45 on refunds
--   gives its part back to the credit note (open again); refund_unwind
--   itself is not changed — the trigger sees every way a refund fails.
-- * an invoice voided with credits (tg_invoice_guard: a credit is not money; t43): the credits are voided, the credit note
--   is open again.
-- Tests: core_rls.sql T602–T616 (С19.a, С19.c–С19.m); upgrade/20261118020000_* (С19.i); engine creditNote.test.ts.

-- The office's notices (wave 3, spec 82 §15.7): credit_note.created (a credit waits for the choice), credit_note.applied
-- («credit the next» took it by itself), credit_note.refund_failed (a refund by it failed) — their icons and words are the
-- app's; «Требует внимания» reads the open credit notes themselves. The client's letter (email_outbox kind credit_note, in
-- the client's language; the sender П1b renders «Credit memo CN-…») — at each choice of the office (§11 at the end).

-- ---- 0. The kind of number (a shared list: only an addition) --------------------------------------------------------------------
alter table app.company_numbering drop constraint if exists company_numbering_doc_type_check;
alter table app.company_numbering add constraint company_numbering_doc_type_check
  check (doc_type in ('estimate', 'job', 'invoice', 'receipt', 'purchase_order', 'change_order', 'lead', 'customer', 'credit_note'));

-- ---- 1. The credit note and its credits ----------------------------------------------------------------------------
create table public.credit_notes (
  id               uuid primary key default public.uuid_generate_v7(),
  company_id       uuid not null references public.companies (id),
  customer_id      uuid not null,
  job_id           uuid not null,
  property_id      uuid,
  change_order_id  uuid not null unique,
  number           text not null,
  amount_cents     bigint not null check (amount_cents > 0),
  tax_cents        bigint not null default 0 check (tax_cents >= 0),
  refunded_cents   bigint not null default 0 check (refunded_cents >= 0),
  applied_cents    bigint not null default 0 check (applied_cents >= 0),
  auto_credit      boolean not null default false,
  status           text not null default 'open' check (status in ('open', 'closed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  row_version      bigint not null default 1,
  unique (company_id, id),
  unique (company_id, number),
  check (tax_cents <= amount_cents),
  check (refunded_cents + applied_cents <= amount_cents),
  check ((status = 'closed') = (refunded_cents + applied_cents = amount_cents)),
  foreign key (company_id, customer_id) references public.customers (company_id, id),
  foreign key (company_id, job_id) references public.jobs (company_id, id),
  foreign key (company_id, property_id) references public.properties (company_id, id),
  foreign key (company_id, change_order_id) references public.change_orders (company_id, id)
);
create index credit_notes_job_idx on public.credit_notes (company_id, job_id);            -- a new table
create index credit_notes_customer_idx on public.credit_notes (company_id, customer_id);  -- the FK and the client's open notes; a new table
create index credit_notes_change_order_idx on public.credit_notes (company_id, change_order_id);  -- the FK; a new table
create index credit_notes_property_idx on public.credit_notes (company_id, property_id) where property_id is not null;  -- a new table

create table public.credit_applications (
  id               uuid primary key default public.uuid_generate_v7(),
  company_id       uuid not null references public.companies (id),
  credit_note_id   uuid not null,
  invoice_id       uuid not null,
  amount_cents     bigint not null check (amount_cents > 0),
  created_at       timestamptz not null default now(),
  created_by       uuid references public.users (id),          -- null: by itself (the approval's step 3а, «credit the next»)
  voided_at        timestamptz,
  voided_by        uuid references public.users (id),
  unique (company_id, id),
  foreign key (company_id, credit_note_id) references public.credit_notes (company_id, id),
  foreign key (company_id, invoice_id) references public.invoices (company_id, id)
);
create index credit_applications_note_idx on public.credit_applications (company_id, credit_note_id);   -- the FK; a new table
create index credit_applications_invoice_idx on public.credit_applications (company_id, invoice_id);  -- the FK; a new table
create index credit_applications_created_by_idx on public.credit_applications (created_by) where created_by is not null;  -- a new table
create index credit_applications_voided_by_idx on public.credit_applications (voided_by) where voided_by is not null;  -- a new table

alter table public.credit_notes enable row level security;
alter table public.credit_notes force row level security;
alter table public.credit_applications enable row level security;
alter table public.credit_applications force row level security;
revoke all on public.credit_notes from public, anon, authenticated;
revoke all on public.credit_applications from public, anon, authenticated;
-- the office reads all; sales only of a job of their deal (as invoices_select, decision #2075 — security-check Б1); a tech
-- never sees the sums (§15.5); written by the functions only
create policy credit_notes_select on public.credit_notes for select to authenticated
  using (app.has_role(company_id, array['owner', 'admin', 'office'])
         or (app.has_role(company_id, array['sales'])
             and exists (select 1 from public.jobs j where j.id = credit_notes.job_id and j.company_id = credit_notes.company_id and j.estimate_id is not null
                                                     and app.sales_deal_estimate(j.estimate_id))));
create policy credit_applications_select on public.credit_applications for select to authenticated
  using (app.has_role(company_id, array['owner', 'admin', 'office'])
         or (app.has_role(company_id, array['sales']) and app.sales_deal_invoice(invoice_id)));
grant select on public.credit_notes, public.credit_applications to authenticated;

create trigger t11_company_id_immutable before update on public.credit_notes
  for each row execute function app.tg_company_id_immutable();
create trigger t11_company_id_immutable before update on public.credit_applications
  for each row execute function app.tg_company_id_immutable();
create trigger t90_audit after insert or update on public.credit_notes
  for each row execute function app.tg_audit();
create trigger t90_audit after insert or update on public.credit_applications
  for each row execute function app.tg_audit();

-- the refund that gives a credit note back; the credits of an invoice
alter table public.refunds add column credit_note_id uuid;
alter table public.refunds add constraint refunds_credit_note_fk
  foreign key (company_id, credit_note_id) references public.credit_notes (company_id, id);
-- rule16: small (refunds is a short table: a few rows a month per company; a new column, all null)
create index refunds_credit_note_idx on public.refunds (company_id, credit_note_id) where credit_note_id is not null;
grant select (credit_note_id) on public.refunds to authenticated;
alter table public.invoices add column credited_cents bigint not null default 0 check (credited_cents >= 0);

-- ---- 2. Steps (nobody calls them from outside) -------------------------------------------------------------------
-- the one writer of a credit note's sums: refunds on their way or done + live credits; open while anything is left
create or replace function app.credit_note_sync(p_cn uuid)
returns public.credit_notes language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; v_ref bigint; v_app bigint;
begin
  select coalesce(sum(r.amount_cents), 0) into v_ref from public.refunds r
   where r.credit_note_id = p_cn and r.status in ('pending', 'succeeded');
  select coalesce(sum(a.amount_cents), 0) into v_app from public.credit_applications a
   where a.credit_note_id = p_cn and a.voided_at is null;
  update public.credit_notes
     set refunded_cents = v_ref, applied_cents = v_app,
         status = case when amount_cents - v_ref - v_app > 0 then 'open' else 'closed' end,
         updated_at = now(), row_version = row_version + 1
   where id = p_cn and (refunded_cents, applied_cents) is distinct from (v_ref, v_app)
  returning * into n;
  if n.id is null then select * into n from public.credit_notes where id = p_cn; end if;
  return n;
end;
$$;
revoke all on function app.credit_note_sync(uuid) from public, anon, authenticated;

-- what an invoice still owes a credit: total − paid − what a payment on its way covers
create or replace function app.credit_invoice_owes(p_invoice uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select greatest(0, i.total_cents - i.paid_cents
                     - coalesce((select sum(p.amount_cents) from public.payments p where p.invoice_id = i.id and p.status = 'pending'), 0))
    from public.invoices i where i.id = p_invoice;
$$;
revoke all on function app.credit_invoice_owes(uuid) from public, anon, authenticated;

-- one credit: the row, the credit note's sums, the invoice's payment (its recalc mark)
create or replace function app.credit_apply_row(p_cn uuid, p_invoice uuid, p_amount bigint, p_by uuid)
returns public.credit_applications language plpgsql security definer set search_path = '' as $$
declare a public.credit_applications; v_mark text := current_setting('app.invoice_recalc', true);
begin
  insert into public.credit_applications (company_id, credit_note_id, invoice_id, amount_cents, created_by)
  select n.company_id, n.id, p_invoice, p_amount, p_by from public.credit_notes n where n.id = p_cn
  returning * into a;
  perform app.credit_note_sync(p_cn);
  perform app.recalc_invoice_payment(p_invoice);
  perform set_config('app.invoice_recalc', coalesce(v_mark, ''), true);   -- the caller's mark kept
  return a;
end;
$$;
revoke all on function app.credit_apply_row(uuid, uuid, bigint, uuid) from public, anon, authenticated;

-- the credit note of a change order in an answer of the approval (none — null, 0)
create or replace function app.credit_note_of_change_order(p_co uuid, p_sees boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('credit_note_id', n.id, 'credit_cents', n.amount_cents)
                     from public.credit_notes n where n.change_order_id = p_co and p_sees),
                  jsonb_build_object('credit_note_id', null, 'credit_cents', 0));
$$;
revoke all on function app.credit_note_of_change_order(uuid, boolean) from public, anon, authenticated;

-- the answer of a door: the credit note as the office sees it
create or replace function app.credit_note_json(n public.credit_notes)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'number', n.number, 'job_id', n.job_id, 'customer_id', n.customer_id,
                            'amount_cents', n.amount_cents, 'tax_cents', n.tax_cents, 'refunded_cents', n.refunded_cents,
                            'applied_cents', n.applied_cents, 'remaining_cents', n.amount_cents - n.refunded_cents - n.applied_cents,
                            'auto_credit', n.auto_credit, 'status', n.status);
$$;
revoke all on function app.credit_note_json(public.credit_notes) from public, anon, authenticated;

-- ---- 2а. A credit is no money: the invoice's guard (the body of 20261112090000; changes marked #3867) -------------
create or replace function app.tg_invoice_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_recalc boolean := coalesce(current_setting('app.invoice_recalc', true), '') = 'on'
                      and current_user not in ('authenticated', 'anon');
  v_merge boolean := false;
begin
  if tg_op = 'INSERT' then
    -- an invoice is never removed (t05), so never born removed: such a row would pass every check and come back later
    -- (security-check of #1203, finding 1)
    if new.deleted_at is not null then
      raise exception 'invoice cannot be created removed' using errcode = 'check_violation';
    end if;
    new.paid_cents := 0;
    new.credited_cents := 0;                               -- #3867: only the credit note's functions write it
    new.payment_status := 'unpaid';
    if new.status = 'void' then
      raise exception 'invoice cannot be created void' using errcode = 'check_violation';
    end if;
    return new;
  end if;

  -- the client merge (merge_customers): only customer_id B → A, only inside that function (S3d)
  if new.customer_id is distinct from old.customer_id and current_user not in ('authenticated', 'anon')
     and new.status is not distinct from old.status and new.deleted_at is not distinct from old.deleted_at then
    v_merge := app.merging_customer(old.customer_id, new.customer_id);
  end if;

  if not v_recalc then                    -- a direct change, not the recalc from payments
    new.paid_cents := old.paid_cents;
    new.credited_cents := old.credited_cents;              -- #3867: Σ live credits — the recalc's only
    new.payment_status := old.payment_status;
  end if;

  -- and never brought back from removed: the contract check and the tax split saw it as gone (finding 1)
  if old.deleted_at is not null and new.deleted_at is null then
    raise exception 'a removed invoice does not come back' using errcode = 'check_violation';
  end if;
  if old.status = 'void' and not v_merge then
    raise exception 'void invoice % is immutable', old.number using errcode = '42501';
  end if;
  -- what an invoice is (a deposit, the version it bills) is the office's to change, a draft too: sales made a draft progress
  -- invoice a «deposit» of the signed version and had it paid (security-check of #1061 С-1)
  if (new.kind is distinct from old.kind or new.source_estimate_version_id is distinct from old.source_estimate_version_id)
     and auth.uid() is not null and not app.has_role(new.company_id, array['owner', 'admin', 'office']) then
    raise exception 'only the office changes what an invoice is' using errcode = '42501';
  end if;

  if not v_recalc then
    if old.status <> 'draft' and (
         new.subtotal_cents is distinct from old.subtotal_cents
      or new.discount_cents is distinct from old.discount_cents
      or new.tax_cents      is distinct from old.tax_cents
      or new.total_cents    is distinct from old.total_cents
      or new.tax_enabled    is distinct from old.tax_enabled
      or new.tax_rate_id    is distinct from old.tax_rate_id
      or new.tax_rate_bps   is distinct from old.tax_rate_bps
      or new.tax_profile_id is distinct from old.tax_profile_id
      or new.tax_mode       is distinct from old.tax_mode
      or new.include_purchase_tax_in_cost is distinct from old.include_purchase_tax_in_cost
      or new.currency       is distinct from old.currency
      or (new.customer_id   is distinct from old.customer_id and not v_merge)
      or new.job_id         is distinct from old.job_id
      or new.kind           is distinct from old.kind
      or new.source_estimate_version_id is distinct from old.source_estimate_version_id
      or new.revision       is distinct from old.revision
      or (old.sent_at is not null and new.sent_at is distinct from old.sent_at)) then
      raise exception 'invoice % is sent: its amounts do not change (void it and issue a new one)', old.number
        using errcode = '42501';
    end if;
    if new.total_cents is distinct from old.total_cents and new.total_cents < old.paid_cents then
      raise exception 'invoice % total % is below what is paid %', old.number, new.total_cents, old.paid_cents
        using errcode = 'check_violation';
    end if;
  end if;

  if new.status = 'void' and old.status <> 'void' then
    if auth.uid() is not null and not app.has_role(new.company_id, array['owner', 'admin']) then
      raise exception 'only owner/admin can void an invoice' using errcode = '42501', hint = 'invoice_void_forbidden';
    end if;
    -- #3867: a credit is no money — an invoice paid only by a credit note is voided, the credit goes back to the
    -- credit note (t43_credit_void)
    if old.paid_cents - old.credited_cents <> 0
       -- a credit of the invoice's own job's credit note is the minus itself (step 3а: the job's bill went down): voiding
       -- the invoice would give the credit back as money the client never paid — refused, as a payment
       or exists (select 1 from public.credit_applications a join public.credit_notes n on n.id = a.credit_note_id
                   where a.invoice_id = old.id and a.voided_at is null and n.job_id = old.job_id)
       or exists (
         select 1 from public.payments p
         where p.invoice_id = old.id and p.status in ('pending', 'succeeded', 'partially_refunded')
           and p.amount_cents - p.refunded_cents > 0) then
      raise exception 'invoice % has payments; refund or move to credit before void', old.number
        using errcode = 'check_violation', hint = 'invoice_has_payments';
    end if;
    new.paid_cents := 0;
    new.credited_cents := 0;
    new.payment_status := 'unpaid';
    new.voided_at := coalesce(new.voided_at, now());
    new.voided_by := coalesce(auth.uid(), new.voided_by);
  end if;
  return new;
end;
$$;
revoke all on function app.tg_invoice_guard() from public, anon, authenticated;

-- ---- 3. What a contract has billed (create or replace of 20261112235500's): net of its credit notes --------------------
-- #3867: a credit note bills the job back. Every reader of app.job_contract_billed counts it so: the floor of a job without
-- an estimate (tg_job_total_floor — contract + Σ credit notes ≥ billed: only the approval makes a credit note, so inside it
-- the job's sum goes below the invoices by exactly that note, nobody else may; С19.l) and what a visit bills of the rest
-- (record_visit_payment). The same signature, security invoker as before (only definer functions call it).
create or replace function app.job_contract_billed(p_company uuid, p_job uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select (coalesce((select sum(i.total_cents) from public.invoices i
                     where i.company_id = p_company and i.job_id = p_job and i.kind in ('deposit', 'progress', 'final')
                       and i.status = 'sent' and i.deleted_at is null), 0)
          - coalesce((select sum(n.amount_cents) from public.credit_notes n
                       where n.company_id = p_company and n.job_id = p_job), 0))::bigint
$$;
revoke all on function app.job_contract_billed(uuid, uuid) from public, anon, authenticated;

-- ---- 3а. The contract's invoices (create or replace of 20261118000000's): the credit notes count as billed back ---------
-- A plus after a credit note (a new invoice of it, a draft final grown) is checked against what is billed − the credit
-- notes; a final after a credit note that took the job below what is billed is still refused (С19.l).
create or replace function app.invoice_tax_split(p_company uuid, p_job uuid, p_invoice uuid, p_total bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare j public.jobs; v_inv bigint; v_tax bigint; v_ctax bigint; v_left bigint; v_share bigint; v_before boolean;
        v_bcontract bigint; v_btax bigint;
begin
  -- the office side of the company; a tech only on a job of his (a visit of his — as invoices_select lets him read it):
  -- another job's contract, tax and billed sum are not his to learn (security-check of #1197)
  if auth.uid() is not null and not (app.has_role(p_company, array['owner', 'admin', 'office', 'sales'])
                                     or (app.has_role(p_company, array['tech']) and app.is_job_assignee(p_job))) then
    return null;
  end if;
  if p_job is null or not (p_total > 0) then return null; end if;
  select * into j from public.jobs where id = p_job and company_id = p_company for no key update;
  -- a job with no contract amount: nothing to check against, nothing to split
  if j.id is null or j.contract_total_cents is null then return null; end if;
  v_ctax := case when j.contract_total_cents > 0 then app.job_contract_tax(j.id) else 0 end;
  -- #3851: «issued before the split» is told by the estimate itself — the contract and its tax without the approved change
  -- orders. An estimate without tax had invoices of tax 0 rightly; a change order's tax is never their missing share
  v_bcontract := j.contract_total_cents - coalesce(j.co_total_cents, 0);
  v_btax := greatest(0, v_ctax - coalesce(j.co_tax_cents, 0));
  select coalesce(sum(i.total_cents), 0), coalesce(sum(i.tax_cents), 0),
         coalesce(bool_or(i.tax_cents = 0 and v_btax > 0 and v_bcontract > 0
                          and floor(i.total_cents::numeric * v_btax / nullif(v_bcontract, 0) + 0.5) > 0), false)
    into v_inv, v_tax, v_before
    from public.invoices i
   where i.company_id = p_company and i.job_id = p_job and i.kind in ('deposit', 'progress', 'final')
     and i.status = 'sent' and i.deleted_at is null and i.id <> p_invoice;
  -- #3867: a credit note bills the job back (its sum and its tax): the contract went below what is billed by exactly it
  select v_inv - coalesce(sum(n.amount_cents), 0), v_tax - coalesce(sum(n.tax_cents), 0) into v_inv, v_tax
    from public.credit_notes n where n.company_id = p_company and n.job_id = p_job;
  -- В1-4б: never more than the contract (X-03). No amounts in the text: whoever tried reads it
  if v_inv + p_total > j.contract_total_cents then
    raise exception 'the job''s invoices would be more than its contract' using errcode = 'check_violation', hint = 'invoice_over_contract';
  end if;
  if not (j.contract_total_cents > 0) then return 0; end if;
  v_left := greatest(0, v_ctax - v_tax);
  -- the invoice that bills the rest takes the rest of the tax — unless an invoice issued before the split (no tax although
  -- its share is not 0) is among them: then each takes its own share (director's decision 12.11, З4; engine the same)
  if v_inv + p_total >= j.contract_total_cents and not v_before then
    v_share := v_left;
  else
    v_share := floor(p_total::numeric * v_ctax / j.contract_total_cents + 0.5)::bigint;
  end if;
  return greatest(0, least(v_share, v_left, p_total));
end;
$$;
revoke all on function app.invoice_tax_split(uuid, uuid, uuid, bigint) from public, anon;
-- the trigger runs as the person who writes the invoice (security invoker): they call this one
grant execute on function app.invoice_tax_split(uuid, uuid, uuid, bigint) to authenticated;

-- ---- 4. The invoice's payment (create or replace of 20261109150000's) ----------------------------------------------
-- #3867: a refund by a credit note gives back money the job no longer earns — the invoice stays paid: its part (counted as
-- app.refund_counted, never more than the payment's refunded_cents) is added back; a live credit pays like a payment.
create or replace function app.recalc_invoice_payment(p_invoice_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_paid      bigint;
  v_refunded  boolean;
  v_credited  bigint;
  v_status    text;
begin
  if p_invoice_id is null then return; end if;
  select coalesce(sum(p.amount_cents - p.refunded_cents
                      + least(p.refunded_cents,
                              coalesce((select sum(r.amount_cents) from public.refunds r
                                         where r.payment_id = p.id and r.credit_note_id is not null
                                           and (r.status = 'succeeded' or (r.status = 'pending' and r.stripe_refund_id is not null))), 0)))
                  filter (where p.status in ('succeeded', 'partially_refunded', 'refunded')), 0),
         coalesce(bool_or(p.refunded_cents > 0), false)
    into v_paid, v_refunded
    from public.payments p where p.invoice_id = p_invoice_id;
  select coalesce(sum(a.amount_cents), 0) into v_credited
    from public.credit_applications a where a.invoice_id = p_invoice_id and a.voided_at is null;
  v_paid := v_paid + v_credited;

  perform set_config('app.invoice_recalc', 'on', true);
  begin
    select case
             when v_paid > 0 and v_paid >= i.total_cents then 'paid'
             when v_paid > 0 then 'partially_paid'
             when v_refunded then 'refunded'
             else 'unpaid' end
      into v_status
      from public.invoices i where i.id = p_invoice_id;
    update public.invoices i
       set paid_cents = v_paid, payment_status = v_status, credited_cents = v_credited
     where i.id = p_invoice_id
       and i.status <> 'void'                                  -- 20д debts: a voided invoice is never written
       and (i.paid_cents, i.payment_status, i.credited_cents) is distinct from (v_paid, v_status, v_credited);
  exception when others then
    perform set_config('app.invoice_recalc', '', true);   -- a caught error must not leave the mark on
    raise;
  end;
  perform set_config('app.invoice_recalc', '', true);
end;
$$;
revoke all on function app.recalc_invoice_payment(uuid) from public, anon, authenticated;

-- ---- 5. Refund doors: no ordinary refund past an open credit note (create or replace of 20261109050000's) -----------
-- A new refund (p_amount given: refund_record, the limit step of stripe_refund_open) of a payment of a job that has an open
-- credit note is refused — refund_credit_note_open — unless it is that job's credit note's own door (its mark): the money
-- would go back twice (§15.3 п.4, С19.j). A resumed Stripe refund (p_amount null) is as before.
create or replace function app.refund_guard(p_user uuid, p_payment_id uuid, p_amount bigint, p_kind text, p_reason text, p_key text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare p public.payments; v_job uuid;
begin
  if p_key is null or p_key !~ '^[A-Za-z0-9:_-]{8,100}$' then
    raise exception 'bad key' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('rescission', 'cancellation', 'goodwill', 'other') then
    raise exception 'bad reason' using errcode = '22023';
  end if;
  if char_length(p_reason) > 500 then
    raise exception 'reason too long' using errcode = '22023';
  end if;
  select * into p from public.payments where id = p_payment_id for update;
  if p.id is null or not app.refund_role_ok(p_user, p.company_id) then
    raise exception 'only owner/admin can refund' using errcode = '42501';   -- no such payment looks the same: nothing to learn
  end if;
  if exists (select 1 from public.companies c where c.id = p.company_id and c.closed_at is not null) then
    raise exception 'the company is closed' using errcode = '42501';
  end if;
  if p.status not in ('succeeded', 'partially_refunded') then
    raise exception 'refund_not_refundable' using errcode = 'check_violation';
  end if;
  if p.dispute_status in ('open', 'lost') then
    raise exception 'refund_disputed' using errcode = 'check_violation';   -- Stripe refuses it too (charge_disputed)
  end if;
  if p_amount is not null and (p_amount <= 0 or p_amount > app.refund_available(p.id)) then
    raise exception 'refund_above_available' using errcode = 'check_violation';
  end if;
  if p_amount is not null then
    select i.job_id into v_job from public.invoices i where i.id = p.invoice_id;
    if v_job is not null
       and exists (select 1 from public.credit_notes n where n.company_id = p.company_id and n.job_id = v_job and n.status = 'open')
       -- only while the job is overpaid — while the note itself can give the money back (credit_refund_check); not overpaid
       -- (a plus after it, a deposit only) — the note gives nothing, an ordinary refund is not held (code review К1 Б1)
       and (select coalesce(sum(x.amount_cents - x.refunded_cents), 0)
              from public.payments x join public.invoices i on i.id = x.invoice_id
             where i.company_id = p.company_id and i.job_id = v_job and x.status in ('succeeded', 'partially_refunded', 'refunded'))
           > coalesce((select j.contract_total_cents from public.jobs j where j.id = v_job), 0)
       and not exists (select 1 from public.credit_notes n
                        where n.id::text = coalesce(nullif(current_setting('app.credit_note_refund', true), ''), '-')
                          and n.company_id = p.company_id and n.job_id = v_job) then
      raise exception 'refund_credit_note_open' using errcode = 'check_violation',
        hint = (select 'refund_credit_note_open:' || n.number from public.credit_notes n
                 where n.company_id = p.company_id and n.job_id = v_job and n.status = 'open' order by n.created_at limit 1);
    end if;
  end if;
  return p;
end;
$$;
revoke all on function app.refund_guard(uuid, uuid, bigint, text, text, text) from public, anon, authenticated;

-- the checks of a refund by a credit note (both doors): the credit note locked, open, of the company; the payment of its
-- job; never more than what is left of it, what the payment can give back, what the job received net
create or replace function app.credit_refund_check(p_user uuid, p_cn uuid, p_payment uuid, p_amount bigint)
returns public.credit_notes language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; p public.payments; v_job uuid; v_net bigint;
begin
  -- one order of locks everywhere: the payment, its invoice, then the credit note (as a payment's own triggers and the
  -- credits: invoice → credit note) — no deadlock between a refund and a credit of the same moment
  select * into n from public.credit_notes where id = p_cn;
  if n.id is null or not app.refund_role_ok(p_user, n.company_id) then
    raise exception 'only owner/admin can refund' using errcode = '42501';
  end if;
  perform 1 from public.payments x where x.id = p_payment and x.company_id = n.company_id for update;
  perform 1 from public.invoices i where i.id = (select x.invoice_id from public.payments x where x.id = p_payment and x.company_id = n.company_id)
     for update;
  select * into n from public.credit_notes where id = p_cn for update;
  if n.id is null or not app.refund_role_ok(p_user, n.company_id) then
    raise exception 'only owner/admin can refund' using errcode = '42501';
  end if;
  select * into p from public.payments where id = p_payment;
  select i.job_id into v_job from public.invoices i where i.id = p.invoice_id and i.company_id = n.company_id;
  if p.id is null or p.company_id <> n.company_id or v_job is distinct from n.job_id then
    raise exception 'credit_note_other_job' using errcode = 'check_violation';
  end if;
  if n.status <> 'open' then
    raise exception 'credit_note_closed' using errcode = 'check_violation';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > n.amount_cents - n.refunded_cents - n.applied_cents then
    raise exception 'credit_note_above_remaining' using errcode = 'check_violation';
  end if;
  select coalesce(sum(x.amount_cents - x.refunded_cents), 0) into v_net
    from public.payments x join public.invoices i on i.id = x.invoice_id
   where i.company_id = n.company_id and i.job_id = n.job_id and x.status in ('succeeded', 'partially_refunded', 'refunded');
  -- never more than the job's overpayment: what it received net above its sum now (a payment on its way that failed, a
  -- credit note that is not yet money — security-check Ж-а)
  if p_amount > v_net or p_amount > v_net - coalesce((select j.contract_total_cents from public.jobs j where j.id = n.job_id), 0) then
    raise exception 'refund_above_available' using errcode = 'check_violation';
  end if;
  return n;
end;
$$;
revoke all on function app.credit_refund_check(uuid, uuid, uuid, bigint) from public, anon, authenticated;

-- the tax of a refund by a credit note: its share of the note's tax counted on the sum refunded so far, less what the
-- earlier refunds took — so the refunds' taxes add up to the note's tax, never off by a cent of rounding (half up)
create or replace function app.credit_refund_tax(p_cn uuid, p_amount bigint)
returns bigint language sql stable security definer set search_path = '' as $$
  select greatest(0, least(p_amount,
           floor((x.done + p_amount)::numeric * n.tax_cents / n.amount_cents + 0.5)::bigint - x.tax_done))
    from public.credit_notes n,
         lateral (select coalesce(sum(r.amount_cents), 0) as done, coalesce(sum(r.tax_cents), 0) as tax_done
                    from public.refunds r where r.credit_note_id = n.id and r.status in ('pending', 'succeeded')) x
   where n.id = p_cn;
$$;
revoke all on function app.credit_refund_tax(uuid, bigint) from public, anon, authenticated;

-- ---- 6. The office's doors ---------------------------------------------------------------------------------------
-- «Вернуть» by cash, check, Zelle, financing, other, a card of the contractor's own terminal: a record, succeeded at once.
-- Owner/admin (as every refund, spec 35 §4в). The tax of the refund — the credit note's, in proportion. A Stripe payment —
-- refund_through_stripe (the Edge Function stripe-refund → credit_note_stripe_refund_open). The same key — the same refund.
create or replace function public.credit_note_refund(p_credit_note_id uuid, p_payment_id uuid, p_amount_cents bigint,
                                                     p_reason text, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  n      public.credit_notes;
  p      public.payments;
  r      public.refunds;
  v_tax  bigint;
begin
  r := app.refund_by_key(v_user, p_payment_id, p_key);
  if r.id is not null then
    -- the same refund again — still only to an owner/admin of the company (security-check М1), of this credit note
    if not app.refund_role_ok(v_user, r.company_id) then raise exception 'only owner/admin can refund' using errcode = '42501'; end if;
    if r.credit_note_id is distinct from p_credit_note_id then raise exception 'key used' using errcode = '23505'; end if;
    return app.refund_json(r) || jsonb_build_object('credit_note', app.credit_note_json((select x from public.credit_notes x where x.id = r.credit_note_id)));
  end if;
  n := app.credit_refund_check(v_user, p_credit_note_id, p_payment_id, p_amount_cents);
  perform set_config('app.credit_note_refund', n.id::text, true);
  p := app.refund_guard(v_user, p_payment_id, p_amount_cents, 'other', p_reason, p_key);
  perform set_config('app.credit_note_refund', '', true);
  r := app.refund_by_key(v_user, p_payment_id, p_key);   -- a double tap that waited for the lock: the same refund
  if r.id is not null then
    if r.credit_note_id is distinct from n.id then raise exception 'key used' using errcode = '23505'; end if;
    return app.refund_json(r) || jsonb_build_object('credit_note', app.credit_note_json(n));
  end if;
  if app.refund_is_stripe(p) then
    raise exception 'refund_through_stripe' using errcode = 'check_violation';
  end if;
  v_tax := app.credit_refund_tax(n.id, p_amount_cents);
  insert into public.refunds (company_id, payment_id, amount_cents, reason_kind, reason, status, idempotency_key, created_by,
                              method, tax_cents, net_cents, credit_note_id)
  values (p.company_id, p.id, p_amount_cents, 'other', nullif(btrim(p_reason), ''), 'succeeded', app.refund_key(p.company_id, p_key),
          v_user, p.method, v_tax, p_amount_cents - v_tax, n.id)
  returning * into r;
  -- as the person: tg_payment_guard checks owner/admin once more; the invoice is recalculated by the payment's trigger —
  -- and stays paid (recalc_invoice_payment adds a credit note's refund back)
  update public.payments
     set refunded_cents = p.refunded_cents + p_amount_cents,
         status = case when p.refunded_cents + p_amount_cents >= p.amount_cents then 'refunded' else 'partially_refunded' end
   where id = p.id;
  n := app.credit_note_sync(n.id);
  perform app.credit_note_mail(n.id, v_user);
  return app.refund_json(r) || jsonb_build_object('credit_note', app.credit_note_json(n));
end;
$$;
revoke all on function public.credit_note_refund(uuid, uuid, bigint, text, text) from public, anon;
grant execute on function public.credit_note_refund(uuid, uuid, bigint, text, text) to authenticated;

-- «Вернуть» on the card / ACH: the Edge Function stripe-refund (service_role, the person's id checked as every refund) —
-- stripe_refund_open as it is, the row tied to the credit note; its pending part is held by the credit note at once
create or replace function public.credit_note_stripe_refund_open(p_user_id uuid, p_credit_note_id uuid, p_payment_id uuid,
                                                                 p_amount_cents bigint, p_reason text, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n      public.credit_notes;
  r      public.refunds;
  v_out  jsonb;
  v_new  boolean;
begin
  r := app.refund_by_key(p_user_id, p_payment_id, p_key);
  v_new := r.id is null;   -- a replay of the same key (a double tap, the Edge's retry) writes no second letter (security-check Ж1)
  if r.id is not null then
    if r.credit_note_id is distinct from p_credit_note_id then raise exception 'key used' using errcode = '23505'; end if;
  else
    n := app.credit_refund_check(p_user_id, p_credit_note_id, p_payment_id, p_amount_cents);
  end if;
  perform set_config('app.credit_note_refund', p_credit_note_id::text, true);
  v_out := public.stripe_refund_open(p_user_id, p_payment_id, p_amount_cents, 'other', p_reason, p_key);
  perform set_config('app.credit_note_refund', '', true);
  select * into n from public.credit_notes where id = p_credit_note_id;
  update public.refunds
     set credit_note_id = n.id,
         tax_cents = app.credit_refund_tax(n.id, amount_cents),
         net_cents = amount_cents - app.credit_refund_tax(n.id, amount_cents)
   where id = (v_out ->> 'id')::uuid and credit_note_id is null;
  -- the key's refund is this credit note's (another note's or an ordinary one with the same key — refused, security-check М2)
  if (select x.credit_note_id from public.refunds x where x.id = (v_out ->> 'id')::uuid) is distinct from n.id then
    raise exception 'key used' using errcode = '23505';
  end if;
  -- the answer tells the tax the row keeps now — the credit note's, not the payment's (review К1 п.5)
  v_out := v_out || (select jsonb_build_object('tax_cents', x.tax_cents, 'net_cents', x.net_cents)
                       from public.refunds x where x.id = (v_out ->> 'id')::uuid);
  n := app.credit_note_sync(n.id);
  if v_new then perform app.credit_note_mail(n.id, p_user_id); end if;
  return v_out || jsonb_build_object('credit_note', app.credit_note_json(n));
end;
$$;
revoke all on function public.credit_note_stripe_refund_open(uuid, uuid, uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.credit_note_stripe_refund_open(uuid, uuid, uuid, bigint, text, text) to service_role;

-- «Зачесть»: a sent invoice of the same client, not void, in parts; owner/admin/office (§15.4). The invoice locked first
-- (as every payment), then the credit note.
create or replace function public.credit_note_apply(p_credit_note_id uuid, p_invoice_id uuid, p_amount_cents bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  n      public.credit_notes;
  i      public.invoices;
begin
  select * into n from public.credit_notes where id = p_credit_note_id;
  if n.id is null or v_user is null or not app.has_role(n.company_id, array['owner', 'admin', 'office'])
     or exists (select 1 from public.companies c where c.id = n.company_id and c.closed_at is not null) then
    raise exception 'credit note: no such credit note' using errcode = '42501';
  end if;
  select * into i from public.invoices where id = p_invoice_id and company_id = n.company_id for update;
  select * into n from public.credit_notes where id = p_credit_note_id for update;
  if i.id is null or i.customer_id <> n.customer_id then
    raise exception 'credit_note_other_client' using errcode = 'check_violation';
  end if;
  if i.status <> 'sent' or i.deleted_at is not null then
    raise exception 'credit_note_invoice_not_open' using errcode = 'check_violation';
  end if;
  if n.status <> 'open' then
    raise exception 'credit_note_closed' using errcode = 'check_violation';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0
     or p_amount_cents > least(n.amount_cents - n.refunded_cents - n.applied_cents, app.credit_invoice_owes(i.id)) then
    raise exception 'credit_note_above_remaining' using errcode = 'check_violation';
  end if;
  perform app.credit_apply_row(n.id, i.id, p_amount_cents, v_user);
  perform app.credit_note_mail(n.id, v_user);
  select * into n from public.credit_notes where id = n.id;
  return jsonb_build_object('invoice_id', i.id, 'applied_cents', p_amount_cents, 'credit_note', app.credit_note_json(n));
end;
$$;
revoke all on function public.credit_note_apply(uuid, uuid, bigint) from public, anon;
grant execute on function public.credit_note_apply(uuid, uuid, bigint) to authenticated;

-- the client's open sent invoices take a credit note by themselves: the same job first, then the same address, then any;
-- the oldest first (the engine's autoApplyOrder). Its own locks: the invoice, then the credit note.
create or replace function app.credit_note_autoapply(p_cn uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; r record; v_take bigint; v_sum bigint := 0;
begin
  -- the candidates locked first (invoice → credit note, one order everywhere)
  perform 1 from public.invoices i
   where (i.company_id, i.customer_id) = (select x.company_id, x.customer_id from public.credit_notes x where x.id = p_cn)
     and i.status = 'sent' and i.deleted_at is null and i.paid_cents < i.total_cents
   order by i.id for update;
  for r in select i.id
             from public.invoices i left join public.jobs j on j.id = i.job_id
            where (i.company_id, i.customer_id) = (select x.company_id, x.customer_id from public.credit_notes x where x.id = p_cn)
              and i.status = 'sent' and i.deleted_at is null and i.paid_cents < i.total_cents
            order by case when i.job_id = (select x.job_id from public.credit_notes x where x.id = p_cn) then 0
                          when j.property_id = (select x.property_id from public.credit_notes x where x.id = p_cn) then 1
                          else 2 end, i.created_at, i.id loop
    perform 1 from public.invoices where id = r.id for update;
    select * into n from public.credit_notes where id = p_cn for update;
    exit when n.status <> 'open';
    v_take := least(n.amount_cents - n.refunded_cents - n.applied_cents, app.credit_invoice_owes(r.id));
    if v_take > 0 then
      perform app.credit_apply_row(n.id, r.id, v_take, null);
      v_sum := v_sum + v_take;
    end if;
  end loop;
  return v_sum;
end;
$$;
revoke all on function app.credit_note_autoapply(uuid) from public, anon, authenticated;

-- «Зачесть в следующий счёт»: on — the client's open invoices take it now, the next sent ones by themselves (t44); off —
-- it waits again. Owner/admin/office.
create or replace function public.credit_note_auto(p_credit_note_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  n      public.credit_notes;
  v_sum  bigint := 0;
begin
  select * into n from public.credit_notes where id = p_credit_note_id;
  if n.id is null or v_user is null or not app.has_role(n.company_id, array['owner', 'admin', 'office'])
     or exists (select 1 from public.companies c where c.id = n.company_id and c.closed_at is not null) then
    raise exception 'credit note: no such credit note' using errcode = '42501';
  end if;
  if p_on is null then raise exception 'credit note: on or off' using errcode = '22023'; end if;
  if p_on and n.status <> 'open' then
    raise exception 'credit_note_closed' using errcode = 'check_violation';
  end if;
  -- the credits first (they lock the invoices, then the note), the switch after
  if p_on then v_sum := app.credit_note_autoapply(n.id); end if;
  update public.credit_notes set auto_credit = p_on, updated_at = now(), row_version = row_version + 1
   where id = n.id and auto_credit is distinct from p_on;
  -- the client: «Будет зачтено в следующий счёт» (or what it took now) — once: a second «on» that changed nothing writes none
  -- (security-check Ж1)
  if p_on and (found or v_sum > 0) then perform app.credit_note_mail(n.id, v_user); end if;
  select * into n from public.credit_notes where id = n.id;
  return jsonb_build_object('applied_cents', v_sum, 'credit_note', app.credit_note_json(n));
end;
$$;
revoke all on function public.credit_note_auto(uuid, boolean) from public, anon;
grant execute on function public.credit_note_auto(uuid, boolean) to authenticated;

-- ---- 6а. Money before a credit (create or replace of 20261112120000's) -----------------------------------------------
-- A credit never takes the place of money: a payment above the invoice's balance because a credit note paid part of it (the
-- next invoice sent took a «credit the next» note — the visit's final, an offline send and pay; a card payment on its way
-- while the office credited) voids the invoice's credits, the newest first, as much as the payment needs; each credit note
-- is open again with that sum (to refund or credit elsewhere). A payment above the money alone is refused as before.
create or replace function app.tg_payment_not_above_balance()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_total bigint; v_paid bigint; v_credited bigint; v_need bigint; v_mark text; r record;
begin
  if new.invoice_id is null or new.status not in ('pending', 'succeeded') then
    return new;
  end if;
  -- only someone who may read this invoice (as invoices_select): the office side of the company; a tech only on a job of
  -- his (record_visit_payment pays for him there). Anyone else — another company, a tech of another job — learns nothing
  -- and takes no lock: the RLS check refuses the row after this trigger. The job id is read without a lock: the answer
  -- is yes or no, and the tech knows his jobs.
  if auth.uid() is not null
     and not app.is_staff(new.company_id)
     and not (app.has_role(new.company_id, array['tech'])
              and app.is_job_assignee((select i.job_id from public.invoices i where i.id = new.invoice_id and i.company_id = new.company_id))) then
    return new;
  end if;
  -- only an invoice of the payment's own company (a mismatched pair is refused by the foreign key after this trigger)
  select total_cents, paid_cents, credited_cents into v_total, v_paid, v_credited from public.invoices
   where id = new.invoice_id and company_id = new.company_id for update;
  if not found then return new; end if;
  -- #3867: the credits give way to the money (never more than they are: an overpayment is refused below as before)
  -- only money that came (succeeded): a payment on its way never takes a credit's place (it may fail — security-check Ж-в)
  if new.status = 'succeeded' and new.amount_cents > v_total - v_paid and v_credited > 0 and new.amount_cents <= v_total - (v_paid - v_credited) then
    v_need := new.amount_cents - (v_total - v_paid);
    for r in select a.id, a.credit_note_id, a.amount_cents from public.credit_applications a
              where a.invoice_id = new.invoice_id and a.voided_at is null
              order by a.created_at desc, a.id desc loop
      exit when v_need <= 0;
      if r.amount_cents <= v_need then
        update public.credit_applications set voided_at = now(), voided_by = auth.uid() where id = r.id;
      else
        -- a part: the credit is voided and its rest credited again (a credit row is never edited: QuickBooks' trail)
        update public.credit_applications set voided_at = now(), voided_by = auth.uid() where id = r.id;
        insert into public.credit_applications (company_id, credit_note_id, invoice_id, amount_cents, created_by)
        select a.company_id, a.credit_note_id, a.invoice_id, r.amount_cents - v_need, a.created_by
          from public.credit_applications a where a.id = r.id;
      end if;
      v_need := v_need - r.amount_cents;
      perform app.credit_note_sync(r.credit_note_id);
    end loop;
    v_mark := current_setting('app.invoice_recalc', true);   -- the caller's recalc mark (record_visit_payment) is kept
    perform app.recalc_invoice_payment(new.invoice_id);
    perform set_config('app.invoice_recalc', coalesce(v_mark, ''), true);
    select total_cents, paid_cents into v_total, v_paid from public.invoices where id = new.invoice_id;
  end if;
  if new.amount_cents > v_total - v_paid then
    raise exception 'payment exceeds invoice balance (overpayment)' using errcode = 'check_violation', hint = 'payment_above_balance';
  end if;
  return new;
end;
$$;
revoke all on function app.tg_payment_not_above_balance() from public, anon, authenticated;

-- ---- 7. Triggers ----------------------------------------------------------------------------------------------------
-- t43: an invoice voided — its live credits are voided, each credit note open again with their sum (С19.m)
create or replace function app.tg_credit_void()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in update public.credit_applications a set voided_at = now(), voided_by = auth.uid()
            where a.invoice_id = new.id and a.voided_at is null
        returning a.credit_note_id loop
    perform app.credit_note_sync(r.credit_note_id);
  end loop;
  return null;
end;
$$;
revoke all on function app.tg_credit_void() from public, anon, authenticated;
create trigger t43_credit_void after update of status on public.invoices
  for each row when (new.status = 'void' and old.status <> 'void') execute function app.tg_credit_void();

-- t44: an invoice sent (born sent, or a draft sent now) takes the client's «credit the next» notes, the oldest first;
-- the recalc mark of the caller is kept (record_visit_payment, the approval).
create or replace function app.tg_credit_autoapply()
returns trigger language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; v_take bigint; v_mark text := current_setting('app.invoice_recalc', true);
begin
  if new.deleted_at is not null or not exists (select 1 from public.credit_notes x
                                                where x.company_id = new.company_id and x.customer_id = new.customer_id
                                                  and x.status = 'open' and x.auto_credit) then
    return null;
  end if;
  for n in select * from public.credit_notes x
            where x.company_id = new.company_id and x.customer_id = new.customer_id and x.status = 'open' and x.auto_credit
            order by x.created_at, x.id for update loop
    v_take := least(n.amount_cents - n.refunded_cents - n.applied_cents, app.credit_invoice_owes(new.id));
    exit when v_take <= 0;
    perform app.credit_apply_row(n.id, new.id, v_take, null);
    -- the office: «Зачтено $X в INV-…» (wave 3); the client: the credit memo with the invoice it went to
    perform app.credit_note_notice(n, 'credit_note.applied', v_take, new.id);
    perform app.credit_note_mail(n.id, null);
  end loop;
  perform set_config('app.invoice_recalc', coalesce(v_mark, ''), true);
  return null;
end;
$$;
revoke all on function app.tg_credit_autoapply() from public, anon, authenticated;
create trigger t44_credit_autoapply after insert on public.invoices
  for each row when (new.status = 'sent') execute function app.tg_credit_autoapply();
create trigger t44_credit_autoapply_sent after update of status on public.invoices
  for each row when (new.status = 'sent' and old.status is distinct from 'sent') execute function app.tg_credit_autoapply();

-- t45: a refund by a credit note changed (born, failed, canceled, tied by stripe-refund): the credit note's sums again; a
-- failed one is open again (С19.k). refund_unwind is not changed: every way
-- a refund fails (stripe_refund_settle, the webhook, the Edge Function's sweep) ends in this row's status.
create or replace function app.tg_credit_refund()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.credit_note_id is null then return null; end if;
  -- one order of locks: the payment's invoice, then the note (security-check Ж-г)
  perform 1 from public.invoices i where i.id = (select p.invoice_id from public.payments p where p.id = new.payment_id) for update;
  perform app.credit_note_sync(new.credit_note_id);
  -- the office: «Возврат CN-… не прошёл — вернуть чеком или зачесть» (С19.k; wave 3)
  if tg_op = 'UPDATE' and new.status in ('failed', 'canceled') and old.status not in ('failed', 'canceled') then
    perform app.credit_note_notice((select x from public.credit_notes x where x.id = new.credit_note_id), 'credit_note.refund_failed',
                                   new.amount_cents, null);
  end if;
  return null;
end;
$$;
revoke all on function app.tg_credit_refund() from public, anon, authenticated;
create trigger t45_credit_refund after insert or update of status, credit_note_id on public.refunds
  for each row execute function app.tg_credit_refund();

-- ---- 7а. The merge of two clients (create or replace of 20261109120000's; #3933): the credit notes go to the kept card -----
create or replace function public.merge_customers(p_keep uuid, p_drop uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.customers;
  b public.customers;
  r record;
  v_run uuid;
  v_target uuid;
  v_primary uuid;
  v_pos int;
  v_now timestamptz := now();
  v_moved jsonb := '{}';
  v_ids uuid[];
  v_people uuid[] := '{}';
  v_inflight boolean;
begin
  if p_keep is null or p_drop is null or p_keep = p_drop then
    raise exception 'merge_same_client' using errcode = '22023';
  end if;
  -- another company's client, an unknown one, or not owner / admin: the same refusal (nothing is told about the rows);
  -- checked before any lock, so a stranger cannot hold or time another company's rows
  select * into a from public.customers where id = p_keep;
  select * into b from public.customers where id = p_drop;
  if a.id is null or b.id is null or a.company_id <> b.company_id
     or not app.has_role(a.company_id, array['owner', 'admin']) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- both rows locked in one order: two merges of the same pair never interleave; then read again
  perform 1 from public.customers where id in (p_keep, p_drop) order by id for update;
  select * into a from public.customers where id = p_keep;
  select * into b from public.customers where id = p_drop;
  -- a repeat of the same merge (the queue sent it twice): nothing more to do
  if b.merged_into_customer_id = a.id then
    return jsonb_build_object('kept', a.id, 'merged', b.id, 'repeat', true);
  end if;
  if a.merged_into_customer_id is not null or b.merged_into_customer_id is not null
     or a.deleted_at is not null or b.deleted_at is not null then
    raise exception 'merge_already_merged' using errcode = '22023', hint = 'merge_already_merged';
  end if;
  -- money on its way (a card or bank payment, a refund): merge after it settles
  -- an attempt left open on the page (the client opened /p/ and went away) blocks only for a day; a bank payment
  -- on its way (processing) and a pending payment block until they settle
  select exists (select 1 from public.payment_attempts x where x.customer_id = b.id
                  and (x.status = 'processing' or (x.status = 'open' and x.updated_at > now() - interval '1 day')))
      or exists (select 1 from public.payments x where x.customer_id = b.id and x.status = 'pending')
    into v_inflight;
  if not v_inflight and to_regclass('public.refunds') is not null then
    execute 'select exists (select 1 from public.refunds f join public.payments p on p.id = f.payment_id
                             where p.customer_id = $1 and f.status = ''pending'')' into v_inflight using b.id;
  end if;
  if v_inflight then
    -- 22023 + hint (not 55000: PostgREST answers that with 500, and the phone would retry it as «the server is down»)
    raise exception 'merge_payment_in_flight' using errcode = '22023', hint = 'merge_payment_in_flight';
  end if;

  insert into app.customer_merge_runs (drop_id, keep_id) values (b.id, a.id) returning id into v_run;
  perform set_config('app.merging_customer', v_run::text, true);

  /* people: the same person (a shared phone or email) becomes one, the others join the kept client */
  v_primary := a.primary_contact_id;
  if v_primary is null then
    select id into v_primary from public.contacts where customer_id = a.id and is_primary and deleted_at is null;
  end if;
  for r in select * from public.contacts where customer_id = b.id and deleted_at is null order by is_primary desc, created_at, id loop
    v_target := null;
    select c.id into v_target
      from public.contacts c
     where c.customer_id = a.id and c.deleted_at is null
       and (exists (select 1 from app.contact_phone_keys(c.id) x(k) join app.contact_phone_keys(r.id) y(k) on x.k = y.k where x.k is not null)
            or exists (select 1 from app.contact_email_keys(c.id) x(k) join app.contact_email_keys(r.id) y(k) on x.k = y.k where x.k is not null))
     order by c.is_primary desc, c.created_at
     limit 1;
    if v_target is not null then
      -- a person known only by its own columns (made before C1) first gets them as rows, so new rows do not hide them
      insert into public.contact_phones (company_id, contact_id, number, label, is_primary, position)
      select c.company_id, c.id, trim(c.phone), 'mobile', true, 0 from public.contacts c
       where c.id in (v_target, r.id) and coalesce(trim(c.phone), '') <> ''
         and not exists (select 1 from public.contact_phones p where p.contact_id = c.id and p.deleted_at is null);
      insert into public.contact_emails (company_id, contact_id, address, is_primary, position)
      select c.company_id, c.id, trim(c.email), true, 0 from public.contacts c
       where c.id in (v_target, r.id) and position('@' in coalesce(c.email, '')) > 1
         and not exists (select 1 from public.contact_emails e where e.contact_id = c.id and e.deleted_at is null);
      select coalesce(max(position) + 1, 0) into v_pos from public.contact_phones where contact_id = v_target and deleted_at is null;
      insert into public.contact_phones (company_id, contact_id, number, label, is_primary, position)
      select a.company_id, v_target, p.number, p.label,
             not exists (select 1 from public.contact_phones x where x.contact_id = v_target and x.is_primary and x.deleted_at is null) and p.is_primary,
             v_pos + p.position
        from public.contact_phones p
       where p.contact_id = r.id and p.deleted_at is null
         and app.phone_key(p.number) is not null
         and app.phone_key(p.number) not in (select k from app.contact_phone_keys(v_target) t(k) where k is not null);
      select coalesce(max(position) + 1, 0) into v_pos from public.contact_emails where contact_id = v_target and deleted_at is null;
      insert into public.contact_emails (company_id, contact_id, address, is_primary, position)
      select a.company_id, v_target, e.address,
             not exists (select 1 from public.contact_emails x where x.contact_id = v_target and x.is_primary and x.deleted_at is null) and e.is_primary,
             v_pos + e.position
        from public.contact_emails e
       where e.contact_id = r.id and e.deleted_at is null
         and lower(trim(e.address)) not in (select k from app.contact_email_keys(v_target) t(k) where k is not null);
      -- the person's refusals and language are never lost (TCPA / CAN-SPAM, rule 7): the strict side wins
      update public.contacts t set
        sms_consent_status = case when 'opted_out' in (t.sms_consent_status, r.sms_consent_status) then 'opted_out'
                                  when 'pending_revocation_review' in (t.sms_consent_status, r.sms_consent_status) then 'pending_revocation_review'
                                  when t.sms_consent_status = 'unknown' then r.sms_consent_status else t.sms_consent_status end,
        sms_opted_out_at = least(t.sms_opted_out_at, r.sms_opted_out_at),
        email_unsubscribed_at = least(t.email_unsubscribed_at, r.email_unsubscribed_at),
        preferred_language = coalesce(t.preferred_language, r.preferred_language)
       where t.id = v_target;
      update public.contact_phones set deleted_at = v_now where contact_id = r.id and deleted_at is null;
      update public.contact_emails set deleted_at = v_now where contact_id = r.id and deleted_at is null;
      update public.contacts set deleted_at = v_now, is_primary = false where id = r.id;
      update public.activities set contact_id = v_target where contact_id = r.id;
      update public.properties set contact_ids = array(select distinct case when x = r.id then v_target else x end from unnest(contact_ids) x)
       where company_id = a.company_id and r.id = any (contact_ids);
    else
      update public.contacts
         set customer_id = a.id,
             is_primary = (v_primary is null),
             role = case when r.role = 'main' and v_primary is not null then 'other' else r.role end
       where id = r.id;
      if v_primary is null then
        v_primary := r.id;
      end if;
    end if;
    v_people := v_people || r.id;
  end loop;
  v_moved := v_moved || jsonb_build_object('contacts', to_jsonb(v_people));

  /* everything else that belongs to the client: the same rows, the kept client (numbers and amounts stay) */
  with m as (update public.properties set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('properties', to_jsonb(v_ids));
  with m as (update public.leads set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('leads', to_jsonb(v_ids));
  with m as (update public.leads set referred_by_customer_id = a.id where referred_by_customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('leads_referred', to_jsonb(v_ids));
  with m as (update public.estimates set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('estimates', to_jsonb(v_ids));
  with m as (update public.jobs set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('jobs', to_jsonb(v_ids));
  with m as (update public.invoices set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('invoices', to_jsonb(v_ids));
  with m as (update public.payments set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('payments', to_jsonb(v_ids));
  -- #3867, #3933: the client's credit notes go with their jobs and invoices (credit and «в следующий» find the kept card)
  with m as (update public.credit_notes set customer_id = a.id, updated_at = now(), row_version = row_version + 1 where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('credit_notes', to_jsonb(v_ids));
  with m as (update public.payment_attempts set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('payment_attempts', to_jsonb(v_ids));
  with m as (update public.expenses set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('expenses', to_jsonb(v_ids));
  with m as (update public.files set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('files', to_jsonb(v_ids));
  with m as (update public.lead_sources set customer_id = a.id where customer_id = b.id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('lead_sources', to_jsonb(v_ids));
  -- the client's history, notes and tasks (status_events are append-only history of B itself: they stay)
  with m as (update public.activities set subject_id = a.id where subject_type = 'customer' and subject_id = b.id and company_id = a.company_id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('activities', to_jsonb(v_ids));
  with m as (update public.notes set subject_id = a.id where subject_type = 'customer' and subject_id = b.id and company_id = a.company_id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('notes', to_jsonb(v_ids));
  with m as (update public.tasks set subject_id = a.id where subject_type = 'customer' and subject_id = b.id and company_id = a.company_id returning id)
  select coalesce(array_agg(id), '{}') into v_ids from m;  v_moved := v_moved || jsonb_build_object('tasks', to_jsonb(v_ids));
  -- tags: both sets; own fields: B's value only where the kept one has none (a value never moves to another record)
  insert into public.customer_tags (company_id, customer_id, tag_id)
  select company_id, a.id, tag_id from public.customer_tags where customer_id = b.id
  on conflict do nothing;
  insert into public.custom_field_values (company_id, field_id, entity_id, value)
  select v.company_id, v.field_id, a.id, v.value from public.custom_field_values v
    join public.custom_fields f on f.id = v.field_id and f.entity = 'customer' and f.archived_at is null
   where v.entity_id = b.id and v.deleted_at is null
     and not exists (select 1 from public.custom_field_values w where w.field_id = v.field_id and w.entity_id = a.id and w.deleted_at is null);

  /* the kept card: its own values stay, the empty ones come from the second; «do not service» of either stays */
  update public.customers set
    first_name = coalesce(nullif(first_name, ''), b.first_name),
    last_name = coalesce(nullif(last_name, ''), b.last_name),
    company_name = coalesce(nullif(company_name, ''), b.company_name),
    billing_address_line1 = coalesce(billing_address_line1, b.billing_address_line1),
    billing_address_line2 = case when billing_address_line1 is null then b.billing_address_line2 else billing_address_line2 end,
    billing_address_unit = case when billing_address_line1 is null then b.billing_address_unit else billing_address_unit end,
    billing_address_city = case when billing_address_line1 is null then b.billing_address_city else billing_address_city end,
    billing_address_state = case when billing_address_line1 is null then b.billing_address_state else billing_address_state end,
    billing_address_zip = case when billing_address_line1 is null then b.billing_address_zip else billing_address_zip end,
    lead_source_id = coalesce(lead_source_id, b.lead_source_id),
    notes = case when coalesce(b.notes, '') = '' then notes when coalesce(notes, '') = '' then b.notes else notes || E'\n' || b.notes end,
    tags = array(select distinct x from unnest(tags || b.tags) x),
    -- «no sales tax» if either card had it (the certificate came with the other card); its note goes with it
    tax_exempt = tax_exempt or b.tax_exempt,
    tax_exempt_note = case when tax_exempt then tax_exempt_note when b.tax_exempt then b.tax_exempt_note else tax_exempt_note end,
    primary_contact_id = coalesce(primary_contact_id, v_primary),
    status = case when b.status = 'do_not_service' and status <> 'do_not_service' then 'do_not_service'
                  when status = 'archived' and b.status <> 'archived' then 'active' else status end,
    do_not_service_reason = case when status = 'do_not_service' then do_not_service_reason
                                 when b.status = 'do_not_service' then b.do_not_service_reason else do_not_service_reason end,
    not_duplicate_ids = array(select distinct x from unnest(not_duplicate_ids || b.not_duplicate_ids) x where x not in (a.id, b.id))
   where id = a.id;
  update public.customers set status = 'archived', do_not_service_reason = null, merged_into_customer_id = a.id where id = b.id;

  insert into public.audit_log (company_id, actor_type, actor_id, entity_type, entity_id, action, before, after)
  values (a.company_id, 'user', auth.uid(), 'customers', b.id, 'merge', to_jsonb(b) || jsonb_build_object('kept', to_jsonb(a)),
          jsonb_build_object('kept_id', a.id, 'moved', v_moved));
  delete from app.customer_merge_runs where id = v_run;
  perform set_config('app.merging_customer', '', true);
  return jsonb_build_object('kept', a.id, 'merged', b.id, 'repeat', false);
end;
$$;
revoke all on function public.merge_customers(uuid, uuid) from public, anon;
grant execute on function public.merge_customers(uuid, uuid) to authenticated;

-- ---- 8. The approval (the body of 20261118010000; changes marked #3867) -----------------------------------------------
create or replace function app.change_order_approve_as(p_id uuid, p_method text, p_signature_svg text, p_consent boolean,
                                                       p_expected_cents bigint, p_row_version bigint, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  -- the client on /p/ (p_token: only public.portal_accept_change_order passes the link) — never an account's id in the record
  p_portal boolean := p_token is not null;
  v_uid uuid := case when p_token is null then auth.uid() end;
  co public.change_orders;
  j public.jobs;
  fin public.invoices;
  inv public.invoices;
  v_contract bigint;
  v_next bigint;
  v_floor bigint;
  v_paid bigint;
  v_fin_total bigint;
  v_share bigint;
  v_kind text := 'none';
  v_invoice uuid;
  v_today date;
  v_due_days integer;
  v_lang text;
  v_est text;
  v_title text;
  v_email text;
  v_mail text;
  v_touched boolean;
  v_signer text;
  v_headers jsonb;
  v_ip inet;
  v_ua text;
  -- #3867 (spec 82 §15.5): the credit note of a minus beyond what is left to bill and unpaid on the final
  cn public.credit_notes;
  v_credit bigint := 0;
  v_cn_tax bigint := 0;
  v_left bigint;
  v_take bigint;
  r record;
  v_fin_old_total bigint;
  v_fin_old_tax bigint;
begin
  -- the client on /p/ (p_portal: only public.portal_accept_change_order, by a live link) — no account; else an employee
  if not p_portal and v_uid is null then raise exception 'change order: sign in' using errcode = '42501'; end if;
  if p_method is null or (not p_portal and p_method not in ('manual', 'on_site')) or (p_portal and p_method <> 'portal') then
    raise exception 'change order: method % is not taken here', p_method using errcode = '22023';
  end if;
  select * into co from public.change_orders where id = p_id;
  if co.id is null or co.deleted_at is not null or (not p_portal and not app.change_order_can_write(co.company_id, co.job_id)) then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  -- another amount is refused before any lock (security-check п.7: a link's holder does not hold the job's row by retries)
  if p_expected_cents is null or p_expected_cents <> co.amount_cents then
    raise exception 'change order: the client saw another amount' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  -- 1) the job locked, 2) the change order re-read under it: a replay (two phones, the queue twice) answers the same
  select * into j from public.jobs where id = co.job_id and company_id = co.company_id for update;
  select * into co from public.change_orders where id = p_id for update;
  -- the link checked again under the same lock as the action (security-check п.3): revoked meanwhile — not signed
  if p_portal and not exists (select 1 from app.change_order_tokens k where k.token = p_token and k.change_order_id = co.id and k.revoked_at is null) then
    raise exception 'change order: the link is not valid' using errcode = '22023', hint = 'change_order_link';
  end if;
  -- the version the client saw (review of #3711 п.1): the amount always; the row_version when the phone knows it, else
  -- only the last one who saved it approves (his own queued save before his approve)
  if p_expected_cents is null or p_expected_cents <> co.amount_cents then
    raise exception 'change order: the client saw another amount' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  if co.status = 'approved' then
    -- the client signs after the office's «Клиент согласился» (review of #3711, second pass п.2): the signature is never lost —
    -- a second approval row (on_site, the signature, the consent) is written; the change order and the money stay as they are
    if p_method in ('on_site', 'portal')
       and not exists (select 1 from public.change_order_approvals a
                        where a.company_id = co.company_id and a.change_order_id = co.id and a.channel in ('on_site', 'portal')) then
      if j.deleted_at is not null or j.status = 'cancelled' then
        raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
      end if;
      if nullif(btrim(p_signature_svg), '') is null or p_consent is not true or octet_length(p_signature_svg) > 65536 then
        raise exception 'change order: a signature and the consent are needed' using errcode = '22023', hint = 'change_order_signature_required';
      end if;
      begin
        v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
        v_ua := left(v_headers ->> 'user-agent', 500);
        v_ip := host(btrim(v_headers ->> 'cf-connecting-ip')::inet)::inet;
      exception when others then
        v_ip := null;
      end;
      v_signer := left((select c.display_name from public.customers c where c.id = j.customer_id), 120);
      insert into public.change_order_approvals (company_id, change_order_id, decision, channel, signer_name, signature_svg,
                                                 esign_consent, document_hash, amount_cents, ip, user_agent, created_by)
      values (co.company_id, co.id, 'approved', p_method, v_signer, p_signature_svg, true,
              encode(sha256(convert_to(co.doc::text || '|' || co.amount_cents::text, 'UTF8')), 'hex'), co.amount_cents, v_ip, v_ua, v_uid);
      insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
      values (co.company_id, 'job', j.id, 'edited', 'change_order_signed',
              jsonb_build_object('change_order_id', co.id, 'number', co.number, 'amount_cents', co.amount_cents));
      return jsonb_build_object('status', 'replay', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                                'invoice_id', co.billed_invoice_id, 'signature_added', true)
                              || app.credit_note_of_change_order(co.id, not p_portal and app.is_staff(co.company_id));
    end if;
    return jsonb_build_object('status', 'replay', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                              'invoice_id', co.billed_invoice_id,
                              'already_signed', p_method in ('on_site', 'portal'))
                              || app.credit_note_of_change_order(co.id, not p_portal and app.is_staff(co.company_id));
  end if;
  if co.deleted_at is not null then
    raise exception 'change order: no such change order' using errcode = '42501';
  end if;
  if co.status not in ('draft', 'sent') then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  -- the client approves only what was sent to him (a draft is never on /p/); an employee — the version the client saw
  if p_portal and co.status <> 'sent' then
    raise exception 'change order: it is %', co.status using errcode = '22023', hint = 'change_order_locked';
  end if;
  if not p_portal and ((p_row_version is not null and p_row_version <> co.row_version)
     or (p_row_version is null and co.updated_by is distinct from v_uid)) then
    raise exception 'change order: changed after the client saw it' using errcode = '22023', hint = 'change_order_conflict';
  end if;
  if j.deleted_at is not null or j.status in ('closed', 'cancelled') then
    raise exception 'change order: the job is closed' using errcode = '22023', hint = 'change_order_job_closed';
  end if;
  -- how the client agreed: a signature here takes the ESIGN consent; «only with a signature» refuses the verbal one
  if p_method in ('on_site', 'portal') and (nullif(btrim(p_signature_svg), '') is null or p_consent is not true) then
    raise exception 'change order: a signature and the consent are needed' using errcode = '22023', hint = 'change_order_signature_required';
  end if;
  if p_method = 'manual' and coalesce((select c.co_consent from public.companies c where c.id = co.company_id), 'verbal') = 'signature' then
    raise exception 'change order: the company takes a signature only' using errcode = '22023', hint = 'change_order_signature_required';
  end if;
  if octet_length(p_signature_svg) > 65536 then
    raise exception 'change order: the signature is too large' using errcode = '22023', hint = 'change_order_signature_required';
  end if;

  -- 3) the job's invoices locked after the job (the order of record_visit_payment); 4) the floor
  perform 1 from public.invoices i where i.company_id = j.company_id and i.job_id = j.id order by i.id for update;
  v_contract := coalesce(j.contract_total_cents, 0);
  v_next := v_contract + co.amount_cents;
  -- #3867: a payment on its way (ACH) of the final holds the floor too — its money, if it comes, is the credit note's
  select coalesce(sum(case when i.kind = 'final'
                           then least(i.paid_cents + coalesce((select sum(p.amount_cents) from public.payments p
                                                                where p.invoice_id = i.id and p.status = 'pending'), 0), i.total_cents)
                           else i.total_cents end), 0)
    into v_floor
    from public.invoices i
   where i.company_id = j.company_id and i.job_id = j.id and i.kind in ('deposit', 'progress', 'final')
     and i.status = 'sent' and i.deleted_at is null;
  -- #3867 (spec 82 §15.5): below what is billed is no longer refused — the rest R is a credit note (step 3); only a minus
  -- larger than the whole job is (the old code: old builds know it, rule 16)
  if v_next < 0 then
    raise exception 'change order: the job''s sum would be below what is billed' using errcode = '22023', hint = 'change_order_below_billed';
  end if;
  -- the job's earlier credit notes already took the contract below what is billed by their sum: only this minus is credited
  v_credit := greatest(0, v_floor - coalesce((select sum(n.amount_cents) from public.credit_notes n
                                               where n.company_id = j.company_id and n.job_id = j.id), 0) - v_next);

  -- 5) the final's total (spec 82 §14.3, #3865): it grows only when the client has seen it and paid nothing on it, nothing is
  --    on its way and it is not overdue (Ф3), or it is a draft (Ф6); a final paid in part, with a payment on its way,
  --    overdue (Ф4) or paid in full (Ф5) is never grown — a new invoice of the change order; a negative one takes from the
  --    final, never below what is paid on it (as before)
  select * into fin from public.invoices
   where company_id = j.company_id and job_id = j.id and kind = 'final' and status <> 'void' and deleted_at is null;
  v_today := (now() at time zone coalesce((select c.timezone from public.companies c where c.id = j.company_id), 'UTC'))::date;
  perform set_config('app.invoice_recalc', 'on', true);
  if fin.id is not null and co.amount_cents <> 0 then
    v_paid := least(fin.paid_cents, fin.total_cents);
    v_touched := fin.status = 'sent'
      and (v_paid > 0
           or exists (select 1 from public.payments p where p.invoice_id = fin.id and p.status = 'pending')
           or (fin.due_date is not null and fin.due_date < v_today));
    if fin.status = 'sent' and v_paid >= fin.total_cents then
      if co.amount_cents > 0 then v_kind := 'new'; end if;
    elsif co.amount_cents > 0 and v_touched then
      v_kind := 'new';
    else
      v_fin_total := case when co.amount_cents > 0 then fin.total_cents + co.amount_cents
                          -- #3867: never below what is paid and on its way (the rest is the credit note)
                          else greatest(least(fin.total_cents, v_paid + coalesce((select sum(p.amount_cents) from public.payments p
                                                                                   where p.invoice_id = fin.id and p.status = 'pending'), 0)),
                                        fin.total_cents + co.amount_cents) end;
      v_kind := 'final';
      v_invoice := fin.id;
      v_fin_old_total := fin.total_cents;
      v_fin_old_tax := fin.tax_cents;
      update public.invoices
         set total_cents = v_fin_total,
             tax_cents = least(tax_cents, v_fin_total),
             subtotal_cents = greatest(0, v_fin_total - least(tax_cents, v_fin_total) + discount_cents),
             -- review К1 п.3: a sum that did not move (a payment on its way holds it) is no new revision
             revision = revision + case when status = 'sent' and total_cents <> v_fin_total then 1 else 0 end
       where id = fin.id returning * into fin;
    end if;
  end if;

  -- 5а) #3867: the credit note of the rest (before the job's new sum: tg_job_total_floor counts it), its tax in proportion
  --     to the change order's (half up, the engine's creditNoteTaxCents)
  if v_credit > 0 then
    v_cn_tax := case when co.amount_cents < 0 and co.tax_cents < 0
                     then least(v_credit, floor(v_credit::numeric * (-co.tax_cents) / (-co.amount_cents) + 0.5)::bigint) else 0 end;
    insert into public.credit_notes (company_id, customer_id, job_id, property_id, change_order_id, number, amount_cents, tax_cents)
    values (j.company_id, j.customer_id, j.id, j.property_id, co.id, app.next_document_number(j.company_id, 'credit_note', 'CN'),
            v_credit, v_cn_tax)
    returning * into cn;
  end if;

  -- 6) the job: the change orders' sums and the contract (t18 counts a job of lines as lines + co_total_cents — the same)
  update public.jobs
     set co_total_cents = co_total_cents + co.amount_cents,
         co_tax_cents = co_tax_cents + co.tax_cents,
         contract_total_cents = v_next
   where id = j.id returning * into j;

  -- 7) the final's tax again, from the contract's new tax (a sent final of its own amounts only, as t41)
  if v_kind = 'final' and fin.status = 'sent' and fin.discount_cents = 0 and v_credit > 0 then
    -- #3867: the contract is below what is billed by the credit note — the split's «never more than the contract» does not
    -- hold here; the final gives up the change order's tax in proportion to its own reduction (the credit note the rest)
    v_share := least(fin.total_cents, greatest(0, v_fin_old_tax - case when co.amount_cents < 0 and co.tax_cents < 0
        then floor((v_fin_old_total - fin.total_cents)::numeric * (-co.tax_cents) / (-co.amount_cents) + 0.5)::bigint else 0 end));
    update public.invoices set tax_cents = v_share, subtotal_cents = total_cents - v_share, tax_enabled = v_share > 0
     where id = fin.id returning * into fin;
  elsif v_kind = 'final' and fin.status = 'sent' and fin.discount_cents = 0 then
    v_share := case when fin.total_cents > 0 then app.invoice_tax_split(fin.company_id, j.id, fin.id, fin.total_cents) else 0 end;
    if v_share is not null then
      update public.invoices set tax_cents = v_share, subtotal_cents = total_cents - v_share, tax_enabled = v_share > 0
       where id = fin.id returning * into fin;
    end if;
  end if;
  perform set_config('app.invoice_recalc', '', true);

  -- Ф4, Ф5 (#3866): a new invoice of the change order's amount — due the day of approval + the company's «Срок оплаты
  -- счетов» (payment_settings.invoice_due_days: 0 «при получении», 15, 30; junk — 0), titled in the client's language
  -- «Доп. работы №N к смете EST-…», sent at once (rule 5: no countdown; the sheet says so before the tap); the client's
  -- letter waits in email_outbox (П1b sends it); t41 splits its tax as it is sent
  if v_kind = 'new' then
    v_due_days := coalesce((select case when (c.payment_settings ->> 'invoice_due_days') ~ '^[0-9]{1,2}$'
                                        then least((c.payment_settings ->> 'invoice_due_days')::int, 90) end
                              from public.companies c where c.id = j.company_id), 0);
    v_lang := coalesce((select p.preferred_language from public.customers cu join public.contacts p on p.id = cu.primary_contact_id
                         where cu.id = j.customer_id and cu.deleted_at is null and p.deleted_at is null),
                       (select c.doc_language from public.companies c where c.id = j.company_id), 'en');
    if v_lang not in ('en', 'es', 'ru') then v_lang := 'en'; end if;
    v_est := (select e.number from public.estimates e where e.id = j.estimate_id);
    v_title := case v_lang
      when 'ru' then 'Доп. работы №' || co.seq || coalesce(' к смете ' || nullif(v_est, ''), '')
      when 'es' then 'Trabajo adicional n.º ' || co.seq || coalesce(' del presupuesto ' || nullif(v_est, ''), '')
      else 'Extra work #' || co.seq || coalesce(' to estimate ' || nullif(v_est, ''), '') end;
    insert into public.invoices (company_id, customer_id, job_id, kind, status, title, subtotal_cents, total_cents, due_date, sent_at)
    values (j.company_id, j.customer_id, j.id, 'progress', 'sent', left(v_title, 200), co.amount_cents, co.amount_cents,
            v_today + v_due_days, now())
    returning * into inv;
    v_invoice := inv.id;
    -- the client's letter (never rolls the approval back: any error of the queue is caught, as the signed copy, §9.3)
    begin
      v_email := app.clean_email((select coalesce(ce.address, p.email)
                                    from public.customers cu
                                    join public.contacts p on p.id = cu.primary_contact_id and p.deleted_at is null
                                    left join lateral (select x.address from public.contact_emails x
                                                        where x.contact_id = p.id and x.deleted_at is null and app.clean_email(x.address) is not null
                                                        order by x.is_primary desc, x.position, x.created_at limit 1) ce on true
                                   where cu.id = j.customer_id and cu.deleted_at is null));
      perform pg_advisory_xact_lock(hashtext('email_outbox_limit'));
      v_mail := case when v_email is null then 'skipped_no_email'
                     when app.email_over_limit(j.company_id) then 'rate_limited'
                     else 'queued' end;
      insert into public.email_outbox (company_id, estimate_id, invoice_id, change_order_id, kind, lang, status, requested_by)
      values (j.company_id, null, inv.id, co.id, 'change_order_invoice', v_lang, v_mail, null);
    exception when others then
      v_mail := 'failed_to_queue';
      raise warning 'email_outbox: the change order''s invoice not queued for % (%)', co.id, sqlstate;
    end;
  end if;

  -- 8) the change order, its approval, the job's journal
  -- who agreed: the client of the job, from the card — never a name sent by the phone (spec 82 §4.1, #3353: filled in,
  -- not editable; security-check of PR-2a: a free name would forge the record of who agreed)
  v_signer := left((select c.display_name from public.customers c where c.id = j.customer_id), 120);
  update public.change_orders
     set status = 'approved', approval_method = p_method, approved_at = now(), approved_by = v_uid, signer_name = v_signer,
         billed_invoice_id = v_invoice
   where id = co.id returning * into co;
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    v_ua := left(v_headers ->> 'user-agent', 500);
    v_ip := host(btrim(v_headers ->> 'cf-connecting-ip')::inet)::inet;
  exception when others then
    v_ip := null;
  end;
  insert into public.change_order_approvals (company_id, change_order_id, decision, channel, signer_name, signature_svg,
                                             esign_consent, document_hash, amount_cents, ip, user_agent, created_by)
  values (co.company_id, co.id, 'approved', p_method, v_signer, case when p_method in ('on_site', 'portal') then p_signature_svg end,
          p_method in ('on_site', 'portal') and p_consent is true,
          encode(sha256(convert_to(co.doc::text || '|' || co.amount_cents::text, 'UTF8')), 'hex'), co.amount_cents, v_ip, v_ua, v_uid);
  insert into public.activities (company_id, subject_type, subject_id, kind, body, meta)
  values (co.company_id, 'job', j.id, 'edited', 'change_order_approved',
          jsonb_build_object('change_order_id', co.id, 'number', co.number, 'amount_cents', co.amount_cents, 'method', p_method,
                             'invoice_id', v_invoice, 'invoice', v_kind, 'mail', v_mail,
                             'invoice_revision', case when v_kind = 'final' then fin.revision end,
                             'credit_note_id', cn.id));   -- no sum: a tech reads the job's journal (security-check Ж-б)

  -- 9) the final's payment status last (it sets and resets the recalc flag itself)
  if v_kind = 'final' then perform app.recalc_invoice_payment(fin.id); end if;

  -- 10) #3867 step 3а: the credit note pays the job's sent, unpaid deposit / progress invoices at once, the oldest first
  --     (what a payment on its way covers is not taken); what is left waits for the office's choice
  if cn.id is not null then
    v_left := cn.amount_cents;
    for r in select i.id, i.total_cents - i.paid_cents
                          - coalesce((select sum(p.amount_cents) from public.payments p
                                       where p.invoice_id = i.id and p.status = 'pending'), 0) as owes
               from public.invoices i
              where i.company_id = j.company_id and i.job_id = j.id and i.kind in ('deposit', 'progress')
                and i.status = 'sent' and i.deleted_at is null
              order by i.created_at, i.id loop
      exit when v_left <= 0;
      v_take := least(v_left, r.owes);
      if v_take > 0 then
        perform app.credit_apply_row(cn.id, r.id, v_take, null);
        v_left := v_left - v_take;
      end if;
    end loop;
    select * into cn from public.credit_notes where id = cn.id;
    -- the office: «Кредит-нота CN-… $X — вернуть или зачесть?» (wave 3); nothing left — no question
    if cn.status = 'open' then
      perform app.credit_note_notice(cn, 'credit_note.created', cn.amount_cents - cn.refunded_cents - cn.applied_cents, null);
    end if;
  end if;

  return jsonb_build_object('status', 'approved', 'id', co.id, 'number', co.number, 'contract_total_cents', j.contract_total_cents,
                            'invoice', v_kind, 'invoice_id', v_invoice,
                            -- the sums only to the office side (spec §15.5: a tech never sees them; the client — on /p/, wave 3)
                            'credit_note_id', case when not p_portal and app.is_staff(co.company_id) then cn.id end,
                            'credit_cents', case when not p_portal and app.is_staff(co.company_id) then v_credit else 0 end);
end;
$$;
revoke all on function app.change_order_approve_as(uuid, text, text, boolean, bigint, bigint, text) from public, anon, authenticated;

-- ---- 11. The office's notices and the client's letter (wave 3, spec 82 §15.7) --------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
-- not valid, then validate: no long exclusive lock on a big table (security-check Ж4)
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('estimate.viewed', 'estimate.client_signed', 'estimate.approved', 'deposit.paid', 'invoice.paid',
                  'credit_note.created', 'credit_note.applied', 'credit_note.refund_failed')) not valid;
alter table public.notifications validate constraint notifications_kind_check;

-- one notice of a credit note: the client's name, the sum, its number (and the invoice's), the note's id in the payload —
-- the office side reads it (notifications_select: owner/admin/office; a tech never)
create or replace function app.credit_note_notice(n public.credit_notes, p_kind text, p_amount bigint, p_invoice uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if n.id is null then return; end if;
  insert into public.notifications (company_id, kind, job_id, invoice_id, payload)
  values (n.company_id, p_kind, n.job_id, p_invoice,
          jsonb_build_object('customer', (select c.display_name from public.customers c where c.id = n.customer_id),
                             'total', p_amount, 'number', n.number, 'credit_note_id', n.id,
                             'invoice_number', (select i.number from public.invoices i where i.id = p_invoice)));
exception when others then
  -- a notice never rolls the money back
  raise warning 'notifications: credit note % notice % not written (%)', n.id, p_kind, sqlstate;
end;
$$;
revoke all on function app.credit_note_notice(public.credit_notes, text, bigint, uuid) from public, anon, authenticated;

-- the client's letter: the outbox takes a credit memo (its own column; one row per choice of the office)
alter table public.email_outbox add column if not exists credit_note_id uuid;
alter table public.email_outbox add constraint email_outbox_credit_note_fk foreign key (company_id, credit_note_id)
  references public.credit_notes (company_id, id);
-- rule16: small (email_outbox is a short queue — a few rows a day per company)
create index if not exists email_outbox_credit_note_idx on public.email_outbox (company_id, credit_note_id) where credit_note_id is not null;
alter table public.email_outbox drop constraint if exists email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind in ('signed_copy', 'change_order_invoice', 'credit_note')) not valid;
alter table public.email_outbox validate constraint email_outbox_kind_check;
alter table public.email_outbox drop constraint if exists email_outbox_subject_check;
alter table public.email_outbox add constraint email_outbox_subject_check
  check (estimate_id is not null or invoice_id is not null or credit_note_id is not null) not valid;
alter table public.email_outbox validate constraint email_outbox_subject_check;
alter table public.email_outbox add constraint email_outbox_credit_note_kind_check
  check (kind <> 'credit_note' or (credit_note_id is not null and estimate_id is null and invoice_id is null)) not valid;
alter table public.email_outbox validate constraint email_outbox_credit_note_kind_check;

-- the letter in the client's language (rule 7: the person → the company's documents → en); never rolls the choice back
create or replace function app.credit_note_mail(p_cn uuid, p_by uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare n public.credit_notes; v_email text; v_lang text; v_mail text;
begin
  select * into n from public.credit_notes where id = p_cn;
  if n.id is null then return null; end if;
  v_email := app.clean_email((select coalesce(ce.address, p.email)
                                from public.customers cu
                                join public.contacts p on p.id = cu.primary_contact_id and p.deleted_at is null
                                left join lateral (select x.address from public.contact_emails x
                                                    where x.contact_id = p.id and x.deleted_at is null and app.clean_email(x.address) is not null
                                                    order by x.is_primary desc, x.position, x.created_at limit 1) ce on true
                               where cu.id = n.customer_id and cu.deleted_at is null));
  v_lang := coalesce((select p.preferred_language from public.customers cu join public.contacts p on p.id = cu.primary_contact_id
                       where cu.id = n.customer_id and cu.deleted_at is null and p.deleted_at is null),
                     (select c.doc_language from public.companies c where c.id = n.company_id), 'en');
  if v_lang not in ('en', 'es', 'ru') then v_lang := 'en'; end if;
  perform pg_advisory_xact_lock(hashtext('email_outbox_limit'));
  v_mail := case when v_email is null then 'skipped_no_email'
                 when app.email_over_limit(n.company_id) then 'rate_limited'
                 else 'queued' end;
  insert into public.email_outbox (company_id, estimate_id, invoice_id, credit_note_id, kind, lang, status, requested_by)
  values (n.company_id, null, null, n.id, 'credit_note', v_lang, v_mail, p_by);
  return v_mail;
exception when others then
  raise warning 'email_outbox: the credit memo % not queued (%)', p_cn, sqlstate;
  return 'failed_to_queue';
end;
$$;
revoke all on function app.credit_note_mail(uuid, uuid) from public, anon, authenticated;

-- ---- 12. The client's page tells the credit note (create or replace of 20261118010000's; changes marked #3867) ----------
create or replace function public.portal_change_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t record; co public.change_orders; j public.jobs; c public.companies; v_lang text; v_est text; inv public.invoices; v_inv jsonb;
        v_note public.credit_notes; v_cn jsonb;
begin
  if p_token is null or char_length(p_token) not between 20 and 128 then return null; end if;
  select * into t from app.change_order_of_token(p_token);
  if t.co_id is null then return null; end if;
  select * into co from public.change_orders where id = t.co_id;
  select * into c from public.companies where id = co.company_id;
  select * into j from public.jobs where id = co.job_id;
  -- the client's language (rule 7): the job's client's primary person → the company's → en
  v_lang := coalesce((select p.preferred_language from public.customers cu join public.contacts p on p.id = cu.primary_contact_id
                       where cu.id = j.customer_id and cu.deleted_at is null and p.deleted_at is null), c.doc_language, 'en');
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
                                 'remaining_cents', v_note.amount_cents - v_note.refunded_cents - v_note.applied_cents, 'auto_credit', v_note.auto_credit,
                                 'applied_to', coalesce((select jsonb_agg(distinct i.number) from public.credit_applications a
                                                           join public.invoices i on i.id = a.invoice_id
                                                          where a.credit_note_id = v_note.id and a.voided_at is null and i.number is not null), '[]'::jsonb));
    end if;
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
    -- has signed (on_site / portal, or a signature added after the office's «yes»): never the signature or the name (#3797)
    'approval_method', case when co.status = 'approved' then co.approval_method end,
    'signed', co.status = 'approved' and exists (select 1 from public.change_order_approvals a
                                                 where a.change_order_id = co.id and a.company_id = co.company_id and a.decision = 'approved' and a.signature_svg is not null),
    'invoice', v_inv,
    'company', jsonb_build_object('name', coalesce(nullif(c.dba, ''), c.name), 'phone', c.phone));
end;
$$;
revoke all on function public.portal_change_order(text) from public, anon, authenticated;
grant execute on function public.portal_change_order(text) to anon, authenticated;

-- ---- 13. The new screen /credit-note/[id] (wave 3): its static segment joins the words a client error report keeps (the list
-- of 20261117940000 plus 'credit-note'; the guard apps/mobile/test/errorReport.test.ts). Same signature and revoke (rules 16, 18).
create or replace function app.client_error_route_words()
returns text[] language sql immutable set search_path = '' as $$
  select array['+not-found', 'auth', 'callback', 'calls', 'catalog', 'change-order', 'checklist', 'checklists', 'client', 'clients',
               'company', 'credit-note', 'delete-account', 'design-system', 'edit', 'estimate', 'estimates', 'expense', 'f', 'figures', 'files',
               'finance', 'help', 'import', 'imports', 'inbox', 'intake', 'invite', 'invoice', 'job', 'jobs', 'lead', 'leads',
               'legal', 'messages', 'module', 'modules', 'money', 'more', 'new', 'notifications', 'p', 'payments', 'plan',
               'profile', 'property', 'purchase-order', 'purchase-orders', 'receipt', 'reports', 'schedule', 'search', 'settings',
               'sign-in', 'signature', 'suppliers', 'tasks', 'team', 'templates', 'terms', 'today', 'trade', 'triage', 'visit',
               'visits', 'customer', 'customers', 'index']
$$;
revoke all on function app.client_error_route_words() from public, anon, authenticated;
