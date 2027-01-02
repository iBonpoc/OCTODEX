/**
 * #5663: the door …/lead-intake/check — «is GoRix ready to take what comes by this way in». The person's own sign-in decides what they may ask of;
 * somebody else's, deleted, not signed in and a bad id have one answer; nothing is written. The ids and tokens are invented.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkIntake, isCheckDoor, isRefusal, NO_LINK_HASH, type CheckDeps } from "../../../supabase/functions/lead-intake/check";
import { isPhotosDoor, pathKey, SITE_ORIGIN, type Req } from "../../../supabase/functions/lead-intake/handler";

const SITE = "https://gorix.expo.app";
const URL_ = "https://x.supabase.co/functions/v1/lead-intake/check";
const MINE = "ee582000-0000-4000-8000-0000000000a1";
const OFF = "ee582000-0000-4000-8000-0000000000a2";
const THEIRS = "ee582000-0000-4000-8000-0000000000b1";
const JWT = "aaa.bbb.ccc";

const req = (o: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Req => {
  const h: Record<string, string> = { origin: SITE, authorization: `Bearer ${JWT}`, ...o.headers };
  for (const k of Object.keys(h)) if (h[k] === "") delete h[k];
  return { method: o.method ?? "POST", url: URL_, header: (n) => h[n.toLowerCase()] ?? null, text: async () => (typeof o.body === "string" ? o.body : JSON.stringify(o.body ?? { id: MINE })) };
};
function deps(o: { read?: "throw"; alive?: "throw" } = {}) {
  const asked: string[] = [];
  const logs: string[] = [];
  const d: CheckDeps = {
    allowedOrigin: (x) => SITE_ORIGIN.test(x),
    // the row's policy: the signed-in person sees the company's own ways in
    endpoint: async (id, jwt) => {
      asked.push(`row ${id} ${jwt}`);
      if (o.read) throw new Error("check 57014");
      return id === MINE ? { enabled: true } : id === OFF ? { enabled: false } : null;
    },
    intakeAlive: async () => {
      asked.push("alive");
      if (o.alive) throw new Error("rpc intake_form 57014");
      return {};
    },
    log: (m) => logs.push(m),
  };
  return { d, asked, logs };
}
const said = async (r: Req, o?: Parameters<typeof deps>[0]) => {
  const k = deps(o);
  const res = await checkIntake(r, k.d);
  return { ...k, status: res.status, body: res.body && JSON.parse(res.body), raw: `${res.status} ${res.body} ${JSON.stringify(res.headers)}`, headers: res.headers };
};

describe("lead-intake/check", () => {
  it("ready: the row with the person's sign-in, then the road a lead comes by", async () => {
    const r = await said(req());
    expect([r.status, r.body]).toEqual([200, { ok: true, state: "ready" }]);
    expect(r.asked).toEqual([`row ${MINE} ${JWT}`, "alive"]);
    expect(r.headers["Access-Control-Allow-Origin"]).toBe(SITE);
    expect(r.headers["Access-Control-Allow-Headers"]).toMatch(/authorization/);
    expect(r.headers["Cache-Control"]).toBe("no-store");
  });
  it("switched off", async () => {
    expect((await said(req({ body: { id: OFF } }))).body).toEqual({ ok: true, state: "off" });
  });
  it("somebody else's, not there, not signed in, a link's key, a bad id or body — one and the same answer", async () => {
    const answers = await Promise.all([
      req({ body: { id: THEIRS } }), req({ body: { id: "ee582000-0000-4000-8000-00000000dead" } }),
      req({ headers: { authorization: "" } }), req({ headers: { authorization: "Basic YTpi" } }), req({ headers: { authorization: `Bearer gxk_${"b".repeat(64)}` } }),
      req({ headers: { authorization: "Bearer sb_publishable_invented" } }),
      req({ body: { id: "1 or 1=1" } }), req({ body: { id: [MINE] } }), req({ body: {} }), req({ body: "null" }), req({ body: "{" }), req({ headers: { "content-length": "99999" } }),
    ].map((r) => said(r)));
    expect(new Set(answers.map((a) => a.raw)).size).toBe(1);
    expect([answers[0].status, answers[0].body]).toEqual([404, { ok: false, code: "not_found" }]);
    // without a sign-in the database is not asked at all
    expect(answers[2].asked).toEqual([]);
    expect(answers[4].asked).toEqual([]);
  });
  it("the database does not answer, for the person or on the lead's road — «busy», never «ready»; no id and no token in the log", async () => {
    for (const o of [{ read: "throw" }, { alive: "throw" }] as const) {
      const r = await said(req(), o);
      expect([r.status, r.body]).toEqual([503, { ok: false, code: "busy" }]);
      expect(r.logs).toEqual(["intake: check failed"]);
    }
  });
  it("only the app's own sites, or the phone's app, which sends no origin", async () => {
    expect((await said(req({ headers: { origin: "https://evil.test" } }))).status).toBe(403);
    expect((await said(req({ headers: { origin: "" } }))).status).toBe(200);
    expect((await said(req({ method: "OPTIONS" }))).status).toBe(204);
    expect((await said(req({ method: "OPTIONS", headers: { origin: "https://evil.test" } }))).status).toBe(403);
    expect((await said(req({ method: "GET" }))).status).toBe(405);
  });
  it("«not for this person» is told from «the database is down»", () => {
    for (const [status, code] of [[401, "PGRST301"], [401, "PGRST303"], [403, "42501"], [401, "42501"]] as const) expect(isRefusal(status, code)).toBe(true);
    for (const [status, code] of [[500, "57014"], [503, "PGRST001"], [504, undefined], [0, ""], [400, "42703"]] as const) expect(isRefusal(status, code)).toBe(false);
  });
  it("the address is the check's alone: not a link's key, not the photos' door", () => {
    expect(isCheckDoor(URL_) && isCheckDoor(`${URL_}/`)).toBe(true);
    expect(pathKey(URL_)).toBe("");
    expect(isPhotosDoor(URL_)).toBe(false);
    for (const u of ["https://x.supabase.co/functions/v1/lead-intake", `https://x.supabase.co/functions/v1/lead-intake/gxk_${"c".repeat(64)}`, `${URL_}/x`]) expect(isCheckDoor(u)).toBe(false);
  });
  it("as deployed: the row is read with the person's sign-in, never the service key; the service only reads, by a link nobody has", () => {
    const src = readFileSync(new URL("../../../supabase/functions/lead-intake/index.ts", import.meta.url), "utf8");
    const door = src.slice(src.indexOf("async function serveCheck"), src.indexOf("async function serve(req"));
    expect(door).toContain("SUPABASE_ANON_KEY");
    expect(door).toMatch(/Authorization: `Bearer \$\{jwt\}`/);
    expect(door).not.toMatch(/\badmin\b|SERVICE|insert|update|upsert|delete\(/);
    expect([...door.matchAll(/rpc\("(\w+)", \{([^}]*)\}/g)].map((m) => [m[1], m[2].trim()])).toEqual([["intake_form", "p_token_hash: NO_LINK_HASH"]]);
    expect(NO_LINK_HASH).toMatch(/^0{64}$/);
    expect(src).toMatch(/if \(isCheckDoor\(req\.url\)\) return serveCheck\(req\);/);
  });
});
