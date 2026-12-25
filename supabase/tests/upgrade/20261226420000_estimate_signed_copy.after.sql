-- After #5384 (С3): a signature made before is as it was, its copy «not kept» — never guessed.
do $$ begin
  if not exists (select 1 from public.estimate_approvals where id = '5acc0000-0000-4000-8000-000000005384'
                    and (signer_name, signature_svg, esign_consent) = ('Old Client', 'M1 1 L2 2', true) and signed_copy is null) then
    raise exception 'upgrade: a signature made before the migration stays as it was, without a copy';
  end if;
end $$;
delete from app.company_numbering where company_id = 'cacc0000-0000-4000-8000-000000005384';
set session_replication_role = replica;  -- the approvals are append-only (their trigger)
delete from public.estimate_approvals where id = '5acc0000-0000-4000-8000-000000005384';
delete from public.companies where id = 'cacc0000-0000-4000-8000-000000005384';
set session_replication_role = default;
\echo 'upgrade 20261226420000_estimate_signed_copy ok'
