/**
 * «Удалить аккаунт» on the server (7а-2a, story map S22; docs/specs/19 §6.7). Pure: no Deno, no network — the Deno
 * entry (index.ts) passes the real clients; vitest passes fakes (apps/mobile/test/deleteAccountFn.test.ts).
 *
 * 1) the person comes with their own JWT (verify_jwt = true; the uid is taken ONLY from the token, never from the body);
 * 2) public.delete_account runs AS THE PERSON: the checks (fresh sign-in, the word, the last owner) and the erasing are
 *    one SQL transaction;
 * 2a) #3395 (spec 52 §15.9 п.4): the person's Apple refresh token, if kept, is revoked at Apple (App Store 5.1.1(v)) — up to
 *    3 tries within 8 s; the row is dropped after Apple's «ok» or a final refusal (invalid_grant: the token is dead anyway);
 *    a passing trouble (timeout, network, 5xx, a bad secret) keeps the row and notes the failure (Apple's word only) for a later try.
 *    It never changes the answer. It runs BEFORE the sign-in closes: a crash in between keeps the row and the sign-in open,
 *    so the repeat (repeat: true) revokes it. After the sign-in closed, a kept row waits for a later job (#3529).
 * 3) then Supabase Auth closes the sign-in itself: auth.admin.deleteUser(uid, shouldSoftDelete = true) under service_role.
 *    If 3 fails the data is already closed (account_alive); the answer says auth: "pending" and a repeat finishes it
 *    (delete_account answers repeat: true).
 * The service-role key never appears in a log or an answer.
 */
import { type AppleSecrets, type Fetch, APPLE_TIMEOUT_MS, FINAL_REVOKE_ERRORS, revoke } from "../_shared/apple.ts";

/** step 2a: what the Apple revoke needs; absent (or no secrets) — the step is skipped */
export interface AppleRevokeDeps {
  secrets: (clientId: string) => AppleSecrets | null;
  /** public.apple_token_get */
  tokenOf: (uid: string) => Promise<{ clientId: string; refreshToken: string } | null>;
  /** public.apple_token_drop (failedCode — Apple's final refusal, noted with the drop) */
  drop: (uid: string, failedCode?: string) => Promise<void>;
  /** public.apple_revoke_failed: the tries ran out on a passing trouble (timeout, network, 5xx, our config) — the row STAYS */
  fail: (uid: string, code: string) => Promise<void>;
  fetch: Fetch;
  /** ms clock for the budget (tests pass a fake) */
  now?: () => number;
}
export const APPLE_TRIES = 3;
export const APPLE_BUDGET_MS = 8000;

export interface DeleteDeps {
  /** the verified user id of the bearer token (auth.getUser), or null */
  userOf: (jwt: string) => Promise<string | null>;
  /** public.delete_account(p_confirm, p_close_companies) with the person's JWT */
  deleteAsUser: (jwt: string, confirm: string, closeCompanies: string[]) => Promise<{ data?: unknown; error?: DbError | null }>;
  /** auth.admin.updateUserById(uid, {user_metadata: cleared}) then auth.admin.deleteUser(uid, true), service role */
  closeSignIn: (uid: string) => Promise<{ error?: { message: string } | null }>;
  /** 50-3: after the deletion, one try to remove the Storage objects the erasure queued (never changes the answer; a failure is only logged) */
  eraseStorage?: () => Promise<unknown>;
  /** #3395 step 2a */
  apple?: AppleRevokeDeps;
  log?: (msg: string) => void;
  /** the pause between the tries of closeSignIn (ms); tests pass a no-op */
  wait?: (ms: number) => Promise<void>;
}
/** what Supabase may keep about the person in user_metadata after a soft delete — cleared first (review #214 №3) */
// Auth MERGES user_metadata, so this is the list of what to blank — including what Apple / Google sign-in would add later
export const CLEARED_METADATA = {
  full_name: null, name: null, given_name: null, family_name: null, nickname: null, preferred_username: null, user_name: null,
  avatar_url: null, picture: null, locale: null, email: null, phone: null, email_verified: null, phone_verified: null,
  sub: null, iss: null, provider_id: null, custom_claims: null,
} as const;
export interface DbError {
  message: string;
  code?: string;
  details?: string | null;
}
/** our own refusals in public.delete_account (SQLSTATE OD001): their words go to the app; anything else does not */
export const OWN_ERROR = "OD001";
/** Auth may fail for a moment: the sign-in close is tried this many times before «pending» */
export const CLOSE_TRIES = 3;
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

// #1605: the app's own sites (production and the PR previews, as lead-intake's SITE_ORIGIN) and a developer's local
// web build get the answer; any other page is not told it (no «*»). The phone app sends no Origin — nothing changes there.
export const SITE_ORIGIN = /^https:\/\/gorix(--[a-z0-9]+(-[a-z0-9]+)*)?\.expo\.app$/;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
export const allowedOrigin = (origin: string | null) => !!origin && (SITE_ORIGIN.test(origin) || LOCAL_ORIGIN.test(origin));
export const CORS: Record<string, string> = {
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  Vary: "Origin",
};
/** the CORS headers of one answer: the page's own origin when it is ours, else none of «Allow-Origin» */
export const corsFor = (origin: string | null): Record<string, string> =>
  allowedOrigin(origin) ? { ...CORS, "Access-Control-Allow-Origin": origin! } : { ...CORS };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (status: number, body: unknown): Res => ({ status, body: JSON.stringify(body), headers: { ...CORS, "Content-Type": "application/json" } });

/** the request body: {confirm: string, closeCompanies?: uuid[] (≤ 20)} — anything else is refused */
export function parseBody(raw: string): { confirm: string; closeCompanies: string[] } | null {
  let v: unknown;
  try {
    v = JSON.parse(raw || "null");
  } catch {
    return null;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "confirm" && k !== "closeCompanies")) return null;
  if (typeof o.confirm !== "string" || o.confirm.length > 20) return null;
  const cc = o.closeCompanies ?? [];
  if (!Array.isArray(cc) || cc.length > 20 || !cc.every((x) => typeof x === "string" && UUID.test(x))) return null;
  return { confirm: o.confirm, closeCompanies: cc as string[] };
}

export async function handleDelete(req: Req, deps: DeleteDeps): Promise<Res> {
  const res = await handleDeleteInner(req, deps);
  return { ...res, headers: { ...res.headers, ...corsFor(req.header("origin")) } };
}

async function handleDeleteInner(req: Req, deps: DeleteDeps): Promise<Res> {
  if (req.method === "OPTIONS") return { status: 204, body: "", headers: { ...CORS } };
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const auth = req.header("authorization") ?? "";
  const jwt = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  if (!jwt) return json(401, { error: "sign in first" });
  const uid = await deps.userOf(jwt).catch(() => null);
  if (!uid) return json(401, { error: "sign in first" });
  const body = parseBody(await req.text().catch(() => ""));
  if (!body) return json(400, { error: "bad request" });
  const r: { data?: unknown; error?: DbError | null } = await deps
    .deleteAsUser(jwt, body.confirm, body.closeCompanies)
    .catch((e: Error) => ({ error: { message: e.message } }));
  if (r.error) {
    // our refusals («sign in again first», «the company keeps at least one active owner» + which company, …) go as
    // they are; anything else (a missing function, the network, a timeout) never shows its internals (security-check №2)
    if (r.error.code === OWN_ERROR) return json(400, { error: r.error.message, detail: r.error.details ?? null });
    deps.log?.(`delete-account: rpc failed (${r.error.code ?? "no code"})`);
    return json(500, { error: "account deletion failed" });
  }
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  await revokeApple(uid, deps, wait);
  // the data is closed; now the sign-in — a few tries (a «pending» account could sign in but do nothing — №1)
  let closed: { error?: { message: string } | null } = { error: { message: "not tried" } };
  for (let i = 0; i < CLOSE_TRIES && closed.error; i++) {
    if (i > 0) await wait(300 * i);
    closed = await deps.closeSignIn(uid).catch((e: Error) => ({ error: { message: e.message } }));
  }
  await tryEraseStorage(deps, wait);
  if (closed.error) {
    deps.log?.("delete-account: auth soft delete pending");
    return json(200, { deleted: true, auth: "pending", result: r.data ?? null });
  }
  return json(200, { deleted: true, auth: "done", result: r.data ?? null });
}

/** 50-3: one bounded try (3 s) to remove the queued Storage objects; the answer to the person never depends on it */
async function tryEraseStorage(deps: DeleteDeps, wait: (ms: number) => Promise<void>): Promise<void> {
  if (!deps.eraseStorage) return;
  try {
    await Promise.race([deps.eraseStorage().catch(() => deps.log?.("delete-account: storage erase failed")), wait(3000)]);
  } catch {
    deps.log?.("delete-account: storage erase failed");
  }
}

/** #3395 step 2a: revoke the kept Apple token (≤ 3 tries, ≤ 8 s); never throws, never changes the answer */
export async function revokeApple(uid: string, deps: DeleteDeps, wait: (ms: number) => Promise<void>): Promise<void> {
  const a = deps.apple;
  if (!a) return;
  try {
    const row = await a.tokenOf(uid);
    if (!row) return;
    const secrets = a.secrets(row.clientId);
    if (!secrets) {
      // the row stays and the failure is noted: the sign-in closes next, so only a later job can revoke it
      deps.log?.("delete-account: apple secrets missing");
      await a.fail(uid, "no_secrets");
      return;
    }
    const now = a.now ?? (() => Date.now());
    const start = now();
    let last = "not_tried";
    for (let i = 0; i < APPLE_TRIES; i++) {
      if (i > 0) await wait(300 * i);
      // one more request only if it fits the budget whole (its own timeout is 3 s)
      if (now() - start + APPLE_TIMEOUT_MS > APPLE_BUDGET_MS) break;
      const r = await revoke(a.fetch, secrets, row.refreshToken);
      if (r.ok) {
        await a.drop(uid);
        return;
      }
      last = r.error;
      deps.log?.(`delete-account: apple revoke failed (${r.error})`);
      if (FINAL_REVOKE_ERRORS.has(r.error)) {
        await a.drop(uid, r.error);
        return;
      }
    }
    await a.fail(uid, last);
  } catch {
    deps.log?.("delete-account: apple revoke step failed");
  }
}
