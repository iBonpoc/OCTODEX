-- #5582: who a way in was made for. The screen «Thumbtack» knows its own webhooks by this mark (a key made for Zapier with the same source has
-- none); the consent switch of SMS is a legal fact and is never a mark.
-- * public.intake_endpoints.made_for — null (every row of today, a form, a key for Zapier) or 'thumbtack', a webhook only. The owner and the admin read it.
-- * It is given once, when the way in is made: intake_endpoint_create(company, kind, source, made_for). intake_endpoint_set and intake_endpoint_rotate do not touch it.
-- * The three-argument function (the app of today) stays and makes a way in without a mark. The new argument has no default: two functions never fit one call.
-- Rule 16: a column and a function are added, no row is changed.
set local lock_timeout = '5s';

alter table public.intake_endpoints
  add column made_for text check (made_for in ('thumbtack')),
  add constraint intake_endpoints_made_for_webhook check (made_for is null or kind = 'webhook');
-- the other columns keep the rights of 20261226720000
grant select (made_for) on public.intake_endpoints to authenticated;

-- the body of 20261108210000 and the mark
create function public.intake_endpoint_create(p_company_id uuid, p_kind text, p_source_id uuid, p_made_for text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_token text; v_id uuid;
begin
  if not app.has_role(p_company_id, array['owner', 'admin']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('form', 'webhook') then raise exception 'bad kind' using errcode = '22023'; end if;
  if p_made_for is not null and (p_made_for <> 'thumbtack' or p_kind <> 'webhook') then
    raise exception 'bad made_for' using errcode = '22023';
  end if;
  if (select count(*) from public.intake_endpoints where company_id = p_company_id and deleted_at is null) >= 10 then
    raise exception 'too many ways in' using errcode = '54000';
  end if;
  v_token := app.intake_new_token(p_kind);
  insert into public.intake_endpoints (company_id, kind, token_hash, public_token, token_hint, source_id, made_for)
  values (p_company_id, p_kind, app.sha256_hex(v_token), case when p_kind = 'form' then v_token end, right(v_token, 4), p_source_id, p_made_for)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'token', v_token);
end;
$$;
revoke all on function public.intake_endpoint_create(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.intake_endpoint_create(uuid, text, uuid, text) to authenticated;

-- the app of today: no mark
create or replace function public.intake_endpoint_create(p_company_id uuid, p_kind text, p_source_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.intake_endpoint_create(p_company_id, p_kind, p_source_id, null);
$$;
revoke all on function public.intake_endpoint_create(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.intake_endpoint_create(uuid, text, uuid) to authenticated;
