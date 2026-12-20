-- #4929 + #4930 (security-check on #4928, #4901 PR1): the language of the profile.
--  * #4929: erasing an account anonymised the name, email, phone and avatar but kept public.users.locale — since #4928 the app writes
--    it, and the language says where a person comes from (not who, but more than needed). app.erase_account now sets locale = 'en'
--    (the column default) and its postcondition checks it. The body is the last version (20261117200000) with that one change.
--  * #4930: the sign-up trigger took locale from raw_user_meta_data (set by the client) without a check: a value outside en/es/ru
--    broke the column's check and the whole sign-up failed. Now a value outside the list becomes 'en'.
-- Rule 16: two function bodies replaced (same signatures, same rights). Rule 18: revoke repeated, no grant (nobody calls them).

create or replace function app.erase_account(p_uid uuid, p_close_companies uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := p_uid;
  v_gone text;
  v_last uuid[];
  v_c uuid;
  v_mids uuid[];
  v_avatar uuid;
begin
  -- lock, in one order (by id), every owner of my companies and every row of mine: two owners leaving at once, or a
  -- transfer meanwhile, cannot leave a company without an owner (security-check 7а-2 №5)
  perform 1 from public.memberships m
   where m.company_id in (select x.company_id from public.memberships x where x.user_id = v_me)
     and (m.role = 'owner' or m.user_id = v_me)
   order by m.id for update;
  -- 50-2: my membership ids, before anything is written (the journal job redacts the person's rows by them)
  select coalesce(array_agg(m.id), '{}') into v_mids from public.memberships m where m.user_id = v_me;
  -- 50-3: the profile picture's file, before the profile is anonymised (the job queues the object for the Storage API)
  select u.avatar_file_id into v_avatar from public.users u where u.id = v_me;
  -- after the locks: the companies where I am the last active owner
  select coalesce(array_agg(mine.company_id), '{}') into v_last
    from public.memberships mine
   where mine.user_id = v_me and mine.role = 'owner' and mine.status = 'active' and mine.deleted_at is null
     and not exists (select 1 from public.memberships o where o.company_id = mine.company_id and o.role = 'owner'
                       and o.status = 'active' and o.deleted_at is null and o.user_id <> v_me);
  foreach v_c in array v_last loop
    -- an active admin is there: hand the company over first, it is never closed under them (review #214 №2)
    if exists (select 1 from public.memberships a join public.users u on u.id = a.user_id
                where a.company_id = v_c and a.role = 'admin' and a.status = 'active' and a.deleted_at is null
                  and u.deleted_at is null) then
      raise exception 'transfer the company first' using errcode = 'OD001', detail = v_c::text;
    end if;
    if not (v_c = any (coalesce(p_close_companies, '{}'))) then
      raise exception 'the company keeps at least one active owner' using errcode = 'OD001', detail = v_c::text;
    end if;
  end loop;
  v_gone := 'deleted+' || v_me::text || '@deleted.invalid';

  perform set_config('app.accepting_invite', 'on', true);
  -- the companies closed with the account: nobody works in them any more, their records are kept
  if cardinality(v_last) > 0 then
    update public.companies set closed_at = now() where id = any (v_last) and closed_at is null;
    update public.memberships set status = 'deleted', deleted_at = now(), share_location = false
     where company_id = any (v_last) and user_id <> v_me and status <> 'deleted';
    update public.invitations set status = 'revoked', updated_at = now()
     where company_id = any (v_last) and status = 'pending';
  end if;
  perform set_config('app.accepting_invite', '', true);

  -- invitations: the ones I sent and the ones to my email stop working; the accepted ones forget my email and name
  update public.invitations set status = 'revoked', updated_at = now()
   where status = 'pending' and invited_by = v_me;
  -- the ones TO me: revoked and they forget my email and name (security-check №6)
  update public.invitations set status = case when status = 'pending' then 'revoked' else status end,
         email = v_gone, name = null, updated_at = now()
   where email = (select lower(u.email) from auth.users u where u.id = v_me) and accepted_by is distinct from v_me;
  update public.invitations set email = v_gone, name = null, updated_at = now() where accepted_by = v_me;
  -- unlinked: the company keeps its contact row and its settings, not the link to me
  update public.company_contacts set user_id = null where user_id = v_me;
  update public.companies set lead_default_assignee_id = null where lead_default_assignee_id = v_me;
  -- my active signature is never put on a new document; the signed documents keep theirs (business record)
  update public.member_signatures set revoked_at = now() where user_id = v_me and revoked_at is null;
  -- my private notes: nobody else may read them, ever
  delete from public.notes where created_by = v_me and visibility = 'private';
  -- my own rows (member_prefs; 7б-2: user_locations)
  perform app.erase_personal_rows(v_me);
  -- the proof of the consent stays, without the IP
  perform set_config('app.erasing_user', 'on', true);
  update public.legal_acceptance set ip = null, ip_raw = null where user_id = v_me and (ip is not null or ip_raw is not null);
  perform set_config('app.erasing_user', '', true);
  -- my memberships: deleted; what was about me goes (last of the writes: until here I am still a member — the writes
  -- above never depend on BYPASSRLS ordering, security-check 7а-2a №3)
  perform set_config('app.accepting_invite', 'on', true);
  update public.memberships
     set status = 'deleted', deleted_at = now(), share_location = false, title = null, his_registration_number = null, color = null
   where user_id = v_me and status <> 'deleted';
  perform set_config('app.accepting_invite', '', true);
  -- the profile: anonymised (the business records point to it); the sign-in is closed by Auth (the edge function)
  update public.users
     set full_name = 'Deleted user', email = v_gone, phone = null, avatar_file_id = null, last_active_company_id = null,
         locale = 'en', deleted_at = now()
   where id = v_me;

  -- postconditions: under FORCE RLS a write can pass with 0 rows — check, never trust (security-check 7а-2 №4)
  if exists (select 1 from public.memberships where user_id = v_me and status <> 'deleted')
     or exists (select 1 from public.member_prefs where user_id = v_me)
     or exists (select 1 from public.company_contacts where user_id = v_me)
     or exists (select 1 from public.companies where lead_default_assignee_id = v_me)
     or exists (select 1 from public.notes where created_by = v_me and visibility = 'private')
     or exists (select 1 from public.member_signatures where user_id = v_me and revoked_at is null)
     or exists (select 1 from public.legal_acceptance where user_id = v_me and (ip is not null or ip_raw is not null))
     or exists (select 1 from public.invitations where status = 'pending' and (invited_by = v_me or email = v_gone))
     or not exists (select 1 from public.users where id = v_me and deleted_at is not null and email = v_gone and locale = 'en') then
    raise exception 'account deletion incomplete';
  end if;
  -- 50-2 (spec 50 §3.2, С1а): the rest of the erasure waits in a small queue and is done by app.erase_queue_run(); nothing in it
  -- can roll the deletion back (the row is the only new write here)
  insert into app.erase_queue (user_id, membership_ids, avatar_file_id) values (v_me, v_mids, v_avatar) on conflict (user_id) do nothing;
  return jsonb_build_object('deleted', true, 'repeat', false, 'closed_companies', to_jsonb(v_last));
end;
$$;
revoke all on function app.erase_account(uuid, uuid[]) from public, anon, authenticated;

create or replace function app.tg_handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users (id, email, full_name, locale)
  values (new.id, new.email,
          coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), new.email),
          case when new.raw_user_meta_data ->> 'locale' in ('en', 'es', 'ru') then new.raw_user_meta_data ->> 'locale' else 'en' end)
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function app.tg_handle_new_auth_user() from public, anon, authenticated;
