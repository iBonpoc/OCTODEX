-- #3360 (after #3313 / PR #3354): spam protection on the request form is on by default. The page /f/ now shows Cloudflare
-- Turnstile when the form asks for a captcha; before this every form had captcha_required = false and no switch, so nobody
-- saw the widget (founder 01.12.2026, #3313: «Защита от спама. Да»).
-- Only forms: app.intake_lead holds a request with no «ok» captcha whatever the endpoint's kind — a webhook (Zapier) has no
-- widget, so the column's default stays false and a new FORM row is switched on here.
-- A request without an answer (a PR preview, a blocked or slow widget, Cloudflare down — #2080) is still held for a person
-- with its fields (held / no_captcha), never lost. The company switches it off in «Приём заявок» (intake_endpoint_set).
-- Rule 16: data only (no rename, no drop). Test: supabase/tests/core_rls.sql T477.

-- the table's rights exactly as they were (migration 20261108210000, the last one to grant on it): this block changes
-- nothing — it is the rule of every new migration (CLAUDE.md «revoke all … then the minimal grant»)
revoke all on public.intake_endpoints from anon, authenticated;
grant select (id, company_id, kind, public_token, token_hint, source_id, service_category_id, enabled, captcha_required,
              sms_consent_enabled, daily_limit, rotated_at, created_at, updated_at, deleted_at)
  on public.intake_endpoints to authenticated;

create or replace function app.tg_intake_form_captcha()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.kind = 'form' then new.captcha_required := true; end if;
  return new;
end;
$$;
revoke all on function app.tg_intake_form_captcha() from public, anon, authenticated;

drop trigger if exists t05_intake_form_captcha on public.intake_endpoints;
create trigger t05_intake_form_captcha before insert on public.intake_endpoints
  for each row execute function app.tg_intake_form_captcha();

-- the forms that already exist: on, as a new one (a small table — one row per company and kind)
update public.intake_endpoints set captcha_required = true where kind = 'form' and not captcha_required;
