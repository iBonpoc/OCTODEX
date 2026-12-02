/**
 * Sign in with Apple on the server (#3395 revoke, #3396 web sign-in; docs/specs/52-sign-in.md §15.9). Pure: no Deno, the
 * network and the clock come in as arguments — vitest passes fakes (apps/mobile/test/appleToken.test.ts).
 *  - the secrets: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (.p8), APPLE_CLIENT_ID — an incomplete set = «no secrets»;
 *  - clientSecret(): the ES256 JWT Apple wants instead of a password (iss = Team ID, sub = client_id, aud = appleid, 5 min);
 *  - exchangeCode(): authorizationCode → refresh_token + id_token (POST /auth/token);
 *  - revoke(): POST /auth/revoke with the refresh token.
 * Each request has its own 3 s timeout. Only Apple's `error` word ever leaves here — never a body, a token or the secret.
 */
export const APPLE = "https://appleid.apple.com";
export const APPLE_TIMEOUT_MS = 3000;

export interface AppleSecrets {
  teamId: string;
  keyId: string;
  privateKey: string;
  clientId: string;
}
/** the four secrets, or null when any is missing (the caller then skips silently, with one log line) */
export function appleSecrets(env: (name: string) => string | undefined | null, clientId?: string): AppleSecrets | null {
  const teamId = env("APPLE_TEAM_ID")?.trim();
  const keyId = env("APPLE_KEY_ID")?.trim();
  const privateKey = env("APPLE_PRIVATE_KEY")?.trim();
  const cid = (clientId ?? env("APPLE_CLIENT_ID"))?.trim();
  if (!teamId || !keyId || !privateKey || !cid) return null;
  return { teamId, keyId, privateKey, clientId: cid };
}

const b64url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const b64urlText = (t: string) => b64url(new TextEncoder().encode(t));

/** the .p8 (PEM, PKCS#8) → its DER bytes; the secret may come with real line breaks or with «\n» typed in */
export function pemBytes(pem: string): Uint8Array {
  const body = pem.replace(/\\n/g, "\n").replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Apple's client secret: an ES256 JWT that lives 5 minutes (WebCrypto signs ECDSA P-256 as raw r||s — what JWS wants) */
export async function clientSecret(s: AppleSecrets, nowSec: number = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64urlText(JSON.stringify({ alg: "ES256", kid: s.keyId, typ: "JWT" }));
  const payload = b64urlText(JSON.stringify({ iss: s.teamId, iat: nowSec, exp: nowSec + 300, aud: APPLE, sub: s.clientId }));
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(s.privateKey).buffer as ArrayBuffer, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
}

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  status: number;
  json: () => Promise<unknown>;
}>;

/** one form POST to Apple with its own timeout; the answer's JSON or an error word (Apple's `error`, else ours) */
async function post(fetchFn: Fetch, path: string, form: Record<string, string>): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: string }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), APPLE_TIMEOUT_MS);
  try {
    const r = await fetchFn(`${APPLE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
      signal: ctl.signal,
    });
    const body = (await r.json().catch(() => ({}))) as Record<string, unknown> | null;
    if (r.status >= 200 && r.status < 300) return { ok: true, body: body ?? {} };
    const word = typeof body?.error === "string" && /^[a-z_]{1,40}$/.test(body.error) ? body.error : `http_${r.status}`;
    return { ok: false, error: word };
  } catch (e) {
    return { ok: false, error: (e as Error)?.name === "AbortError" ? "timeout" : "network" };
  } finally {
    clearTimeout(t);
  }
}

/** the claims of a JWT without checking its signature — only for the id_token Apple itself just handed us over TLS */
export function jwtClaims(jwt: unknown): Record<string, unknown> | null {
  if (typeof jwt !== "string") return null;
  const part = jwt.split(".")[1];
  if (!part) return null;
  try {
    const bin = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const v = JSON.parse(new TextDecoder().decode(bytes));
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** the client secret, or null when the .p8 cannot be read (a broken secret never throws out of here) */
async function secretOrNull(s: AppleSecrets, given?: string): Promise<string | null> {
  if (given) return given;
  try {
    return await clientSecret(s);
  } catch {
    return null;
  }
}

/** Apple's answers after which the token is gone or useless for good — the row may be dropped (anything else is retried) */
export const FINAL_REVOKE_ERRORS = new Set(["invalid_grant", "unsupported_token_type"]);

/** authorizationCode → { refreshToken, sub, aud } (sub and aud from the id_token Apple returned) */
export async function exchangeCode(
  fetchFn: Fetch,
  s: AppleSecrets,
  code: string,
  secret?: string,
): Promise<{ ok: true; refreshToken: string; sub: string | null; aud: string | null } | { ok: false; error: string }> {
  const cs = await secretOrNull(s, secret);
  if (!cs) return { ok: false, error: "bad_secret" };
  const r = await post(fetchFn, "/auth/token", {
    client_id: s.clientId,
    client_secret: cs,
    code,
    grant_type: "authorization_code",
  });
  if (!r.ok) return r;
  const rt = r.body.refresh_token;
  if (typeof rt !== "string" || !rt) return { ok: false, error: "no_refresh_token" };
  const c = jwtClaims(r.body.id_token);
  return { ok: true, refreshToken: rt, sub: typeof c?.sub === "string" ? c.sub : null, aud: typeof c?.aud === "string" ? c.aud : null };
}

/** revoke the refresh token at Apple (200 also when it was revoked already) */
export async function revoke(fetchFn: Fetch, s: AppleSecrets, refreshToken: string, secret?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const cs = await secretOrNull(s, secret);
  if (!cs) return { ok: false, error: "bad_secret" };
  const r = await post(fetchFn, "/auth/revoke", {
    client_id: s.clientId,
    client_secret: cs,
    token: refreshToken,
    token_type_hint: "refresh_token",
  });
  return r.ok ? { ok: true } : r;
}
