// lead-intake — the Deno entry of the edge function (step 16, docs/specs/34-lead-intake.md §3). The logic is in handler.ts.
// Deployed by .github/workflows/release.yml after the migrations; verify_jwt = false (supabase/config.toml): a homeowner's
// browser and Zapier have no JWT. Secrets of the function (Supabase → Edge Functions → Secrets), never logged:
// INTAKE_IP_SECRET (HMAC of the IP; without it no IP is kept and the page's requests are refused) and TURNSTILE_SECRET
// (Cloudflare Turnstile; without it the captcha is «none» and a form that requires it holds every request for a person, #2012).
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { SITE_ORIGIN, handleIntake, type IntakeCall } from "./handler.ts";
import { NO_LINK_HASH, checkIntake, isCheckDoor, isRefusal } from "./check.ts";
import { copyPhotos, type Claimed } from "./photos.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const IP_SECRET = Deno.env.get("INTAKE_IP_SECRET");
const TURNSTILE = Deno.env.get("TURNSTILE_SECRET");
/** the schedule's key (app.lead_photos_kick, the vault's lead_photos_key); without it only the photos of a new request are copied */
const PHOTOS_KEY = Deno.env.get("LEAD_PHOTOS_KEY") ?? null;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
// service_role calls (public.intake_submit / intake_message / intake_signal / intake_form grant EXECUTE to service_role only — T120, T836); the error text of the
// database is never passed on, only its code
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(`rpc ${name} ${error.code ?? ""}`);
  return data as T;
}
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const hmacKey = IP_SECRET
  ? crypto.subtle.importKey("raw", enc.encode(IP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  : null;

Deno.serve(async (req: Request) => {
  try {
    return await serve(req);
  } catch {
    // anything unexpected: «busy», no detail, nothing of the request in the log
    console.warn("intake: unexpected error");
    return new Response(JSON.stringify({ ok: false, code: "busy" }), { status: 503, headers: { "Content-Type": "application/json" } });
  }
});

/** «Проверить» (#5663): the way in is read with the person's own sign-in, never by the service key */
async function serveCheck(req: Request): Promise<Response> {
  const res = await checkIntake({ method: req.method, url: req.url, header: (n) => req.headers.get(n), text: () => req.text() }, {
    allowedOrigin: (o) => SITE_ORIGIN.test(o),
    endpoint: async (id, jwt) => {
      const asUser = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error, status } = await asUser.from("intake_endpoints").select("enabled").eq("id", id).is("deleted_at", null).maybeSingle();
      if (error && !isRefusal(status, error.code)) throw new Error(`check ${error.code ?? ""}`);
      return error ? null : data;
    },
    intakeAlive: () => rpc("intake_form", { p_token_hash: NO_LINK_HASH }),
    log: (m) => console.warn(m),
  });
  return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: res.headers });
}

async function serve(req: Request): Promise<Response> {
  if (isCheckDoor(req.url)) return serveCheck(req);
  const res = await handleIntake(
    { method: req.method, url: req.url, header: (n) => req.headers.get(n), text: () => req.text() },
    {
      submit: (c: IntakeCall) =>
        rpc<{ status?: string; reason?: string | null; event_id?: string }>("intake_submit", {
          p_kind: c.kind, p_token_hash: c.tokenHash, p_event_key: c.eventKey, p_payload_hash: c.payloadHash,
          p_ip_hash: c.ipHash, p_payload: c.payload, p_checks: c.checks,
        }),
      addPhotos: (event, urls) => rpc<number>("intake_photos_add", { p_event_id: event, p_urls: urls }),
      keep: (h, kind, body) => rpc<boolean>("intake_keep_original", { p_token_hash: h, p_kind: kind, p_body: body }),
      photosKey: PHOTOS_KEY,
      copyPhotos: (event) =>
        copyPhotos(event, {
          claim: (e) => rpc<Claimed | null>("intake_photo_claim", { p_event_id: e }),
          path: (id, n, mime, size) => rpc<string | null>("intake_photo_path", { p_id: id, p_try: n, p_mime: mime, p_size: size }),
          upload: async (path, bytes, mime) => !(await admin.storage.from("files").upload(path, bytes, { contentType: mime, upsert: true })).error,
          stored: (id, n) => rpc<boolean | null>("intake_photo_stored", { p_id: id, p_try: n }),
          failed: (id, n, reason, again) => rpc<void>("intake_photo_failed", { p_id: id, p_try: n, p_reason: reason, p_again: again }),
          remove: async (path) => void (await admin.storage.from("files").remove([path])),
          fetch: (url, init) => fetch(url, { ...init, headers: { Accept: "image/*" }, credentials: "omit" }),
          timeout: (ms) => AbortSignal.timeout(ms),
          now: () => Date.now(),
          log: (m) => console.warn(m),
        }),
      signal: (h, kind) => rpc<{ status?: string }>("intake_signal", { p_token_hash: h, p_kind: kind }),
      message: (h, m) => rpc<{ status?: string; reason?: string | null }>("intake_message", { p_token_hash: h, p_data: m }),
      formInfo: async (h) => (await rpc<Record<string, unknown> | null>("intake_form", { p_token_hash: h })) ?? {},
      verifyCaptcha: TURNSTILE
        ? async (token, ip) => {
          const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ secret: TURNSTILE, response: token, ...(ip ? { remoteip: ip } : {}) }),
            signal: AbortSignal.timeout(5000),
          });
          if (!r.ok) throw new Error(`siteverify ${r.status}`); // Cloudflare's trouble: «none», never «fail» (#2080)
          return (await r.json()) as { success: boolean; hostname?: string; action?: string; "error-codes"?: string[] };
        }
        : null,
      sha256: async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s))),
      hmac: hmacKey ? async (s) => hex(await crypto.subtle.sign("HMAC", await hmacKey, enc.encode(s))) : null,
      // the app's own sites and their PR previews (handler.ts SITE_ORIGIN); nothing else posts a request
      allowedOrigin: (o) => SITE_ORIGIN.test(o),
      // only Cloudflare's header: x-forwarded-for may carry what the client wrote (director's check of #421)
      ipHeaders: ["cf-connecting-ip"],
      now: () => Date.now(),
      wait: (ms) => new Promise((r) => setTimeout(r, ms)),
      log: (m) => console.warn(m),
    },
  );
  if (res.after) {
    // in the background: the sender has its answer (as delete-account)
    const job = res.after().catch(() => console.warn("intake: unexpected error after the answer"));
    (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(job);
  }
  return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: res.headers });
}
