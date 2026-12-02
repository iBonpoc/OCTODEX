/**
 * #3395 — revoking Sign in with Apple on account deletion (docs/specs/52-sign-in.md §15.9, С1–С8).
 * The pure parts of supabase/functions/_shared/apple.ts, apple-token/handler.ts and step 2a of delete-account/handler.ts,
 * with a fake Apple (no network) and a real ES256 key made here (the client secret is checked against it).
 */
import { describe, it, expect } from "vitest";
import { APPLE, appleSecrets, clientSecret, exchangeCode, jwtClaims, pemBytes, revoke, type AppleSecrets, type Fetch } from "../../../supabase/functions/_shared/apple";
import { handleAppleToken, parseCode, type AppleTokenDeps } from "../../../supabase/functions/apple-token/handler";
import { APPLE_BUDGET_MS, handleDelete, revokeApple, type DeleteDeps } from "../../../supabase/functions/delete-account/handler";

const UID = "a3395000-0000-4000-8000-000000000001";
const SUB = "001234.abcdef0123456789.0420";
const CLIENT = "com.example.gorix";

async function keyPair() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
  const b64 = btoa(String.fromCharCode(...der));
  const pem = `-----BEGIN PRIVATE KEY-----\n${b64.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----`;
  return { pem, publicKey: kp.publicKey };
}
const unsigned = (claims: Record<string, unknown>) =>
  `${btoa(JSON.stringify({ alg: "RS256" }))}.${btoa(JSON.stringify(claims)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.sig`;

/** a fake Apple: answers by path, records each request (the form fields) */
function fakeApple(answer: (path: string, form: URLSearchParams, n: number) => { status: number; body?: unknown } | "hang" | "throw") {
  const calls: { path: string; form: URLSearchParams }[] = [];
  const fetch: Fetch = async (url, init) => {
    const path = url.replace(APPLE, "");
    const form = new URLSearchParams(init.body);
    calls.push({ path, form });
    const a = answer(path, form, calls.length);
    if (a === "throw") throw new TypeError("network");
    if (a === "hang")
      return new Promise((_, rej) => init.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    return { status: a.status, json: async () => a.body ?? {} };
  };
  return { fetch, calls };
}

let SECRETS: AppleSecrets;
let PUBLIC: CryptoKey;
const ready = (async () => {
  const k = await keyPair();
  SECRETS = { teamId: "TEAM123456", keyId: "KEY1234567", privateKey: k.pem, clientId: CLIENT };
  PUBLIC = k.publicKey;
})();

describe("_shared/apple — secrets and the client secret", () => {
  it("an incomplete set of secrets is «no secrets»; the client_id may come from the stored row", () => {
    const env = { APPLE_TEAM_ID: "T", APPLE_KEY_ID: "K", APPLE_PRIVATE_KEY: "P", APPLE_CLIENT_ID: "C" } as Record<string, string>;
    expect(appleSecrets((n) => env[n])).toEqual({ teamId: "T", keyId: "K", privateKey: "P", clientId: "C" });
    expect(appleSecrets((n) => env[n], "com.other")?.clientId).toBe("com.other");
    for (const k of Object.keys(env)) expect(appleSecrets((n) => (n === k ? " " : env[n])), k).toBeNull();
  });
  it("the client secret is an ES256 JWT Apple accepts: kid, iss = team, sub = client_id, aud = appleid, 5 minutes", async () => {
    await ready;
    const jwt = await clientSecret(SECRETS, 1_800_000_000);
    const [h, p, sig] = jwt.split(".");
    expect(jwtClaims(`x.${h}.y`)).toEqual({ alg: "ES256", kid: "KEY1234567", typ: "JWT" });
    expect(jwtClaims(jwt)).toEqual({ iss: "TEAM123456", iat: 1_800_000_000, exp: 1_800_000_300, aud: APPLE, sub: CLIENT });
    const raw = Uint8Array.from(atob(sig.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    expect(raw.length).toBe(64); // r||s, not DER
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, PUBLIC, raw, new TextEncoder().encode(`${h}.${p}`))).toBe(true);
  });
  it("the .p8 pasted with «\\n» typed in reads the same as with real line breaks", async () => {
    await ready;
    expect(pemBytes(SECRETS.privateKey.replace(/\n/g, "\\n"))).toEqual(pemBytes(SECRETS.privateKey));
  });
  it("exchange and revoke: the right forms; only Apple's error word comes back; a hang ends at the timeout", async () => {
    await ready;
    const a = fakeApple((path) =>
      path === "/auth/token" ? { status: 200, body: { refresh_token: "rt-1", id_token: unsigned({ sub: SUB, aud: CLIENT }) } } : { status: 200 },
    );
    expect(await exchangeCode(a.fetch, SECRETS, "code-1", "cs")).toEqual({ ok: true, refreshToken: "rt-1", sub: SUB, aud: CLIENT });
    expect(Object.fromEntries(a.calls[0].form)).toEqual({ client_id: CLIENT, client_secret: "cs", code: "code-1", grant_type: "authorization_code" });
    expect(await revoke(a.fetch, SECRETS, "rt-1", "cs")).toEqual({ ok: true });
    expect(Object.fromEntries(a.calls[1].form)).toEqual({ client_id: CLIENT, client_secret: "cs", token: "rt-1", token_type_hint: "refresh_token" });
    const bad = fakeApple(() => ({ status: 400, body: { error: "invalid_grant", error_description: "secret rt-1 detail" } }));
    expect(await exchangeCode(bad.fetch, SECRETS, "c", "cs")).toEqual({ ok: false, error: "invalid_grant" });
    const odd = fakeApple(() => ({ status: 500, body: { error: "<script>rt-1</script>" } }));
    expect(await revoke(odd.fetch, SECRETS, "rt-1", "cs")).toEqual({ ok: false, error: "http_500" });
    expect(await revoke(fakeApple(() => "throw").fetch, SECRETS, "rt", "cs")).toEqual({ ok: false, error: "network" });
    const t0 = Date.now();
    expect(await revoke(fakeApple(() => "hang").fetch, SECRETS, "rt", "cs")).toEqual({ ok: false, error: "timeout" });
    expect(Date.now() - t0).toBeLessThan(3600);
  }, 10_000);
});

// ------------------------------------------------------------------ apple-token
const req = (o: { method?: string; auth?: string | null; body?: string } = {}) => ({
  method: o.method ?? "POST",
  header: (n: string) => (n.toLowerCase() === "authorization" ? (o.auth === undefined ? "Bearer user.jwt" : o.auth) : null),
  text: async () => o.body ?? JSON.stringify({ code: "code-1" }),
});
function tokenDeps(o: Partial<AppleTokenDeps> & { idToken?: Record<string, unknown>; appleAnswer?: { status: number; body?: unknown } } = {}) {
  const saved: unknown[][] = [];
  const logs: string[] = [];
  const apple = fakeApple(() => o.appleAnswer ?? { status: 200, body: { refresh_token: "rt-secret-1", id_token: unsigned(o.idToken ?? { sub: SUB, aud: CLIENT }) } });
  const d: AppleTokenDeps = {
    userOf: async (jwt) => (jwt === "user.jwt" ? UID : null),
    appleSubsOf: async () => [SUB],
    tryNow: async () => true,
    save: async (...a) => void saved.push(a),
    secrets: SECRETS,
    fetch: apple.fetch,
    log: (m) => logs.push(m),
    ...o,
  };
  return { d, saved, logs, apple };
}

describe("apple-token — С1, С2, С5, С7", () => {
  it("a strict body: exactly {code}, a string up to 512", () => {
    expect(parseCode('{"code":"abc"}')).toBe("abc");
    for (const bad of ["", "null", "[]", "{x", '{"code":5}', '{"code":""}', JSON.stringify({ code: "x".repeat(513) }), JSON.stringify({ code: "a", userId: UID })])
      expect(parseCode(bad), bad).toBeNull();
  });
  it("С1: the code is exchanged and the token kept for the person of the JWT; the token is in no answer and no log", async () => {
    await ready;
    const { d, saved, logs } = tokenDeps();
    const r = await handleAppleToken(req(), d);
    expect(r.status).toBe(204);
    expect(saved).toEqual([[UID, CLIENT, "rt-secret-1"]]);
    expect(r.body + logs.join()).not.toMatch(/rt-secret|PRIVATE|BEGIN/);
  });
  it("no token or a bad one → 401; other methods → 405; OPTIONS → 204", async () => {
    await ready;
    for (const auth of [null, "", "Bearer bad.jwt"]) expect((await handleAppleToken(req({ auth }), tokenDeps().d)).status).toBe(401);
    expect((await handleAppleToken(req({ method: "GET" }), tokenDeps().d)).status).toBe(405);
    expect((await handleAppleToken(req({ method: "OPTIONS" }), tokenDeps().d)).status).toBe(204);
  });
  it("С2: a person without an Apple identity → 403, Apple is not even asked, nothing written", async () => {
    await ready;
    const { d, saved, apple } = tokenDeps({ appleSubsOf: async () => [] });
    expect((await handleAppleToken(req(), d)).status).toBe(403);
    expect(saved).toEqual([]);
    expect(apple.calls).toEqual([]);
  });
  it("С7: a code of ANOTHER Apple account (sub) or for another app (aud) → 403, nothing written", async () => {
    await ready;
    for (const idToken of [{ sub: "999999.other.0001", aud: CLIENT }, { sub: SUB, aud: "com.evil.app" }, {}]) {
      const { d, saved, logs } = tokenDeps({ idToken });
      expect((await handleAppleToken(req(), d)).status, JSON.stringify(idToken)).toBe(403);
      expect(saved).toEqual([]);
      expect(logs.join()).not.toMatch(/999999|rt-secret/);
    }
  });
  it("С5: no secrets → 204, nothing asked, nothing written, one log line", async () => {
    const { d, saved, logs, apple } = tokenDeps({ secrets: null });
    expect((await handleAppleToken(req(), d)).status).toBe(204);
    expect(saved).toEqual([]);
    expect(apple.calls).toEqual([]);
    expect(logs).toEqual(["apple-token: apple secrets missing"]);
  });
  it("a used code (invalid_grant) → 400 and the kept token untouched; a second try within a minute → 429", async () => {
    await ready;
    const used = tokenDeps({ appleAnswer: { status: 400, body: { error: "invalid_grant" } } });
    expect((await handleAppleToken(req(), used.d)).status).toBe(400);
    expect(used.saved).toEqual([]);
    expect(used.logs).toEqual(["apple-token: exchange failed (invalid_grant)"]);
    let asked = 0;
    const busy = tokenDeps({ tryNow: async () => false, appleSubsOf: async () => (asked++, [SUB]) });
    expect((await handleAppleToken(req(), busy.d)).status).toBe(429);
    expect(busy.apple.calls).toEqual([]);
    expect(asked).toBe(0); // the Admin API is not asked past the limit
    const dbDown = tokenDeps({ tryNow: async () => { throw new Error("db"); } });
    expect((await handleAppleToken(req(), dbDown.d)).status).toBe(500);
  });
  it("a broken .p8 → 502 «apple refused», Apple not asked, the log has only the word", async () => {
    await ready;
    const { d, saved, logs, apple } = tokenDeps({ secrets: { ...SECRETS, privateKey: "garbage ***" } });
    expect((await handleAppleToken(req(), d)).status).toBe(502);
    expect(saved).toEqual([]);
    expect(apple.calls).toEqual([]);
    expect(logs).toEqual(["apple-token: exchange failed (bad_secret)"]);
  });
});

// ------------------------------------------------------------------ delete-account step 2a
function deleteDeps(o: { apple?: (path: string, form: URLSearchParams, n: number) => { status: number; body?: unknown } | "hang" | "throw"; row?: boolean; secrets?: boolean; now?: () => number; dropThrows?: boolean } = {}) {
  const order: string[] = [];
  const logs: string[] = [];
  const dropped: unknown[][] = [];
  const failed: unknown[][] = [];
  const apple = fakeApple(o.apple ?? (() => ({ status: 200 })));
  const d: DeleteDeps = {
    userOf: async () => UID,
    deleteAsUser: async () => (order.push("rpc"), { data: { deleted: true, repeat: false }, error: null }),
    closeSignIn: async () => (order.push("close"), { error: null }),
    apple: {
      secrets: (cid) => (o.secrets === false ? null : { ...SECRETS, clientId: cid }),
      tokenOf: async () => (order.push("get"), o.row === false ? null : { clientId: CLIENT, refreshToken: "rt-secret-9" }),
      drop: async (...a) => {
        order.push("drop");
        if (o.dropThrows) throw new Error("db down");
        dropped.push(a);
      },
      fail: async (...a) => {
        order.push("fail");
        failed.push(a);
      },
      fetch: async (url, init) => (order.push("apple"), apple.fetch(url, init)),
      now: o.now,
    },
    log: (m) => logs.push(m),
    wait: async () => {},
  };
  return { d, order, logs, dropped, failed, apple };
}
const delReq = () => req({ body: JSON.stringify({ confirm: "DELETE" }) });

describe("delete-account step 2a — С3, С4, С5, С8", () => {
  it("С3: after the data is closed and before the sign-in closes, Apple revokes the kept token, then the row goes; the answer is as before", async () => {
    await ready;
    const { d, order, dropped, apple, logs } = deleteDeps();
    const r = await handleDelete(delReq(), d);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toEqual({ deleted: true, auth: "done", result: { deleted: true, repeat: false } });
    expect(order).toEqual(["rpc", "get", "apple", "drop", "close"]);
    expect(apple.calls[0].path).toBe("/auth/revoke");
    expect(apple.calls[0].form.get("token")).toBe("rt-secret-9");
    expect(apple.calls[0].form.get("client_id")).toBe(CLIENT);
    expect(dropped).toEqual([[UID]]);
    expect(r.body + logs.join()).not.toMatch(/rt-secret/);
  });
  it("a refused deletion (wrong word, last owner) does not touch Apple", async () => {
    await ready;
    const { d, order } = deleteDeps();
    d.deleteAsUser = async () => (order.push("rpc"), { error: { message: "type DELETE", code: "OD001" } });
    expect((await handleDelete(delReq(), d)).status).toBe(400);
    expect(order).toEqual(["rpc"]);
  });
  it("С4: Apple fails three times (our config, 5xx…) — the account is deleted all the same; the row STAYS, the failure keeps Apple's word only", async () => {
    await ready;
    const { d, dropped, failed, apple, logs } = deleteDeps({ apple: () => ({ status: 400, body: { error: "invalid_client" } }) });
    const r = await handleDelete(delReq(), d);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body).auth).toBe("done");
    expect(apple.calls.length).toBe(3);
    expect(dropped).toEqual([]);
    expect(failed).toEqual([[UID, "invalid_client"]]);
    expect(logs.join()).not.toMatch(/rt-secret/);
  });
  it("a final answer (invalid_grant: the token is dead anyway) drops the row at once, with the word", async () => {
    await ready;
    const { d, dropped, failed, apple } = deleteDeps({ apple: () => ({ status: 400, body: { error: "invalid_grant" } }) });
    await revokeApple(UID, d, async () => {});
    expect(apple.calls.length).toBe(1);
    expect(dropped).toEqual([[UID, "invalid_grant"]]);
    expect(failed).toEqual([]);
  });
  it("a broken .p8 never throws: Apple is not asked, the row stays, the failure is «bad_secret»", async () => {
    await ready;
    const { d, failed, apple } = deleteDeps();
    d.apple!.secrets = (cid) => ({ ...SECRETS, privateKey: "-----BEGIN PRIVATE KEY-----\nnot base64 ***\n-----END PRIVATE KEY-----", clientId: cid });
    await revokeApple(UID, d, async () => {});
    expect(apple.calls).toEqual([]);
    expect(failed).toEqual([[UID, "bad_secret"]]);
  });
  it("С4: the step keeps to 8 s — no new try that could not end inside the budget", async () => {
    await ready;
    let t = 0;
    // each request «takes» 3 s on the fake clock: 0 → 3 → 6; a third would end at 9 > 8 — not started
    const { d, apple, dropped, failed } = deleteDeps({ now: () => t, apple: () => ((t += 3000), { status: 503 }) });
    await revokeApple(UID, d, async () => {});
    expect(apple.calls.length).toBe(2);
    expect(t).toBeLessThanOrEqual(APPLE_BUDGET_MS);
    expect(dropped).toEqual([]);
    expect(failed).toEqual([[UID, "http_503"]]);
  });
  it("Apple answers on the second try — one drop, no failure", async () => {
    await ready;
    const { d, dropped, apple } = deleteDeps({ apple: (_p, _f, n) => (n === 1 ? "throw" : { status: 200 }) });
    await revokeApple(UID, d, async () => {});
    expect(apple.calls.length).toBe(2);
    expect(dropped).toEqual([[UID]]);
  });
  it("С5: no row — Apple is not asked; no secrets — Apple is not asked, the row stays and «no_secrets» is noted", async () => {
    await ready;
    const none = deleteDeps({ row: false });
    expect((await handleDelete(delReq(), none.d)).status).toBe(200);
    expect(none.order).toEqual(["rpc", "get", "close"]);
    const noSecrets = deleteDeps({ secrets: false });
    expect((await handleDelete(delReq(), noSecrets.d)).status).toBe(200);
    expect(noSecrets.order).toEqual(["rpc", "get", "fail", "close"]);
    expect(noSecrets.failed).toEqual([[UID, "no_secrets"]]);
    expect(noSecrets.logs).toEqual(["delete-account: apple secrets missing"]);
    const old = deleteDeps();
    delete old.d.apple;
    expect((await handleDelete(delReq(), old.d)).status).toBe(200);
  });
  it("a failed drop after Apple's «ok» never changes the answer", async () => {
    await ready;
    const first = deleteDeps({ dropThrows: true });
    const r = await handleDelete(delReq(), first.d);
    expect(r.status).toBe(200);
    expect(first.logs).toContain("delete-account: apple revoke step failed");
    expect(first.order.at(-1)).toBe("close");
  });
  it("С8: the step runs before the sign-in closes and reading does not take the token — a crash in it leaves both for the repeat", async () => {
    await ready;
    // a crash in the step = the process ends before close: everything before close is all that happened
    const { d, order } = deleteDeps();
    await handleDelete(delReq(), d);
    expect(order.indexOf("get")).toBeLessThan(order.indexOf("close"));
    expect(order.indexOf("drop")).toBeLessThan(order.indexOf("close"));
    // the repeat (delete_account answers repeat: true) runs the step again (the row itself survives a read — T485)
    const again = deleteDeps();
    again.d.deleteAsUser = async () => ({ data: { deleted: true, repeat: true }, error: null });
    expect((await handleDelete(delReq(), again.d)).status).toBe(200);
    expect(again.apple.calls.map((c) => c.form.get("token"))).toEqual(["rt-secret-9"]);
    expect(again.dropped).toEqual([[UID]]);
  });

});
