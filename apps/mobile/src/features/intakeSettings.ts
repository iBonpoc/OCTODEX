/**
 * «Компания → Лиды → Приём заявок» (step 16, docs/specs/34-lead-intake.md §3в, PR 3): pure rules of the settings screen.
 * A way in is a company's request form (its public link /f/<token>) or a webhook key for Zapier / Make (shown once).
 * The form takes requests only when the operator set the function's secret INTAKE_IP_SECRET — the screen says so in words.
 */
import type { StatusName } from "@octo/design-tokens";
import type { DictKey } from "@/i18n";

export interface IntakeEndpoint {
  id: string;
  kind: "form" | "webhook";
  publicToken?: string;
  tokenHint: string;
  sourceId: string;
  enabled: boolean;
  smsConsent: boolean;
  captcha: boolean;
  dailyLimit: number;
  rotatedAt?: string;
  createdAt?: string;
  /** whose screen made it; none — a form, a key for Zapier. Given by the server when it is made, never changed (#5582) */
  madeFor?: "thumbtack";
}
export interface IntakeEvent {
  id: string;
  endpointId: string;
  at: string;
  status: "accepted" | "merged" | "held" | "rejected" | "invalid";
  reason?: string;
  leadId?: string;
  name?: string;
  phone?: string;
  email?: string;
  message?: string;
}

/** #5588: when something last came by a webhook's link, by kind (public.intake_signals). No row — nothing has come yet */
export interface IntakeSignal {
  endpointId: string;
  /** unknown — something came and could not be read (a line in the journal has the reason): not «works» */
  kind: "lead" | "message" | "review" | "other" | "unknown";
  at: string;
  /** it came by the link before the present one (the new one is not used yet) */
  byOldLink?: boolean;
}
/** the webhook's link before the present one: none — there is no such; works — until `until` at most, while nothing came by the new one;
 *  expired — it ended (the term, or the webhook was switched off) and nothing has come by the new one: no link is known to work */
export interface OldLink {
  state: "none" | "works" | "expired";
  until?: string;
}
export function oldLinkState(until: string | null | undefined, now: number): OldLink {
  return until ? { state: Date.parse(until) > now ? "works" : "expired", until } : { state: "none" };
}

/** the page a homeowner opens; works from the app's own site (the same one the client estimate page /p/ uses) */
export const formLink = (origin: string, token: string) => `${origin.replace(/\/+$/, "")}/f/${token}`;

/**
 * #3074 «Открыть форму ›» and «Поделиться» by the form's state (as «Preview form» of Jobber / Housecall Pro, but inside the app):
 * on — the page opens here as the homeowner sees it, in preview (nothing can be sent from it), and the link may be shared;
 * off — the page would say «not available»: the row says the form is off and opens nothing, sharing warns instead of handing
 * out a dead link. No form (or no link yet) — nothing to open or share.
 */
export function formPreview(form: { enabled: boolean; publicToken?: string | null } | undefined): { href: string | null; off: boolean } {
  if (!form?.publicToken) return { href: null, off: false };
  return form.enabled ? { href: `/f/${form.publicToken}?preview=1`, off: false } : { href: null, off: true };
}

/**
 * The code for the contractor's own site: a plain link that opens the page in a new tab (no iframe: the app's site sets
 * no per-page frame rules, spec 34 §3в). Only the escaped link and the words go in: nothing to break their page.
 */
export function siteSnippet(link: string, label: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(label)}</a>`;
}

export type Readiness = "checking" | "unknown" | "noSecret" | "none" | "off" | "on" | "held" | "notMine";
/**
 * One line on top of the screen (the director's rule 08.11: a form without the IP secret is never silently «on»):
 * unknown — the function did not answer (offline); noSecret — the operator has not set INTAKE_IP_SECRET, the form takes
 * nothing; none — no form yet; off — switched off; on — takes requests; held — the form asks for a captcha the server cannot
 * check (no TURNSTILE_SECRET): every request waits in the journal for a person (#2012), never a silent «on». With the secret the
 * page shows Cloudflare Turnstile and an answered request is taken as usual (#3313).
 */
export function readiness(status: { ipSecret: boolean; captchaSecret?: boolean } | null | undefined, form: IntakeEndpoint | undefined, director = true): Readiness {
  if (status === undefined) return "checking"; // the function has not answered yet — not «no connection»
  if (!status) return "unknown";
  if (!status.ipSecret) return "noSecret";
  if (!director) return "notMine"; // the office does not read the ways in (owner / admin only): never «no form»
  if (!form) return "none";
  if (!form.enabled) return "off";
  return form.captcha && !status.captchaSecret ? "held" : "on";
}
export const READINESS_TONE: Record<Readiness, StatusName> = { checking: "neutral", unknown: "neutral", noSecret: "bad", none: "neutral", off: "warn", on: "ok", held: "warn", notMine: "neutral" };

/** held requests first (they wait for a decision), newest first */
export const heldFirst = (events: IntakeEvent[]) =>
  [...events].sort((a, b) => Number(b.status === "held") - Number(a.status === "held") || b.at.localeCompare(a.at));

/** the person of a request, from its kept fields (the database clears them after 30 / 90 days) */
export function eventFromRow(r: Record<string, unknown>): IntakeEvent {
  // only the four fields the screen shows are read (name:payload->>name …): no address or utm in the office's memory
  const s = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  return {
    id: String(r.id), endpointId: String(r.endpoint_id), at: String(r.received_at),
    status: r.status as IntakeEvent["status"], reason: s(r.reason), leadId: s(r.lead_id),
    name: s(r.name), phone: s(r.phone), email: s(r.email), message: s(r.message),
  };
}
/** a kind this build does not know (a newer server) is still «something came» */
export function signalFromRow(r: Record<string, unknown>): IntakeSignal {
  const kind = (["lead", "message", "review", "unknown"] as const).find((k) => k === r.kind) ?? "other";
  return { endpointId: String(r.endpoint_id), kind, at: String(r.at), ...(r.by_old_link === true ? { byOldLink: true } : {}) };
}
export function endpointFromRow(r: Record<string, unknown>): IntakeEndpoint {
  return {
    id: String(r.id), kind: r.kind === "webhook" ? "webhook" : "form",
    publicToken: typeof r.public_token === "string" ? r.public_token : undefined,
    tokenHint: String(r.token_hint ?? ""), sourceId: String(r.source_id), enabled: r.enabled === true,
    smsConsent: r.sms_consent_enabled === true, captcha: r.captcha_required === true,
    dailyLimit: Number(r.daily_limit ?? 100), rotatedAt: typeof r.rotated_at === "string" ? r.rotated_at : undefined,
    createdAt: typeof r.created_at === "string" ? r.created_at : undefined,
    madeFor: r.made_for === "thumbtack" ? "thumbtack" : undefined,
  };
}

/** the words of a held request's reason; a reason this build does not know (a newer server) says «Заявка отложена», never its key */
const HELD_REASONS = ["ip_limit", "daily_limit", "too_fast", "no_ip", "old_link", "net_limit", "no_captcha"] as const;
export function heldReasonKey(reason: string | null | undefined): DictKey {
  return (HELD_REASONS as readonly string[]).includes(reason ?? "") ? (`intake.set.reason.${reason}` as DictKey) : "intake.set.reason.other";
}
