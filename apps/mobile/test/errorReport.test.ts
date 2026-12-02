/** #1555, spec 78 §4, §9: the app's own error records — the first line of cleaning and the buffer (С4, С6, С7, С10, С17). */
import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
import {
  BATCH_MAX,
  BUFFER_MAX,
  MESSAGE_OK,
  bodyOf,
  frameOf,
  mergeInto,
  messageOf,
  parseBuffer,
  reportOf,
  routeOf,
  sendableFor,
  stackOf,
  type ErrorItem,
} from "../src/data/errorReport";
import { createBuffer, ERRORS_KEY, FATAL_WAIT_MS, globalHandlerOf, mayFlush, outboxRecordsOf, parseStored, SEND_EVERY_MS } from "../src/data/errorBuffer";

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";
const DEV = { appVersion: "1.0.0", build: 18, platform: "ios", os: "18.1" };
const item = (over: Partial<ErrorItem> = {}): ErrorItem => ({
  uid: A, companyId: null, kind: "js", message: "TypeError", stack: "", route: "/leads", count: 1, at: "2026-12-02T12:00:00.000Z", ...over,
});

describe("С4 nothing of the person or the client leaves the phone", () => {
  const POISON = ["ann@client.com", "555", "123-4567", "Ann Smith", "AbCdEf123456789xyz", "secret", "x.supabase.co", "José", "Иван"];
  const e = Object.assign(new TypeError('Cannot read "Ann Smith" of ann@client.com (555) 123-4567 /p/AbCdEf123456789xyz'), {
    stack: [
      'TypeError: Cannot read "Ann Smith" of ann@client.com',
      "    at renderName (https://x.supabase.co/_expo/static/js/web/index-1.js?token=secret#access_token=secret:12:34)",
      "    at Иван (src/a.tsx:1:2)",
      "    at address at index.android.bundle:1:234567",
      "renderRow@https://gorix.expo.app/_expo/static/js/web/entry.js:5:6",
      "    at José (ann@client.com:1:1)",
    ].join("\n"),
  });
  const r = reportOf(e, "js", { uid: A, companyId: null, route: routeOf(["(tabs)", "customer", "Ann Smith", "[id]"]) });
  it("the message is the name only, never the error's text", () => {
    expect(r.message).toBe("TypeError");
  });
  it("frames: no site address, no query or fragment, no names that are not identifiers", () => {
    expect(r.stack).toBe(
      ["renderName @ _expo/static/js/web/index-1.js:12:34", "<anonymous> @ src/a.tsx:1:2", "<anonymous> @ index.android.bundle:1:234567",
        "renderRow @ _expo/static/js/web/entry.js:5:6"].join("\n"),
    );
  });
  it("no poison string anywhere in the record or its body", () => {
    const all = JSON.stringify(bodyOf([r], DEV));
    for (const p of POISON) expect(all).not.toContain(p);
    expect(r.route).toBe("/(tabs)/customer/[id]/[id]");
  });
  it("a code passes, a word or a name after the colon does not", () => {
    expect(messageOf({ name: "ServerError", code: "23505", status: 409 })).toBe("ServerError: 23505 · 409");
    expect(messageOf(null, "OutboxRejected", ["photo.add", "client_owes"])).toBe("OutboxRejected: photo.add · client_owes");
    expect(messageOf({ name: "Error", code: "Maria" })).toBe("Error");
    expect(messageOf({ name: "Ann Smith" })).toBe("Error");
    for (const m of ["TypeError", "ServerError: 23505", "OutboxStuck: visit.save"]) expect(MESSAGE_OK.test(m)).toBe(true);
  });
  it("frames the server would refuse are not sent", () => {
    expect(frameOf('    at foo ("quoted":1:2)')).toBeNull();
    expect(frameOf("random text")).toBeNull();
    expect(stackOf({ stack: Array.from({ length: 40 }, (_, i) => `    at f${i} (src/a.tsx:${i + 1}:1)`).join("\n") }).split("\n")).toHaveLength(15);
  });
});

describe("С9 a render crash: one record, no text of the error", () => {
  it("name and frames only", () => {
    const e = Object.assign(new Error("Cannot read property 'name' of Ann"), { stack: "Error: Cannot read\n    at VisitCard (src/features/visit.tsx:10:5)" });
    const r = reportOf(e, "render", { uid: A, companyId: B, route: "/visit/[id]" });
    expect(r).toMatchObject({ kind: "render", message: "Error", stack: "VisitCard @ src/features/visit.tsx:10:5", count: 1 });
    expect(JSON.stringify(r)).not.toContain("Ann");
  });
});

describe("С10 an outbox refusal: the op's kind and code only", () => {
  it("no field of the op, no stack", () => {
    const r = reportOf(null, "outbox", { uid: A, companyId: B, route: null, name: "OutboxRejected", codes: ["payment.record", "client_owes"] });
    expect(r).toMatchObject({ kind: "outbox", message: "OutboxRejected: payment.record · client_owes", stack: "", companyId: B });
  });
});

describe("the buffer", () => {
  it("folds the same error (another line number) and keeps the newest 50", () => {
    let b = mergeInto([], item({ stack: "f @ a.tsx:1:2" }));
    b = mergeInto(b, item({ stack: "f @ a.tsx:9:9" }));
    expect(b).toHaveLength(1);
    expect(b[0].count).toBe(2);
    for (let i = 0; i < 60; i++) b = mergeInto(b, item({ message: `E${String.fromCharCode(65 + (i % 26))}${i}` }));
    expect(b).toHaveLength(BUFFER_MAX);
  });
  it("С17 another person's records never go under me; those from before the sign-in do", () => {
    const b = [item({ uid: B, message: "BError" }), item({ uid: null, message: "Before" }), item({ message: "Mine" })];
    expect(sendableFor(b, A).map((x) => x.message)).toEqual(["Before", "Mine"]);
  });
  it("a broken read starts over", () => {
    expect(parseBuffer("{nope")).toEqual([]);
    expect(parseBuffer('{"a":1}')).toEqual([]);
    expect(parseBuffer(JSON.stringify([item(), { kind: "evil" }]))).toHaveLength(1);
  });
  it("the body: up to 20, no uid, no time", () => {
    const body = bodyOf(Array.from({ length: 25 }, (_, i) => item({ message: `E${i}` })), DEV);
    expect(body).toHaveLength(BATCH_MAX);
    expect(Object.keys(JSON.parse(JSON.stringify(body[0]))).sort()).toEqual(["app_version", "build", "kind", "message", "os", "platform", "route"]);
  });
});

describe("С6 / С7 sending", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { m, store: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => void m.set(k, v) } };
  };
  it("С6 no network: the batch waits on the phone; with the network it leaves and the buffer is empty", async () => {
    const { m, store } = mem();
    const buf = createBuffer(store);
    await buf.record(item({ uid: null }));
    const offline = vi.fn(async () => ({ error: { message: "TypeError: Failed to fetch", code: "" } }));
    expect(await buf.flush({ uid: A, device: DEV, send: offline, now: 0 })).toBe(0);
    expect(buf.items()).toHaveLength(1);
    await buf.settled();
    expect(parseStored(m.get(ERRORS_KEY)!).items).toHaveLength(1);
    // not again within the minute
    const ok = vi.fn(async () => ({ error: null }));
    expect(await buf.flush({ uid: A, device: DEV, send: ok, now: 1000 })).toBe(0);
    expect(ok).not.toHaveBeenCalled();
    expect(await buf.flush({ uid: A, device: DEV, send: ok, now: SEND_EVERY_MS + 1 })).toBe(1);
    expect(buf.items()).toHaveLength(0);
    await buf.settled();
    expect(parseStored(m.get(ERRORS_KEY)!).items).toEqual([]);
  });
  it("С7 the server refused (a limit, a bad body): the batch leaves anyway — never sent forever", async () => {
    const { store } = mem();
    const buf = createBuffer(store);
    await buf.record(item());
    expect(await buf.flush({ uid: A, device: DEV, send: async () => ({ error: { code: "42501", message: "permission denied" } }), now: 0 })).toBe(1);
    expect(buf.items()).toHaveLength(0);
  });
  it("С17 under B: A's records stay, unsent; an account deleted drops its own records", async () => {
    const { store } = mem();
    const buf = createBuffer(store);
    await buf.record(item({ message: "AError" }));
    const send = vi.fn(async () => ({ error: null }));
    expect(await buf.flush({ uid: B, device: DEV, send, now: 0 })).toBe(0);
    expect(send).not.toHaveBeenCalled();
    await buf.record(item({ uid: B, message: "BError" }));
    buf.forget(A);
    expect(buf.items().map((x) => x.message)).toEqual(["BError"]);
  });
  it("records survive a restart (read back from the key)", async () => {
    const { store } = mem();
    const one = createBuffer(store);
    await one.record(item({ message: "Saved" }));
    await one.settled();
    const two = createBuffer(store);
    await two.record(item({ message: "New" }));
    await two.settled();
    expect(two.items().map((x) => x.message)).toEqual(["Saved", "New"]);
  });
});

describe("the server's route words = the app's static route segments (app.client_error_route_words)", () => {
  it("every static segment of src/app is known to the server", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const root = path.resolve(__dirname, "..");
    const migDir = path.resolve(root, "../../supabase/migrations");
    const mig = fs.readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort()
      .map((f) => fs.readFileSync(path.join(migDir, f), "utf8")).filter((t) => t.includes("function app.client_error_route_words")).pop();
    expect(mig, "the migration of app.client_error_route_words").toBeTruthy();
    const body = mig!.slice(mig!.lastIndexOf("create or replace function app.client_error_route_words"));
    const list = body.slice(body.indexOf("array["), body.indexOf("]", body.indexOf("array[")));
    const words = new Set([...list.matchAll(/'([^']+)'/g)].map((m) => m[1]));
    const segs = new Set<string>();
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const name = e.isDirectory() ? e.name : e.name.replace(/\.tsx?$/, "");
        if (!(e.isDirectory() || /\.tsx?$/.test(e.name))) continue;
        if (!/^[[(_]/.test(name) && name !== "index") segs.add(name);
        if (e.isDirectory()) walk(path.join(dir, e.name));
      }
    };
    walk(path.join(root, "src/app"));
    expect([...segs].filter((s) => !words.has(s)).sort(), "add them to app.client_error_route_words (a new migration)").toEqual([]);
  });
});

describe("review of PR-2", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { m, store: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => void m.set(k, v) } };
  };
  it("№1 a refusal kept on the phone is recorded once, not on every start", async () => {
    const { store } = mem();
    const recs = outboxRecordsOf([{ id: "op1", kind: "payment.record", reason: "client_owes" }], [{ id: "op2", kind: "visit.save" }]);
    expect(recs.map((r) => r.ref)).toEqual(["rejected:op1", "stuck:op2"]);
    for (let start = 0; start < 3; start++) {
      const buf = createBuffer(store); // a new start of the app reads the same key
      for (const r of recs) await buf.record(reportOf(null, "outbox", { uid: A, companyId: B, route: null, ...r }), r.ref);
      await buf.settled();
    }
    const last = createBuffer(store);
    await last.record(item({ message: "Other" }));
    expect(last.items().filter((x) => x.kind === "outbox").map((x) => [x.message, x.count])).toEqual([
      ["OutboxRejected: payment.record · client_owes", 1],
      ["OutboxStuck: visit.save", 1],
    ]);
  });
  it("№2 a fatal error: the previous handler (the crash) only after the record is written", async () => {
    const order: string[] = [];
    let done!: () => void;
    const written = new Promise<void>((r) => (done = r));
    const h = globalHandlerOf((_e, fatal) => order.push(`prev:${fatal}`), () => written, () => new Promise(() => {}));
    h(new Error("x"), true);
    await Promise.resolve();
    expect(order).toEqual([]);
    done();
    await written;
    await new Promise((r) => setTimeout(r, 0));
    expect(order).toEqual(["prev:true"]);
    // not fatal: right away
    h(new Error("y"), false);
    expect(order).toEqual(["prev:true", "prev:false"]);
    // a write that hangs: the crash still comes, after FATAL_WAIT_MS
    const late: string[] = [];
    const h2 = globalHandlerOf(() => late.push("prev"), () => new Promise(() => {}), (ms) => (expect(ms).toBe(FATAL_WAIT_MS), Promise.resolve()));
    h2(new Error("z"), true);
    await new Promise((r) => setTimeout(r, 0));
    expect(late).toEqual(["prev"]);
  });
  it("sending only in a cloud company, online, signed in", () => {
    expect(mayFlush("cloud", true, A)).toBe(true);
    expect(mayFlush("demo", true, A)).toBe(false);
    expect(mayFlush("cloud", false, A)).toBe(false);
    expect(mayFlush("cloud", true, null)).toBe(false);
  });
  it("№4 a wipe while reading: the record of before the wipe never reaches the disk", async () => {
    const { m, store } = mem();
    let gen = 0;
    let release!: () => void;
    const slow = { getItem: async (k: string) => { await new Promise<void>((r) => (release = r)); return m.get(k) ?? null; }, setItem: store.setItem };
    const buf = createBuffer(slow, () => gen);
    const p = buf.record(item({ uid: A, message: "Late" }));
    await new Promise((r) => setTimeout(r, 0));
    gen += 1; // the account is deleted now
    buf.forget(A);
    release();
    await p;
    expect(m.has(ERRORS_KEY)).toBe(false);
    expect(buf.items()).toEqual([]);
  });
  it("№7 a frame of a file on the device: its name only", () => {
    expect(frameOf("    at foo (address at /private/var/containers/Bundle/Application/0E1A0000-0000-4000-8000-000000000001/GoRix.app/main.jsbundle:1:234)"))
      .toBe("foo @ main.jsbundle:1:234");
    expect(frameOf("bar@/Users/ann/Library/Developer/CoreSimulator/x/main.jsbundle:5:6")).toBe("bar @ main.jsbundle:5:6");
  });
  it("№8 never longer than the server takes", () => {
    const m = messageOf({ name: "A".repeat(41), code: "C".repeat(23) + "1" }, undefined, ["D".repeat(23) + "2", "E".repeat(23) + "3"]);
    expect(m.length).toBeLessThanOrEqual(120);
    expect(m.startsWith("A".repeat(41) + ": ")).toBe(true);
  });
});
