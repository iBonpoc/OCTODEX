-- Before #5330: two signatures made when nobody kept which consent was shown (a signature is append-only: replica for the rows it points to).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000005330', 'Upgrade Consent Co');
set session_replication_role = replica;
insert into public.estimate_approvals (id, company_id, estimate_id, decision, signer_name, signature_svg, esign_consent, channel, party)
values ('5acc0000-0000-4000-8000-000000005330', 'cacc0000-0000-4000-8000-000000005330', '5acc0000-0000-4000-8000-000000005333', 'approved', 'Old Client', 'M1 1 L2 2', true, 'portal', 'customer');
insert into public.change_order_approvals (id, company_id, change_order_id, decision, signer_name, signature_svg, esign_consent, channel, amount_cents)
values ('5acc0000-0000-4000-8000-000000005331', 'cacc0000-0000-4000-8000-000000005330', '5acc0000-0000-4000-8000-000000005334', 'approved', 'Old Client', 'M1 1 L2 2', true, 'portal', 100);
set session_replication_role = origin;
