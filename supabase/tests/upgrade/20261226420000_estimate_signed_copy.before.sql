-- Before #5384 (T811): the client's signature on an estimate made when the copy was not kept (append-only: replica for the rows it points to).
insert into public.companies (id, name) values ('cacc0000-0000-4000-8000-000000005384', 'Upgrade Estimate Copy Co');
set session_replication_role = replica;
insert into public.estimate_approvals (id, company_id, estimate_id, version_id, option_id, decision, signer_name, signature_svg, esign_consent, channel)
values ('5acc0000-0000-4000-8000-000000005384', 'cacc0000-0000-4000-8000-000000005384', '5acc0000-0000-4000-8000-000000005385', '5acc0000-0000-4000-8000-000000005386', '5acc0000-0000-4000-8000-000000005387',
        'approved', 'Old Client', 'M1 1 L2 2', true, 'portal');
set session_replication_role = origin;
