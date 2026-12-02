/**
 * «apple-token» (#3395, docs/specs/52-sign-in.md §15.9 п.3). After a sign-in with Apple the app sends the one-time
 * authorizationCode here; the server exchanges it at Apple for a refresh token and keeps it (app.apple_tokens), so that
 * «Удалить аккаунт» can revoke it (App Store 5.1.1(v)). Pure: the Deno entry (index.ts) passes the real clients; vitest
 * passes fakes (apps/mobile/test/appleToken.test.ts).
 *  - verify_jwt; the uid ONLY from the token; the body is exactly { code } (a string ≤ 512);
 *  - no secrets → 204, nothing written (one log line);
 *  - once a minute per person (429);
 *  - the id_token Apple returns must be THIS person's Apple identity (sub = auth.identities.provider_id) and for our
 *    client_id (aud) — else 403 and nothing is written: a code of another Apple account is not attached to me;
 *  - a used or dead code (invalid_grant) → 400, the kept token is untouched;
 *  - the token is never in an answer or a log; only Apple's error word is logged.
 */
import { type AppleSecrets, type Fetch, exchangeCode } from "../_shared/apple.ts";
import { CORS, corsFor } from "../delete-account/handler.ts";

export interface AppleTokenDeps {
  userOf: (jwt: string) => Promise<string | null>;
  /** the Apple user ids (sub) linked to this person: auth.identities where provider = 'apple' */
  appleSubsOf: (uid: string) => Promise<string[]>;
  /** public.apple_token_try: false when the last try was under a minute ago */
  tryNow: (uid: string) => Promise<boolean>;
  /** public.apple_token_save */
  save: (uid: string, clientId: string, token: string) => Promise<void>;
  secrets: AppleSecrets | null;
  fetch: Fetch;
  log?: (msg: string) => void;
}
export interface Req {
  method: string;
  header: (name: string) => string | null;
  text: () => Promise<string>;
}
export interface Res {
  status: number;
  body: string;
  headers: Record<string, string>;
}
const json = (status: number, body: unknown): Res => ({ status, body: JSON.stringify(body), headers: { ...CORS, "Content-Type": "application/json" } });
const empty = (status: number): Res => ({ status, body: "", headers: { ...CORS } });

/** the body: exactly {code: string (1..512)} */
export function parseCode(raw: string): string | null {
  let v: unknown;
  try {
    v = JSON.parse(raw || "null");
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).length !== 1 || typeof o.code !== "string" || !o.code || o.code.length > 512) return null;
  return o.code;
}

export async function handleAppleToken(req: Req, deps: AppleTokenDeps): Promise<Res> {
  const res = await inner(req, deps);
  return { ...res, headers: { ...res.headers, ...corsFor(req.header("origin")) } };
}

async function inner(req: Req, d: AppleTokenDeps): Promise<Res> {
  if (req.method === "OPTIONS") return empty(204);
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const jwt = /^Bearer\s+(\S+)$/i.exec(req.header("authorization") ?? "")?.[1];
  if (!jwt) return json(401, { error: "sign in first" });
  const uid = await d.userOf(jwt).catch(() => null);
  if (!uid) return json(401, { error: "sign in first" });
  const code = parseCode(await req.text().catch(() => ""));
  if (!code) return json(400, { error: "bad request" });
  if (!d.secrets) {
    d.log?.("apple-token: apple secrets missing");
    return empty(204);
  }
  // the limit first: the Admin API below is not asked more than once a minute per person (security-check №4)
  const allowed = await d.tryNow(uid).catch(() => null);
  if (allowed === null) return json(500, { error: "failed" });
  if (!allowed) return json(429, { error: "too many tries" });
  const subs = await d.appleSubsOf(uid).catch(() => null);
  if (!subs) return json(500, { error: "failed" });
  if (subs.length === 0) return json(403, { error: "not an apple account" });
  const r = await exchangeCode(d.fetch, d.secrets, code);
  if (!r.ok) {
    d.log?.(`apple-token: exchange failed (${r.error})`);
    return json(r.error === "invalid_grant" ? 400 : 502, { error: "apple refused" });
  }
  if (!r.sub || !subs.includes(r.sub) || r.aud !== d.secrets.clientId) {
    d.log?.("apple-token: the code is not of this account");
    return json(403, { error: "not this account" });
  }
  try {
    await d.save(uid, d.secrets.clientId, r.refreshToken);
  } catch {
    d.log?.("apple-token: save failed");
    return json(500, { error: "failed" });
  }
  return empty(204);
}
