/**
 * «Приём заявок» on the server (docs/specs/34 PR 3; migration 20261108210000). These need the network: a link or a key
 * is made by the server and a held request becomes a lead there — not queued offline (like «Команда», 13 §3.13).
 * Only the owner / admin read and change the ways in; the office reads the journal and decides held requests (T112).
 */
import { endpointFromRow, eventFromRow, oldLinkState, signalFromRow, type IntakeEndpoint, type IntakeEvent, type IntakeSignal, type OldLink } from "@/features/intakeSettings";
import { selfAnswer, type SelfAnswer } from "@/features/thumbtackCheck";
import { SUPABASE_PUBLISHABLE_KEY } from "@/config/backend";
import { supabase } from "./client";
import { INTAKE_URL } from "./intake";

const call = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

/** at most 10 ways in per company (intake_endpoint_create refuses more) */
export async function listEndpoints(companyId: string): Promise<IntakeEndpoint[]> {
  const { data, error } = await supabase
    .from("intake_endpoints")
    .select("id, kind, public_token, token_hint, source_id, enabled, captcha_required, sms_consent_enabled, daily_limit, rotated_at, created_at, made_for")
    .eq("company_id", companyId).is("deleted_at", null).order("created_at");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => endpointFromRow(r as Record<string, unknown>));
}
/** the last 50 requests — the screen shows a journal, not an archive */
export async function listEvents(companyId: string): Promise<IntakeEvent[]> {
  const { data, error } = await supabase
    .from("intake_events")
    .select("id, endpoint_id, received_at, status, reason, lead_id, name:payload->>name, phone:payload->>phone, email:payload->>email, message:payload->>message")
    .eq("company_id", companyId).order("received_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => eventFromRow(r as Record<string, unknown>));
}
/** #5588 «the link works»: when something last came by each webhook, newest first; the office reads it too */
export async function listSignals(companyId: string): Promise<IntakeSignal[]> {
  const { data, error } = await supabase.from("intake_signals").select("endpoint_id, kind, at, by_old_link").eq("company_id", companyId).order("at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => signalFromRow(r as Record<string, unknown>));
}
/** the webhook's link before the present one: none, works or expired (owner / admin) */
export async function oldLink(endpointId: string): Promise<OldLink> {
  const { data, error } = await supabase.from("intake_endpoints").select("prev_valid_until").eq("id", endpointId).maybeSingle();
  if (error) throw new Error(error.message);
  return oldLinkState((data as { prev_valid_until?: string | null } | null)?.prev_valid_until, Date.now());
}
/** the old link still works: until when at most; null — it does not. Whether it ended or never was — `oldLink` */
export async function oldLinkUntil(endpointId: string): Promise<string | null> {
  const o = await oldLink(endpointId);
  return o.state === "works" ? (o.until ?? null) : null;
}
/** `madeFor` — the screen that makes it: the only moment this mark is given (#5582) */
export const createEndpoint = (companyId: string, kind: "form" | "webhook", sourceId: string, madeFor?: IntakeEndpoint["madeFor"]) =>
  call<{ id: string; token: string }>("intake_endpoint_create", { p_company_id: companyId, p_kind: kind, p_source_id: sourceId, ...(madeFor ? { p_made_for: madeFor } : {}) });
/** a new link / key. The old one stops at once; `keepOld` (a webhook, #5588) — it works until the first request by the new one, 30 days at most */
export const rotateEndpoint = (id: string, o: { keepOld?: boolean } = {}) =>
  call<{ id: string; token: string }>("intake_endpoint_rotate", { p_endpoint_id: id, ...(o.keepOld ? { p_stop_old: false } : {}) });
export const setEndpoint = (id: string, o: { enabled?: boolean; smsConsent?: boolean; /** spam protection (Turnstile), #3360 */ captcha?: boolean }) =>
  call<void>("intake_endpoint_set", {
    p_endpoint_id: id, p_enabled: o.enabled ?? null, p_sms_consent_enabled: o.smsConsent ?? null, p_captcha_required: o.captcha ?? null,
  });
/** no answer of …/lead-intake/check for this long — «Пока не проверено» */
const CHECK_CALL_MS = 15_000;
/** «Проверить» (#5663): is GoRix ready to take what comes by this way in. Asked with the person's own sign-in; writes nothing. Never throws */
export async function checkEndpoint(id: string): Promise<SelfAnswer> {
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SelfAnswer>((done) => {
    timer = setTimeout(() => (ctl.abort(), done("down")), CHECK_CALL_MS);
  });
  const ask = async (): Promise<SelfAnswer> => {
    const { data, error } = await supabase.auth.getSession();
    if (error) return "down";
    if (!data.session) return "gone";
    const res = await fetch(`${INTAKE_URL}/check`, {
      method: "POST",
      headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      signal: ctl.signal,
    });
    return selfAnswer(res.status, await res.json().catch(() => null));
  };
  try {
    return await Promise.race([ask().catch((): SelfAnswer => "down"), late]);
  } finally {
    clearTimeout(timer);
  }
}
/** the signals as the server has them when «Проверить» begins; null — no answer, for as long as the check itself is waited for */
export async function signalsNow(companyId: string): Promise<IntakeSignal[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), CHECK_CALL_MS); });
  try {
    return await Promise.race([listSignals(companyId).catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}
export const decideEvent = (id: string, accept: boolean) =>
  call<{ status: string; lead_id?: string }>("intake_event_decide", { p_event_id: id, p_accept: accept });
