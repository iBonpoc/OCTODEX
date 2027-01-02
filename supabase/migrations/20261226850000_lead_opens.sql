-- #5646 (docs/specs/98): «открыл окно» — не «отправил». A row says that a person opened an SMS, a letter, a call or a marketplace
-- for a lead; it is NOT a contact event, so tg_lead_first_response never sees it. Whether the question still hangs is worked out by
-- the app from what else the lead has — nothing here is ever changed, only added (and taken back by its author).
create table public.lead_opens (
  id         uuid primary key default public.uuid_generate_v7(),
  company_id uuid not null references public.companies (id) on delete cascade,
  lead_id    uuid not null,
  member_id  uuid not null default auth.uid(),
  channel    text not null check (channel in ('sms', 'email', 'call', 'marketplace')),
  opened_at  timestamptz not null default now(),
  contact_id uuid,                                              -- whom of the lead's people it was for
  body       text check (char_length(body) <= 4000),            -- the words of the message, for the event once confirmed
  remind     boolean not null default false,                    -- it was opened as a reminder
  foreign key (company_id, lead_id) references public.leads (company_id, id) on delete cascade
);
create index lead_opens_lead_idx on public.lead_opens (company_id, lead_id);

create trigger t00_tariff_guard before insert or update or delete on public.lead_opens
  for each row execute function app.tg_tariff_guard();
create trigger t11_company_id_immutable before update on public.lead_opens
  for each row execute function app.tg_company_id_immutable();

alter table public.lead_opens enable row level security;
alter table public.lead_opens force row level security;
revoke all on public.lead_opens from public, anon, authenticated;
grant select, delete on public.lead_opens to authenticated;
grant insert (id, company_id, lead_id, channel, opened_at, contact_id, body, remind) on public.lead_opens to authenticated;

-- who sees the lead sees what was opened for it («Alex открыл SMS 2:14 PM»); writes and takes back only the author, as himself
create policy lead_opens_select on public.lead_opens for select to authenticated
  using (app.can_see_lead(lead_id));
create policy lead_opens_insert on public.lead_opens for insert to authenticated
  with check (member_id = auth.uid() and app.can_see_lead(lead_id));
create policy lead_opens_delete on public.lead_opens for delete to authenticated
  using (member_id = auth.uid() and app.can_see_lead(lead_id));

-- under FORCE RLS the server's own functions (the Trash trigger) pass by these — also where the owner has no BYPASSRLS
create policy lead_opens_select_server on public.lead_opens for select to postgres using (current_user not in ('authenticated', 'anon'));
create policy lead_opens_delete_server on public.lead_opens for delete to postgres using (current_user not in ('authenticated', 'anon'));

-- a phone's clock may run ahead: «after the opening» is compared with the server's events
create function app.tg_lead_open_clock() returns trigger language plpgsql set search_path = '' as $$
begin
  new.opened_at := least(new.opened_at, now());
  return new;
end $$;
revoke all on function app.tg_lead_open_clock() from public, anon, authenticated;
create trigger t20_lead_open_clock before insert on public.lead_opens for each row execute function app.tg_lead_open_clock();

-- a lead in the Trash asks nothing, and does not ask again when it is brought back
create function app.tg_lead_opens_trashed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.lead_opens where company_id = new.company_id and lead_id = new.id;
  return null;
end $$;
revoke all on function app.tg_lead_opens_trashed() from public, anon, authenticated;
create trigger t95_lead_opens_trashed after update of deleted_at on public.leads
  for each row when (old.deleted_at is null and new.deleted_at is not null) execute function app.tg_lead_opens_trashed();
