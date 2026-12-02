-- #3131 PR-2a (spec 82 §4.1, §4.2, §6; the implementation plan and its review in #3131): «Доп. работы» (change orders) —
-- the tables, the job's sum of approved change orders, the company's consent setting, the status moves, who reads what.
-- The functions that write them are the next migration (20261117840000_change_order_functions.sql).
--
-- * public.change_orders — a change order of a job: CO-NNNN (the company's numbering, doc_type 'change_order' — allowed
--   since 20261105010000) and seq «Доп. работы №N» inside the job, both given by the server on the first save (two phones
--   offline never make two «№1»: unique (job_id, seq), the job locked while it is given). doc = the lines and the tax
--   snapshot without any cost; amount_cents / tax_cents may be < 0 (a line taken off). billed_invoice_id — the invoice the
--   approval changed or made (the unpaid final, or a new progress one when the final is paid in full; the leader's decision
--   02.12, #3131 question 1 — the spec's «не заводим» is corrected by a docs PR).
-- * public.change_order_line_costs — the cost of a change order's lines (as estimate_line_costs): only who sees costs reads it.
-- * public.change_order_approvals — append-only: how the client agreed (manual «Клиент согласился», on_site signature,
--   portal later — PR-2b), the signature, the ESIGN consent, the document's hash, ip, user agent; only the office reads it.
-- * jobs.co_total_cents / co_tax_cents — Σ of the approved change orders (written only by change_order_approve; the app
--   keeps them as they are — t14). The contract = the base (the signed estimate or the job's lines) + co_total_cents.
-- * companies.co_consent — «Доп. работы: согласие клиента»: verbal (default) or signature (manual approval refused).
-- * app.status_transitions 'change_order': draft → sent → approved / declined; sent → draft (link revoked); draft →
--   approved (on site). approved and declined are final.
-- Rule 16: only additions (three tables, three columns, rows of the transitions table). Old app versions read none of it.
-- New tables: revoke all from anon, authenticated, then select only; every write is a function's (security definer).
-- Tests: supabase/tests/core_rls.sql T500–T514.
-- Words (founder 02.12.2026, #2521 comment 7341521363; #2934: «договор мы не меняем, мы меняем только estimate invoice»): the
-- signed estimate (the contract) never changes — a change order is an «extra estimate» («Доп. работы №N к смете EST-…») and
-- changes the invoice. «The contract» in these comments is only the job's sum (jobs.contract_total_cents = the estimate or
-- the job's lines + approved change orders), shown to people as «Смета + доп. работы»; no text here says «изменение к договору».

-- ---- the job's sum of approved change orders; the company's setting ---------------------------------------------------
alter table public.jobs add column if not exists co_total_cents bigint not null default 0;
alter table public.jobs add column if not exists co_tax_cents bigint not null default 0;
grant select (co_total_cents, co_tax_cents) on public.jobs to authenticated;

alter table public.companies add column if not exists co_consent text not null default 'verbal'
  check (co_consent in ('verbal', 'signature'));
grant select (co_consent), update (co_consent) on public.companies to authenticated;

-- ---- change orders ------------------------------------------------------------------------------------------------
create table if not exists public.change_orders (
  id                uuid primary key default public.uuid_generate_v7(),
  company_id        uuid not null references public.companies (id),
  job_id            uuid not null,
  number            text not null,
  seq               integer not null check (seq > 0),
  reason            text check (reason is null or char_length(reason) <= 1000),
  doc               jsonb not null default '{}'::jsonb,
  amount_cents      bigint not null default 0,
  tax_cents         bigint not null default 0,
  status            text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'declined')),
  approval_method   text check (approval_method in ('manual', 'on_site', 'portal')),
  approved_at       timestamptz,
  approved_by       uuid,
  signer_name       text check (signer_name is null or char_length(signer_name) <= 120),
  declined_at       timestamptz,
  declined_reason   text check (declined_reason is null or char_length(declined_reason) <= 1000),
  billed_invoice_id uuid,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  deleted_at timestamptz, row_version bigint not null default 1,
  unique (company_id, id),
  unique (company_id, number),
  unique (job_id, seq),
  foreign key (company_id, job_id) references public.jobs (company_id, id),
  foreign key (company_id, billed_invoice_id) references public.invoices (company_id, id),
  check (status <> 'approved' or (approval_method is not null and approved_at is not null))
);
create index if not exists change_orders_job_idx on public.change_orders (company_id, job_id);
create index if not exists change_orders_billed_invoice_idx on public.change_orders (company_id, billed_invoice_id) where billed_invoice_id is not null;

create table if not exists public.change_order_line_costs (
  change_order_id           uuid not null,
  company_id                uuid not null references public.companies (id),
  line_id                   text not null check (char_length(line_id) between 1 and 64),
  unit_cost_cents           bigint not null default 0,
  unit_material_cost_cents  bigint,
  purchase_tax_bps          integer check (purchase_tax_bps is null or purchase_tax_bps between 0 and 10000),
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid,
  deleted_at timestamptz, row_version bigint not null default 1,
  primary key (change_order_id, line_id),
  foreign key (company_id, change_order_id) references public.change_orders (company_id, id)
);
create index if not exists change_order_line_costs_company_idx on public.change_order_line_costs (company_id, change_order_id);

create table if not exists public.change_order_approvals (
  id               uuid primary key default public.uuid_generate_v7(),
  company_id       uuid not null references public.companies (id),
  change_order_id  uuid not null,
  decision         text not null default 'approved' check (decision in ('approved', 'declined')),
  channel          text not null check (channel in ('manual', 'on_site', 'portal')),
  signer_name      text check (signer_name is null or char_length(signer_name) <= 120),
  signature_svg    text check (signature_svg is null or octet_length(signature_svg) <= 65536),
  esign_consent    boolean not null default false,
  document_hash    text,
  amount_cents     bigint not null,
  ip               inet,
  user_agent       text check (user_agent is null or char_length(user_agent) <= 500),
  signed_at        timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  created_by       uuid,
  unique (company_id, id),
  foreign key (company_id, change_order_id) references public.change_orders (company_id, id),
  check (channel = 'manual' or decision = 'declined' or (signature_svg is not null and esign_consent))
);
create index if not exists change_order_approvals_co_idx on public.change_order_approvals (company_id, change_order_id);

select app.attach_standard_triggers('public.change_orders');
select app.attach_standard_triggers('public.change_order_line_costs');
create trigger t01_append_only before update or delete on public.change_order_approvals
  for each row execute function app.tg_append_only();
create trigger t11_company_id_immutable before update on public.change_order_approvals
  for each row execute function app.tg_company_id_immutable();

-- ---- status moves (spec 82 §4.2) -------------------------------------------------------------------------------------
insert into app.status_transitions (entity_type, from_status, to_status) values
  ('change_order', 'draft', 'sent'),
  ('change_order', 'draft', 'approved'),
  ('change_order', 'sent', 'approved'),
  ('change_order', 'sent', 'declined'),
  ('change_order', 'sent', 'draft')
on conflict do nothing;
create trigger t30_guard_status before update on public.change_orders
  for each row execute function app.tg_guard_status('change_order');
create trigger t80_status_event after insert or update of status on public.change_orders
  for each row execute function app.tg_status_event('change_order');

-- ---- who reads what -------------------------------------------------------------------------------------------------
-- a tech on a visit of his on the job (spec 82 §2.2 п.8, review п.9: is_visit_assignee); the app never calls it
create or replace function app.change_order_tech_job(p_job uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  -- a visit that still counts (not cancelled / no-show, within the tech's window: app.tech_visit_counts) — security-check п.2
  select exists (select 1 from public.visits v where v.job_id = p_job and v.deleted_at is null and app.is_visit_assignee(v.id)
                   and app.tech_visit_counts(v.id));
$$;
revoke all on function app.change_order_tech_job(uuid) from public, anon, authenticated;
grant execute on function app.change_order_tech_job(uuid) to authenticated;   -- the policy runs as the reader

-- sales: a job of his deal (the estimate of the job is his — app.sales_deal_estimate, as his invoices)
create or replace function app.change_order_sales_job(p_job uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jobs j where j.id = p_job and j.estimate_id is not null and app.sales_deal_estimate(j.estimate_id));
$$;
revoke all on function app.change_order_sales_job(uuid) from public, anon, authenticated;
grant execute on function app.change_order_sales_job(uuid) to authenticated;

alter table public.change_orders enable row level security;
alter table public.change_orders force row level security;
alter table public.change_order_line_costs enable row level security;
alter table public.change_order_line_costs force row level security;
alter table public.change_order_approvals enable row level security;
alter table public.change_order_approvals force row level security;

create policy change_orders_select on public.change_orders for select using (
  app.has_role(company_id, array['owner', 'admin', 'office'])
  or (deleted_at is null and app.has_role(company_id, array['sales']) and app.change_order_sales_job(job_id))
  or (deleted_at is null and app.has_role(company_id, array['tech']) and app.change_order_tech_job(job_id))
);
create policy change_order_line_costs_select on public.change_order_line_costs for select using (app.can_view_costs(company_id));
create policy change_order_approvals_select on public.change_order_approvals for select using (
  app.has_role(company_id, array['owner', 'admin', 'office'])
);

revoke all on public.change_orders, public.change_order_line_costs, public.change_order_approvals from anon, authenticated;
grant select on public.change_orders, public.change_order_line_costs, public.change_order_approvals to authenticated;
