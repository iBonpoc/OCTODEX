-- After #5330 (С6): a signature made before is as it was, its consent text «not given» — never guessed.
do $$ begin
  if (select count(*) from (
        select signer_name, signature_svg, esign_consent, consent_version, consent_lang, consent_text from public.estimate_approvals where id = '5acc0000-0000-4000-8000-000000005330'
        union all
        select signer_name, signature_svg, esign_consent, consent_version, consent_lang, consent_text from public.change_order_approvals where id = '5acc0000-0000-4000-8000-000000005331') x
       where (signer_name, signature_svg, esign_consent) = ('Old Client', 'M1 1 L2 2', true) and num_nonnulls(consent_version, consent_lang, consent_text) = 0) <> 2 then
    raise exception 'upgrade: a signature made before the migration stays as it was, the consent shown not known';
  end if;
end $$;
delete from app.company_numbering where company_id = 'cacc0000-0000-4000-8000-000000005330';
set session_replication_role = replica;  -- the approvals are append-only (their trigger)
delete from public.estimate_approvals where id = '5acc0000-0000-4000-8000-000000005330';
delete from public.change_order_approvals where id = '5acc0000-0000-4000-8000-000000005331';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000005330';
set session_replication_role = default;
\echo 'upgrade 20261226330000_consent_shown ok'
