-- Before #5330 (T807): a signature made when the copy was not kept (append-only: replica for the row it points to).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000005331', 'Upgrade Copy Co');
set session_replication_role = replica;
insert into public.change_order_approvals (id, company_id, change_order_id, decision, signer_name, signature_svg, esign_consent, channel, amount_cents)
values ('5acc0000-0000-4000-8000-000000005341', 'cacc0000-0000-4000-8000-000000005331', '5acc0000-0000-4000-8000-000000005344', 'approved', 'Old Client', 'M1 1 L2 2', true, 'portal', 100);
set session_replication_role = origin;
