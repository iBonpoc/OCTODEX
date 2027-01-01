/** #5582: Thumbtack's own webhook → a lead. The event — the shape of Thumbtack's schema (NegotiationCreatedV4, MessageSentV4), invented people. */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MAX_BODY, MAX_HOOK_BODY, RETRY_BUSY_S, RETRY_FLOOD_S, handleIntake, hookKey, pathKey, type IntakeCall, type IntakeDeps, type Req } from "../../../supabase/functions/lead-intake/handler";
import { priceCents, thumbtack } from "../../../supabase/functions/lead-intake/thumbtack";

const KEY = `gxk_${"b".repeat(64)}`;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const basic = (pair: string) => `Basic ${btoa(pair)}`;
const lead = (over: Record<string, unknown> = {}, ask: Record<string, unknown> = {}) => ({
  event: { eventType: "NegotiationCreatedV4", description: "A new lead", webhookID: "1", triggeredAt: "2027-01-01T20:00:00Z" },
  data: {
    negotiationID: "5343987659230309812", createdAt: "2027-01-01T20:00:00Z",
    customer: { customerID: "2", firstName: "Maria", lastName: "Lopez", phone: "747-555-0134" },
    business: { businessID: "3", name: "Acme Gutters", imageURL: "", accessCode: "1234567" },
    request: {
      requestID: "4", description: "Need new gutters before the rain.", category: { categoryID: "5", name: "Gutter Installation" },
      location: { city: "Glendale", state: "CA", zipCode: "91205" },
      details: [{ question: "How many stories?", answer: "1 story" }, { question: "Remove old gutters", answer: "Yes" }, { question: "Notes", answer: "" }],
      attachments: [{ url: "https://x.test/1.jpg" }, { url: "https://x.test/2.jpg" }], proposedTimes: [], ...ask,
    },
    leadPrice: "$45.50", ...over,
  },
});
function run(body: unknown, o: { auth?: string; status?: string; reason?: string; raw?: string; signal?: string; origin?: string; at?: string; method?: string } = {}) {
  const calls: IntakeCall[] = [];
  const logs: string[] = [];
  const signals: [string, string][] = [];
  const h: Record<string, string> = { authorization: o.auth ?? basic(`gorix:${KEY}`), ...(o.origin ? { origin: o.origin } : {}) };
  const req: Req = { method: o.method ?? "POST", url: `https://x.supabase.co/functions/v1/lead-intake${o.at ?? ""}`, header: (n) => h[n.toLowerCase()] ?? null, text: async () => o.raw ?? JSON.stringify(body) };
  const d = {
    submit: async (c: IntakeCall) => (calls.push(c), { status: o.status ?? "accepted", reason: o.reason ?? null }),
    signal: async (hash: string, kind: string) => {
      if (o.signal === "throws") throw new Error("no function");
      signals.push([hash, kind]);
      return { status: o.signal ?? "ok" };
    },
    formInfo: async () => ({}), verifyCaptcha: null,
    sha256: async (s: string) => sha(s), hmac: null, allowedOrigin: () => false, ipHeaders: [], now: () => 0, wait: async () => {}, log: (m: string) => logs.push(m),
  } as unknown as IntakeDeps;
  return handleIntake(req, d).then((res) => ({ res, calls, logs, signals }));
}

describe("Thumbtack's webhook (#5582)", () => {
  it("a new lead: every field in its place, the price in cents, the key as the password of Basic Auth", async () => {
    const { res, calls } = await run(lead());
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ kind: "webhook", tokenHash: sha(KEY), eventKey: "e:tt:5343987659230309812" });
    expect(calls[0].payload).toEqual({
      name: "Maria Lopez", phone: "747-555-0134", city: "Glendale", state: "CA", zip: "91205", service: "Gutter Installation",
      message: "Need new gutters before the rain. · How many stories? 1 story · Remove old gutters: Yes",
      provider: "thumbtack", provider_ref: "5343987659230309812", cost_cents: "4550",
    });
  });
  it("the street, when Thumbtack has one; «Bearer» works as before", async () => {
    const { calls } = await run(lead({}, { location: { address1: "1423 Oak St", address2: "Apt 2", city: "Glendale", state: "CA", zipCode: "91205" } }), { auth: `Bearer ${KEY}` });
    expect(calls[0].payload.address).toBe("1423 Oak St, Apt 2");
  });
  it("a message and a review are taken and make no lead", async () => {
    for (const eventType of ["MessageCreatedV4", "ReviewCreatedV4"]) {
      const { res, calls } = await run({ event: { eventType }, data: { messageID: "9", text: "1423 Oak St, 818-555-0162" } });
      expect([res.status, calls.length]).toEqual([200, 0]);
    }
  });
  it("#5588 whatever comes by a right key marks its link: a message, a review, an event not known, an empty body; a lead is marked by the base", async () => {
    const kinds: [unknown, string][] = [
      [{ event: { eventType: "MessageCreatedV4" }, data: { text: "x" } }, "message"], [{ event: { eventType: "ReviewCreatedV4" }, data: {} }, "review"],
      [{ event: { eventType: "NegotiationUpdatedV4" }, data: {} }, "other"], [{ event: { eventType: "WebhookTest" } }, "other"],
      [{ event: { eventType: "NegotiationCreatedV4" } }, "other"], [{}, "other"],
    ];
    for (const [body, kind] of kinds) {
      const { res, calls, signals } = await run(body);
      expect([res.status, calls.length, signals]).toEqual([200, 0, [[sha(KEY), kind]]]);
    }
    for (const raw of ["", " \n"]) expect((await run(null, { raw })).res.status).toBe(200);
    expect((await run(lead())).signals).toEqual([]);
  });
  it("#5588 a wrong key is 401 for every kind; not JSON and too long are refused, the link is marked", async () => {
    for (const raw of ["", "{}", "not json", JSON.stringify({ event: { eventType: "MessageCreatedV4" }, data: {} }), "x".repeat(MAX_HOOK_BODY + 1)])
      expect((await run(null, { raw, signal: "unknown" })).res.status).toBe(401);
    for (const raw of ["not json", "[1]", "x".repeat(MAX_HOOK_BODY + 1)]) {
      const { res, signals } = await run(null, { raw });
      expect([res.status, signals]).toEqual([400, [[sha(KEY), "other"]]]);
    }
  });
  it("#5588 the day's limit and a base that does not answer (or has no such function yet) — 503 and when to come again; a request held or refused by hand — 200", async () => {
    const flood = await run(lead(), { status: "rejected", reason: "flood" });
    expect([flood.res.status, flood.res.headers["Retry-After"]]).toEqual([503, String(RETRY_FLOOD_S)]);
    const none = await run({ event: { eventType: "MessageCreatedV4" }, data: {} }, { signal: "throws" });
    expect([none.res.status, none.res.headers["Retry-After"]]).toEqual([503, String(RETRY_BUSY_S)]);
    for (const o of [{ status: "held", reason: "daily_limit" }, { status: "rejected" }, { status: "merged" }]) expect((await run(lead(), o)).res.status).toBe(200);
    expect([...flood.logs, ...none.logs].join()).not.toMatch(/gxk_|Maria|0134/);
  });
  it("the log never has a word of the client's", async () => {
    const all = (await run(lead())).logs.concat((await run({ event: { eventType: "MessageCreatedV4" }, data: { text: "1423 Oak St" } })).logs).join("\n");
    expect(all).toContain("photos:2");
    expect(all).not.toMatch(/Maria|Lopez|0134|Glendale|91205|rain|Oak|1234567|534398/);
  });
  it("a wrong key, a browser, a body too long are refused; a long one of Thumbtack's is taken", async () => {
    expect((await run(lead(), { status: "unknown" })).res.status).toBe(401);
    expect((await run(lead(), { auth: basic("gorix:gxk_short") })).res.status).toBe(401);
    expect((await run(lead(), { auth: basic("gorix:nothing") })).res.status).toBe(401);
    expect((await run(lead(), { auth: basic(`${KEY}:`) })).res.status).toBe(401);
    expect((await run(lead(), { auth: "" })).res.status).toBe(403);
    expect((await run(lead(), { origin: "https://gorix.expo.app" })).res.status).toBe(403);
    const long = (n: number) => lead({}, { attachments: [{ url: "x".repeat(n) }] });
    expect((await run(long(MAX_BODY))).res.status).toBe(200);
    expect((await run(long(MAX_HOOK_BODY))).res.status).toBe(400);
  });
  it("the price: dollars of Thumbtack → whole cents, junk → none", () => {
    expect(["$25.00", "$1,025.5", "7", "$0.99", "0"].map(priceCents)).toEqual(["2500", "102550", "700", "99", "0"]);
    expect(["", "free", "-$5", "$1.234", "1,2", null, undefined, {}].map(priceCents)).toEqual(Array(8).fill(undefined));
  });
  it("another service with an event and data of its own still makes its lead (#5582 review)", async () => {
    const { calls } = await run({ name: "Ann Lee", phone: "(626) 555-0113", event_id: "z1", event: { eventType: "new_lead" }, data: { x: 1 } });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ eventKey: "e:z1", payload: { name: "Ann Lee" } });
  });
  it("an emoji on the cut is not left in half; a price not read goes as it is; a number for an id is not used", async () => {
    const { calls } = await run(lead({ leadPrice: "45.50 USD", negotiationID: 5343987659230309812 }, { description: `${"a".repeat(1999)}😀` }));
    expect(calls[0].payload.message).toBe("a".repeat(1999));
    expect(calls[0].payload.cost_cents).toBe("45.50 USD");
    expect(calls[0].eventKey.startsWith("h:")).toBe(true);
  });
  it("no phone — 422 and a line in the log without the client's words", async () => {
    const { res, logs } = await run(lead(), { status: "invalid" });
    expect(res.status).toBe(422);
    expect(logs.join()).toContain("thumbtack lead invalid");
    expect((await run(lead(), { status: "unknown" })).logs).toEqual([]);
  });
  it("another service's event is not Thumbtack's; broken parts do not throw", () => {
    expect(thumbtack({ name: "Ann", phone: "1" })).toBeNull();
    expect(thumbtack({ event: { eventType: "new_lead" }, data: {}, email: "a@b.co" })).toBeNull();
    expect(thumbtack({ event: { eventType: "NegotiationCreatedV4" } })).toEqual({ kind: "other", signal: "other", type: "unknown event" });
    expect(thumbtack({ event: { eventType: "NegotiationCreatedV4" }, data: { request: [], customer: null } })).toMatchObject({ kind: "lead", eventId: "" });
  });
  it("the key from the header: Bearer, Basic, else nothing", () => {
    expect([`Bearer ${KEY}`, basic(`any:${KEY}`), basic(KEY)].map(hookKey)).toEqual([KEY, KEY, KEY]);
    expect(["", "Basic ???", "Digest x", "Basic"].map(hookKey)).toEqual(["", "", "", ""]);
  });
  it("one link: the key at the end of the address, no header — the same lead; the header, when it is there, is the one asked", async () => {
    const { res, calls, logs } = await run(lead(), { auth: "", at: `/${KEY}` });
    expect(res.status).toBe(200);
    expect(calls[0]).toMatchObject({ kind: "webhook", tokenHash: sha(KEY), eventKey: "e:tt:5343987659230309812" });
    expect(logs.join("\n")).not.toContain("gxk_");
    const other = `gxk_${"c".repeat(64)}`;
    expect((await run(lead(), { auth: basic(`gorix:${other}`), at: `/${KEY}` })).calls[0].tokenHash).toBe(sha(other));
  });
  it("one link: a wrong, cut or unknown key — 401, never the page's answer; a browser and a GET get nothing by it", async () => {
    expect((await run(lead(), { auth: "", at: `/${KEY}`, status: "unknown" })).res.status).toBe(401);
    for (const at of [`/${KEY.slice(0, -1)}`, `/${KEY}0`, "/gxk_"]) {
      const { res, calls } = await run(lead(), { auth: "", at });
      expect([at, res.status, calls.length]).toEqual([at, 401, 0]);
    }
    expect((await run(lead(), { auth: "", at: `/${KEY}`, origin: "https://gorix.expo.app" })).res.status).toBe(403);
    expect((await run(lead(), { auth: "", at: `/${KEY}`, method: "GET" })).res.status).toBe(403);
    expect((await run(lead(), { auth: "", at: `?k=${KEY}` })).res.status).toBe(403);
  });
  it("the key from the address", () => {
    const u = "https://x.supabase.co/functions/v1/lead-intake";
    expect([`${u}/${KEY}`, `${u}/${KEY}/`, `${u}/${KEY}?a=1`, `https://x.supabase.co/lead-intake/${KEY}`].map(pathKey)).toEqual([KEY, KEY, KEY, KEY]);
    expect([u, `${u}/`, `${u}/abc`, `${u}?t=gxk_1`, `${u}/a/${KEY}`, `${u}?u=/lead-intake/${KEY}`, `https://x.supabase.co/other/${KEY}`].map(pathKey)).toEqual(["", "", "", "", "", "", ""]);
  });
});
