/**
 * «Приём заявок» on the server (step 16, docs/specs/34-lead-intake.md §3, §3а). Pure: no Deno, no network — the Deno entry
 * (index.ts) passes the real clients; vitest passes fakes (apps/mobile/test/leadIntakeFn.test.ts).
 *
 * Three doors, one function (verify_jwt = false: a homeowner and Zapier have no JWT):
 * - GET  ?t=<form token>  → what the request page shows (company name, its kinds of work, the switches); an unknown or
 *   switched-off token gets the same empty answer.
 * - POST {t, …fields}     → a request from the page /f/<token> (only from the app's own origins). The answer is ALWAYS the
 *   same {ok: true} after a minimum time, whatever the database decided (spec §3а п.1, п.9: a homeowner learns nothing about
 *   the company's leads).
 * - POST with `Authorization: Bearer gxk_…` → a webhook (Zapier / Make): no CORS, the key in the header or as the last part of the address (pathKey).
 *   Thumbtack's own webhook too (thumbtack.ts, #5582): the same key as the password of Basic Auth, the event in Thumbtack's shape.
 * The database finds the company by the hash of the token (sha256); the body never names a company. The IP is taken from
 * one trusted header and kept only as an HMAC with the function's secret. Nothing of the request is logged.
 */

import { field } from "./text.ts";
import { thumbtack, type Details, type Message, type Signal } from "./thumbtack.ts";

/** the app's own site that may post a request and pass the captcha's hostname: gorix.expo.app and its PR previews
 *  (https://gorix--<id>.expo.app — only the owner of the name deploys those). Not octodex (#656 слой 2): that name was
 *  released when the Hosting subdomain changed and anyone may take it now */
export const SITE_ORIGIN = /^https:\/\/gorix(--[a-z0-9]+(-[a-z0-9]+)*)?\.expo\.app$/;

/** siteverify codes that are about the visitor's answer (bad, old, used twice) — only these refuse; the rest is ours */
export const VISITOR_CAPTCHA_ERRORS: readonly string[] = ["invalid-input-response", "timeout-or-duplicate"];

export interface Req {
  method: string;
  url: string;
  header: (name: string) => string | null;
  text: () => Promise<string>;
}
export interface Res {
  status: number;
  body: string;
  headers: Record<string, string>;
  /** work for after the answer (the spare copy, the photos): the sender never waits for it */
  after?: () => Promise<unknown>;
}
export interface IntakeCall {
  kind: "form" | "webhook";
  tokenHash: string;
  eventKey: string;
  payloadHash: string;
  ipHash: string | null;
  payload: Payload;
  checks: Checks;
}
export interface Checks {
  /** trap — the hidden field is filled (refused); time — only the fill time looks wrong (held for a person); false */
  bot: "trap" | "time" | "false";
  /** HMAC of the IPv6 /48 (a second, higher limit); absent for IPv4 */
  net?: string;
  captcha: "ok" | "fail" | "none";
  consent: "true" | "false";
  /** a webhook's body nothing could be made of (#5588): why; its payload is empty */
  unread?: "unknown_event" | "too_big" | "not_json";
  consent_version?: string;
  /** what a service's request says beside the fields (#5633): here, not in the payload — its 16 KB would refuse a paid lead for long answers */
  details?: Details;
}
export interface Payload {
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  service?: string;
  category_id?: string;
  message?: string;
  language?: string;
  provider?: string;
  provider_ref?: string;
  cost_cents?: string;
  utm?: Record<string, string>;
}
export interface IntakeDeps {
  /** public.intake_submit → {status, …}; throws on a database error */
  submit: (c: IntakeCall) => Promise<{ status?: string; reason?: string | null; event_id?: string } | null>;
  /** public.intake_photos_add: the links of the request's photos, by its event; the number taken */
  addPhotos: (eventId: string, urls: string[]) => Promise<number>;
  /** copies the waiting photos, this event's first (photos.ts); never throws */
  copyPhotos: (eventId: string | null) => Promise<unknown>;
  /** public.intake_keep_original: the body as it came, for the server alone */
  keep: (tokenHash: string, kind: Signal | "lead" | "unknown", body: string) => Promise<unknown>;
  /** the secret of the schedule's call (LEAD_PHOTOS_KEY); null — no such door */
  photosKey: string | null;
  /** public.intake_signal (#5588): the key is checked and its link marked «something came»; {status: "ok" | "unknown"}; throws on a database error */
  signal: (tokenHash: string, kind: Signal) => Promise<{ status?: string } | null>;
  /** public.intake_message (#5594): a message goes to the lead of its request, or makes one; throws on a database error */
  message: (tokenHash: string, m: Message) => Promise<{ status?: string; reason?: string | null } | null>;
  /** public.intake_form → {} or {company, language, captcha, sms_consent, categories} */
  formInfo: (tokenHash: string) => Promise<Record<string, unknown>>;
  /** Cloudflare Turnstile siteverify; null when no secret is configured */
  verifyCaptcha: ((token: string, ip: string | null) => Promise<{ success: boolean; hostname?: string; action?: string; "error-codes"?: string[] }>) | null;
  sha256: (s: string) => Promise<string>;
  /** HMAC-SHA256 with the function's secret INTAKE_IP_SECRET; null when it is missing (then no IP is kept) */
  hmac: ((s: string) => Promise<string>) | null;
  /** origins the page may post from: the production site and the PR previews */
  allowedOrigin: (origin: string) => boolean;
  /** the request headers trusted for the client's IP, in order — in production only cf-connecting-ip (index.ts) */
  ipHeaders: string[];
  now: () => number;
  wait: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

/** the body is cut here before anything is parsed (the database refuses more than 16 KB of fields) */
export const MAX_BODY = 16 * 1024;
/** a webhook's body: Thumbtack sends the links of the photos and every answer, longer than a form; the fields are cut below all the same */
export const MAX_HOOK_BODY = 64 * 1024;
/** a webhook's 503 says when to send it again, in seconds: the database is busy; the day's limit is over (#5588) */
export const RETRY_BUSY_S = 60;
export const RETRY_FLOOD_S = 3600;
/** every answer to the page comes after at least this long, so time tells nothing either */
export const MIN_ANSWER_MS = 800; // above the time of making a lead under the company's lock
/** a person needs at least this long to fill the form (the page sends when it was opened) */
export const MIN_FILL_MS = 3000;
/** a page open longer than a day is not a person filling a form now */
export const MAX_FILL_MS = 24 * 60 * 60 * 1000;
/** the version of the SMS consent text on the page (kept with the consent record; change it with the text) */
export const CONSENT_VERSION = "sms-v2"; // #3691: the text gained frequency, HELP and «not a condition of purchase» (CTIA); sms-v1 records stay

export const FORM_TOKEN = /^f[0-9a-f]{32}$/;
export const HOOK_KEY = /^gxk_[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITS: Record<keyof Omit<Payload, "utm">, number> = {
  name: 120, phone: 40, email: 254, address: 200, city: 80, state: 2, zip: 10, service: 120, category_id: 36,
  message: 2000, language: 5, provider: 30, provider_ref: 120, cost_cents: 12,
};
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid", "landing_page", "referrer"];

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Res => ({
  status,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
});
export function cors(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, x-client-info, authorization",
    Vary: "Origin",
  };
}

/** only the known fields, each a short string; utm only its known keys */
export function cleanPayload(raw: Record<string, unknown>, kind: "form" | "webhook"): Payload {
  const out: Payload = {};
  for (const [k, max] of Object.entries(LIMITS) as [keyof typeof LIMITS, number][]) {
    if (kind === "form" && (k === "provider" || k === "provider_ref" || k === "cost_cents")) continue; // a page sets no price
    const v = field(raw[k], max);
    if (v !== undefined) out[k] = v;
  }
  if (out.category_id && !UUID.test(out.category_id)) delete out.category_id;
  const st = field(raw.state, 3);
  if (st && /^[A-Za-z]{2}$/.test(st)) out.state = st.toUpperCase();
  else delete out.state; // «California» is not a state code: dropped, not cut to «Ca»
  const utm = raw.utm;
  if (utm && typeof utm === "object" && !Array.isArray(utm)) {
    const u: Record<string, string> = {};
    for (const k of UTM_KEYS) {
      const v = field((utm as Record<string, unknown>)[k], 200);
      if (v !== undefined) u[k] = v;
    }
    if (Object.keys(u).length) out.utm = u;
  }
  return out;
}
/** the same fields always give the same text (key order fixed) — the hash of a repeat matches */
export function canonical(p: Payload): string {
  const keys = Object.keys(p).sort() as (keyof Payload)[];
  return JSON.stringify(keys.map((k) => [k, k === "utm" ? Object.entries(p.utm ?? {}).sort() : p[k]]));
}
/**
 * The client's IP. cf-connecting-ip is set by Cloudflare in front of Supabase (a forged one is refused there); without it,
 * the LAST address of a list header. Production trusts cf-connecting-ip only (index.ts): x-forwarded-for may carry what
 * the client wrote, if a gateway passes it on.
 */
export function clientIp(req: Req, headers: string[]): string | null {
  for (const h of headers) {
    const v = req.header(h);
    if (!v) continue;
    const parts = v.split(",").map((s) => s.trim()).filter(Boolean);
    const ip = parts[parts.length - 1];
    if (ip && ip.length <= 45 && /^[0-9a-fA-F:.]+$/.test(ip)) return ip;
  }
  return null;
}

/** IPv4 written as IPv6 (::ffff:a.b.c.d) is the IPv4 address */
const v4mapped = (ip: string) => /^::ffff:(\d{1,3}(\.\d{1,3}){3})$/i.exec(ip)?.[1];
/** an IPv6 client owns a whole /64: the limit counts the network, not one of its addresses */
export function ipKey(ip: string): string {
  const v4 = v4mapped(ip);
  if (v4) return v4;
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const a = head ? head.split(":") : [];
  const b = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const full = tail !== undefined ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return `${full.slice(0, 4).map((x) => (x || "0").toLowerCase().replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** the /48 of an IPv6 address (a site), for the second limit; null for IPv4 */
export function netKey(ip: string): string | null {
  const k = ipKey(ip);
  if (!k.endsWith("::/64")) return null;
  return `${k.split(":").slice(0, 3).join(":")}::/48`;
}

/** the company's key of a webhook: «Bearer gxk_…», or Basic Auth with the key as the password (the user's name is any) */
export function hookKey(auth: string): string {
  const bearer = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  if (bearer) return bearer;
  const basic = /^Basic\s+([A-Za-z0-9+/]+={0,2})$/i.exec(auth)?.[1];
  if (!basic || basic.length > 1024) return "";
  try {
    const pair = atob(basic);
    return pair.slice(pair.indexOf(":") + 1).trim();
  } catch {
    return "";
  }
}

/** …or as the last part of the address, «…/lead-intake/gxk_…» (#5582): a service where the person pastes one link and sets up nothing else. Whoever has the
 *  link can only add a request, as with the key; a new link stops it (at once, or from its first request). Never logged by the function */
export function pathKey(url: string): string {
  const last = /\/lead-intake\/([^/]+)\/?$/.exec(new URL(url).pathname)?.[1] ?? "";
  return last.startsWith("gxk_") ? last : "";
}

/** the schedule's own door, «…/lead-intake/photos» (spec 94 §4.3): verify_jwt is off, so the key is checked here, before anything is read */
export const isPhotosDoor = (url: string): boolean => /\/lead-intake\/photos\/?$/.test(new URL(url).pathname);
/** compared without telling by the time how much of it was right */
export function sameKey(a: string | null, b: string | null): boolean {
  if (!a || !b || b.length < 32 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
/** how long the links of the photos may keep the answer: Thumbtack waits 5 seconds in all */
export const ADD_PHOTOS_MS = 1000;
/** not in time — an error */
const within = <T,>(p: Promise<T>, ms: number, wait: (ms: number) => Promise<void>): Promise<T> =>
  Promise.race([p, wait(ms).then(() => Promise.reject(new Error("late")))]);

/** the body's text; null — longer than the limit */
async function readText(req: Req, max: number): Promise<string | null> {
  const len = Number(req.header("content-length") ?? "0");
  if (len > max) return null;
  const raw = await req.text();
  return new TextEncoder().encode(raw).length > max ? null : raw; // bytes, not characters
}
function parseBody(raw: string | null): Record<string, unknown> | null {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function handleIntake(req: Req, d: IntakeDeps): Promise<Res> {
  if (isPhotosDoor(req.url)) {
    if (req.method !== "POST" || !sameKey(req.header("x-photos-key"), d.photosKey)) return json(401, { ok: false, code: "unauthorized" });
    return { ...json(200, { ok: true }), after: () => d.copyPhotos(null) };
  }
  const origin = req.header("origin");
  const auth = req.header("authorization") ?? "";
  const key = hookKey(auth) || pathKey(req.url);
  const isHook = HOOK_KEY.test(key);
  const pageCors = origin && d.allowedOrigin(origin) ? cors(origin) : null;

  if (req.method === "OPTIONS") return pageCors ? { status: 204, body: "", headers: pageCors } : json(403, { ok: false, code: "origin" });

  // ---- the page reads what to show ------------------------------------------------------------------------
  if (req.method === "GET") {
    if (!pageCors) return json(403, { ok: false, code: "origin" });
    const q = new URL(req.url).searchParams;
    // the settings screen asks whether the operator set the secrets (names only, never values): a form is off without them
    if (q.get("status") === "1") return json(200, { ok: true, ipSecret: !!d.hmac, captchaSecret: !!d.verifyCaptcha }, pageCors);
    const t = q.get("t") ?? "";
    let info: Record<string, unknown> = {};
    if (FORM_TOKEN.test(t)) {
      try {
        info = await d.formInfo(await d.sha256(t));
      } catch {
        d.log?.("intake: form info failed");
        return json(503, { ok: false, code: "busy" }, pageCors);
      }
    }
    return json(200, { ok: true, form: info && Object.keys(info).length ? info : null }, pageCors);
  }
  if (req.method !== "POST") return json(405, { ok: false, code: "method" });

  // ---- a webhook: the key in the header or in the address, no browser ---------------------------------------------------------
  if (isHook) {
    if (origin) return json(403, { ok: false, code: "origin" }); // a browser never carries a webhook key
    const tokenHash = await d.sha256(key);
    const busy = (after: number) => json(503, { ok: false, code: "busy" }, { "Retry-After": String(after) }); // 5XX — Thumbtack sends it again, 4XX — never
    const raw = await readText(req, MAX_HOOK_BODY);
    const body = parseBody(raw);
    const tt = body && thumbtack(body);
    // the spare copy (spec 94 §4.2), after the answer and whatever becomes of it
    const keep = (kind: Signal | "lead" | "unknown") => async () => {
      if (raw) await d.keep(tokenHash, kind, raw).catch(() => d.log?.("intake: no copy kept"));
    };
    const empty = raw?.trim() === "" || (!!body && !Object.keys(body).length);
    // a message of a request (#5594): 200 only once it is written down
    if (tt?.kind === "message") {
      try {
        const r = await d.message(tokenHash, tt.message);
        const s = r?.status;
        if (s === "unknown") return json(401, { ok: false, code: "unauthorized" });
        d.log?.(`intake: thumbtack message ${s ?? "none"} from:${tt.message.from}`);
        if (s === "rejected" && r?.reason === "flood") return busy(RETRY_FLOOD_S);
        if (s === "invalid") return { ...json(422, { ok: false, code: "invalid" }), after: keep("message") };
        if (s !== "accepted" && s !== "merged" && s !== "held") return busy(RETRY_BUSY_S);
      } catch {
        d.log?.("intake: webhook message failed");
        return busy(RETRY_BUSY_S);
      }
      return { ...json(200, { ok: true }), after: keep("message") };
    }
    // a review, an empty body: nothing to make a lead of. The key is checked and its link marked all the same (#5588)
    if (empty || tt?.kind === "other") {
      try {
        const r = await d.signal(tokenHash, tt?.kind === "other" ? tt.signal : "other");
        if (r?.status !== "ok") return json(401, { ok: false, code: "unauthorized" });
      } catch {
        d.log?.("intake: webhook signal failed");
        return busy(RETRY_BUSY_S);
      }
      d.log?.(`intake: webhook ${tt?.kind === "other" ? tt.type : "empty"} taken, not kept`);
      return { ...json(200, { ok: true }), after: keep(tt?.kind === "other" ? tt.signal : "other") };
    }
    const flat = body && tt?.kind !== "unknown" ? cleanPayload(tt ? tt.fields : body, "webhook") : ({} as Payload);
    // not read: too long, not JSON, an event or fields we do not know. A paid lead may be there — a line in the company's journal without a word of
    // it, and 4XX: 2XX would say «received» and hide it at the sender's too, 5XX would bring the same body again (Thumbtack retries only 5XX)
    if (!body || !Object.keys(flat).length) {
      const unread = raw === null ? "too_big" : !body ? "not_json" : "unknown_event";
      const hash = await d.sha256(raw ?? `too big ${req.header("content-length") ?? ""} ${d.now()}`);
      try {
        const r = await d.submit({
          kind: "webhook", tokenHash, eventKey: `u:${hash}`, payloadHash: hash, ipHash: null, payload: {},
          checks: { bot: "false", captcha: "none", consent: "false", unread },
        });
        if (r?.status === "unknown") return json(401, { ok: false, code: "unauthorized" });
      } catch {
        d.log?.("intake: webhook submit failed");
        return busy(RETRY_BUSY_S);
      }
      d.log?.(`intake: webhook not read: ${unread}${tt?.kind === "unknown" ? ` ${tt.type}` : ""}`);
      return { ...(body ? json(422, { ok: false, code: "invalid" }) : json(400, { ok: false, code: "bad_request" })), after: keep("unknown") };
    }
    const payload = flat;
    const details = tt?.kind === "lead" ? tt.details : undefined;
    const payloadHash = await d.sha256(canonical(payload) + (details ? JSON.stringify(details) : ""));
    const given = field(tt?.kind === "lead" ? tt.eventId && `tt:${tt.eventId}` : body.event_id, 198); // + «e:» = the database's 200
    try {
      const r = await d.submit({
        kind: "webhook", tokenHash, eventKey: given ? `e:${given}` : `h:${payloadHash}`, payloadHash,
        ipHash: null, payload, checks: { bot: "false", captcha: "none", consent: "false", ...(details ? { details } : {}) },
      });
      const s = r?.status;
      if (tt?.kind === "lead" && s !== "unknown") d.log?.(`intake: thumbtack lead ${s ?? "none"} ${tt.shape}`); // what came, never a value
      if (s === "unknown") return json(401, { ok: false, code: "unauthorized" });
      if (s === "invalid") return json(422, { ok: false, code: "invalid" });
      if (s === "rejected" && r?.reason === "flood") {
        d.log?.("intake: webhook over the day's limit, asked to send it later");
        return busy(RETRY_FLOOD_S);
      }
      const event = r?.event_id ?? null;
      const links = tt?.kind === "lead" && event && s !== "rejected" ? tt.photos : [];
      // written down before the answer (a stopped worker loses nothing), copied after it. Its trouble is never the lead's
      if (links.length) {
        const add = () => within(d.addPhotos(event!, links), ADD_PHOTOS_MS, d.wait);
        await add().catch(add).catch(() => d.log?.(`intake: ${links.length} photos not written down`));
      }
      return { // accepted / merged / held — the company's own key: it may know it was taken
        ...json(200, { ok: true }),
        after: async () => {
          await keep("lead")();
          if (links.length) await d.copyPhotos(event);
        },
      };
    } catch {
      d.log?.("intake: webhook submit failed");
      return busy(RETRY_BUSY_S);
    }
  }
  if (key.startsWith("gxk_") || /^Basic\b/i.test(auth)) return json(401, { ok: false, code: "unauthorized" });

  // ---- a request from the page ----------------------------------------------------------------------------
  if (!pageCors) return json(403, { ok: false, code: "origin" });
  const started = d.now();
  const body = parseBody(await readText(req, MAX_BODY));
  const t = typeof body?.t === "string" ? body.t : "";
  if (!body || !FORM_TOKEN.test(t)) return json(400, { ok: false, code: "bad_request" }, pageCors);
  const payload = cleanPayload(body, "form");
  // no secret for the IP: the database would refuse every request (no_ip) — say «busy» and log it, never «sent»
  if (!d.hmac) {
    d.log?.("intake: no ip secret (INTAKE_IP_SECRET) — form requests refused");
    await d.wait(MIN_ANSWER_MS);
    return json(503, { ok: false, code: "busy" }, pageCors);
  }
  const ip = clientIp(req, d.ipHeaders);
  if (!ip) {
    // no trusted header: the request is held (no_ip), and the log names which headers came, never their values
    const seen = ["cf-connecting-ip", "x-forwarded-for", "x-real-ip", "forwarded"].filter((n) => req.header(n) !== null);
    d.log?.(`intake: no trusted ip header (${d.ipHeaders.join(",")}); came: ${seen.join(",") || "none"}`);
  }
  const ipHash = ip ? await d.hmac(ipKey(ip)) : null;
  const net = ip ? netKey(ip) : null;
  const netHash = net ? await d.hmac(net) : undefined;
  // how long the page was open, measured by the page itself (its clock against itself: a phone's wrong time changes nothing)
  const filled = typeof body.filled_ms === "number" && Number.isFinite(body.filled_ms) ? body.filled_ms : -1;
  const trap = typeof body.website === "string" && body.website.trim() !== "";
  // only the trap refuses; a wrong fill time is held for a person (director's check of #421)
  const bot: Checks["bot"] = trap ? "trap" : filled < MIN_FILL_MS || filled > MAX_FILL_MS ? "time" : "false";
  let captcha: Checks["captcha"] = "none";
  const ct = typeof body.captcha === "string" ? body.captcha.slice(0, 2048) : "";
  if (ct && d.verifyCaptcha) {
    try {
      const v = await d.verifyCaptcha(ct, ip);
      if (v.success) captcha = !!v.hostname && d.allowedOrigin(`https://${v.hostname}`) && v.action === "lead" ? "ok" : "fail";
      else if ((v["error-codes"] ?? []).some((c) => VISITOR_CAPTCHA_ERRORS.includes(c))) captcha = "fail"; // the visitor's answer
      else {
        // our side or Cloudflare's (a wrong secret, internal-error, a 5xx body): not the visitor's — «none», held with its
        // fields for a person (#2080, spec 34 §3д); the log shows it (codes only, no field)
        captcha = "none";
        d.log?.(`intake: captcha verify unavailable (${(v["error-codes"] ?? []).join(",").slice(0, 80) || "no code"})`);
      }
    } catch {
      // Cloudflare did not answer (timeout, network, not JSON): never «fail» — a fail is refused without its fields (#2080)
      captcha = "none";
      d.log?.("intake: captcha verify unavailable");
    }
  }
  const consent = body.consent === true;
  const payloadHash = await d.sha256(canonical(payload));
  // the key is built here, never taken from the page: the page's nonce only tells a retry of the same send apart
  const nonce = typeof body.nonce === "string" && UUID.test(body.nonce) ? body.nonce.toLowerCase() : "";
  const eventKey = `f:${await d.sha256(`${payloadHash}|${nonce || ct || String(filled)}`)}`;
  try {
    const r = await d.submit({
      kind: "form", tokenHash: await d.sha256(t), eventKey, payloadHash, ipHash, payload,
      checks: { bot, captcha, consent: consent ? "true" : "false", ...(netHash ? { net: netHash } : {}), ...(consent ? { consent_version: CONSENT_VERSION } : {}) },
    });
    // the outcome only (no field, no IP): a forgotten secret (no_ip) or captcha shows in the function's logs
    if (r?.status && r.status !== "accepted" && r.status !== "merged") d.log?.(`intake: form ${r.status}${bot !== "false" ? ` bot:${bot}` : ""}${ipHash ? "" : " no-ip"}`);
  } catch {
    d.log?.("intake: form submit failed");
    await d.wait(Math.max(0, MIN_ANSWER_MS - (d.now() - started)));
    return json(503, { ok: false, code: "busy" }, pageCors);
  }
  await d.wait(Math.max(0, MIN_ANSWER_MS - (d.now() - started)));
  return json(200, { ok: true }, pageCors);
}
