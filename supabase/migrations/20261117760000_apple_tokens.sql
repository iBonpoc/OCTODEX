-- #3395, spec 52 §15.9 (K1): Sign in with Apple — the refresh token kept on the server so «Удалить аккаунт» can revoke it
-- at Apple (App Store 5.1.1(v), Apple TN3194).
--   * app.apple_tokens — one row per person: Apple's refresh token and the client_id it was issued for (the app's Bundle ID;
--     the site's Services ID with #3396). Only the edge functions touch it, through the three functions below.
--   * app.apple_token_tries — the last exchange try per person (apple-token: no more than once a minute).
--   * app.apple_revoke_failures — a revoke that did not go through: who, when, Apple's error word. Never the token.
--   * public.apple_token_try / apple_token_save / apple_token_get / apple_token_drop / apple_revoke_failed — service_role only (rule 18).
-- A passing trouble (timeout, network, 5xx) keeps the token row for a later try (security-check №1; the retry job — #3529).
-- The row is NOT erased by delete_account (the account's sign-in is soft-deleted, auth.users stays, so no cascade either):
-- delete-account reads it, revokes at Apple and only then drops it (step 2a) — a crash in between keeps the token for the repeat.
-- No Vault: Apple's refresh token only allows checking and revoking the Apple link, it opens no data (spec 52 §15.9 п.5).
-- Rule 16: only new objects.

create table if not exists app.apple_tokens (
  user_id       uuid primary key,
  client_id     text not null check (char_length(client_id) between 1 and 200),
  refresh_token text not null check (char_length(refresh_token) between 1 and 2000),
  updated_at    timestamptz not null default now()
);
revoke all on app.apple_tokens from public, anon, authenticated;
alter table app.apple_tokens enable row level security;
alter table app.apple_tokens force row level security;

create table if not exists app.apple_token_tries (
  user_id uuid primary key,
  at      timestamptz not null default now()
);
revoke all on app.apple_token_tries from public, anon, authenticated;
alter table app.apple_token_tries enable row level security;
alter table app.apple_token_tries force row level security;

create table if not exists app.apple_revoke_failures (
  id      bigint generated always as identity primary key,
  user_id uuid not null,
  at      timestamptz not null default now(),
  code    text not null check (char_length(code) between 1 and 60)
);
revoke all on app.apple_revoke_failures from public, anon, authenticated;
alter table app.apple_revoke_failures enable row level security;
alter table app.apple_revoke_failures force row level security;

-- Apple's error word, cleaned: letters, digits, «_ . -», up to 60; nothing left — «unknown» (the check never fails the caller)
create or replace function app.apple_error_code(p text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(left(regexp_replace(coalesce(p, ''), '[^a-z0-9_.-]', '', 'gi'), 60), ''), 'unknown');
$$;
revoke all on function app.apple_error_code(text) from public, anon, authenticated;

-- apple-token: may this person exchange a code now? true and the try is noted; false when the last try was under a minute ago
create or replace function public.apple_token_try(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  if p_user is null then return false; end if;
  insert into app.apple_token_tries as t (user_id, at) values (p_user, now())
  on conflict (user_id) do update set at = now() where t.at < now() - interval '1 minute'
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;

-- apple-token: the newest refresh token of the person (each Apple sign-in brings a new one and replaces the old)
create or replace function public.apple_token_save(p_user uuid, p_client_id text, p_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or coalesce(p_client_id, '') = '' or coalesce(p_token, '') = '' then
    raise exception 'apple_token_save: empty' using errcode = '22023';
  end if;
  -- a sign-in on another phone racing the deletion: an erased person gets no new token (code review №5)
  if exists (select 1 from public.users u where u.id = p_user and u.deleted_at is not null) then return; end if;
  insert into app.apple_tokens (user_id, client_id, refresh_token, updated_at) values (p_user, p_client_id, p_token, now())
  on conflict (user_id) do update set client_id = excluded.client_id, refresh_token = excluded.refresh_token, updated_at = now();
end $$;

-- delete-account step 2a: the token to revoke (no row — nothing to do)
create or replace function public.apple_token_get(p_user uuid)
returns table (client_id text, refresh_token text) language sql stable security definer set search_path = '' as $$
  select t.client_id, t.refresh_token from app.apple_tokens t where t.user_id = p_user;
$$;

-- delete-account step 2a, after Apple answered: the row goes; p_failed_code — Apple refused three times (its error code only)
create or replace function public.apple_token_drop(p_user uuid, p_failed_code text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from app.apple_tokens where user_id = p_user;
  delete from app.apple_token_tries where user_id = p_user;
  if p_failed_code is not null then
    insert into app.apple_revoke_failures (user_id, code) values (p_user, app.apple_error_code(p_failed_code));
  end if;
end $$;

-- delete-account step 2a, the tries ran out on a passing trouble: the row STAYS (a later try revokes it), the failure is noted
create or replace function public.apple_revoke_failed(p_user uuid, p_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  insert into app.apple_revoke_failures (user_id, code) values (p_user, app.apple_error_code(p_code));
end $$;

-- rule 18: nobody but the server
revoke all on function public.apple_token_try(uuid) from public, anon, authenticated;
revoke all on function public.apple_token_save(uuid, text, text) from public, anon, authenticated;
revoke all on function public.apple_token_get(uuid) from public, anon, authenticated;
revoke all on function public.apple_token_drop(uuid, text) from public, anon, authenticated;
revoke all on function public.apple_revoke_failed(uuid, text) from public, anon, authenticated;
grant execute on function public.apple_token_try(uuid) to service_role;
grant execute on function public.apple_token_save(uuid, text, text) to service_role;
grant execute on function public.apple_token_get(uuid) to service_role;
grant execute on function public.apple_token_drop(uuid, text) to service_role;
grant execute on function public.apple_revoke_failed(uuid, text) to service_role;
