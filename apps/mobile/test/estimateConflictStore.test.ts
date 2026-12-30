/**
 * unit:estimateConflictStore — #5505 п.1 and п.5 in the store itself: what becomes of a save the server refused, the choice «Взять с этого
 * телефона», and reading the server at once when the app is back or an estimate is on the screen. Harness as test/rejectedEstimateCopyStore.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
const storage = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storage.get(k) ?? null,
    setItem: async (k: string, v: string) => void storage.set(k, v),
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
    removeItem: async (k: string) => void storage.delete(k),
  },
}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
const auth = { ready: true, session: null as object | null, company: null as object | null, userId: null as string | null };
vi.mock("@/cloud/auth", () => ({ useAuth: () => auth }));
type SaveOp = { k: string; id: string; base?: object; doc: EstimateDoc; auto?: true; drawing?: { module: string; id: string } };
/** the server: what it has, what it answers, what it was asked */
const server = { db: null as unknown as DB, theirs: null as unknown, mark: null as unknown, loads: 0, marks: 0, sent: [] as SaveOp[], refuse: 0, /** ops of this kind get no answer */ hold: "", /** the company cannot be read */ down: false };
vi.mock("@/cloud/repo", async (orig) => ({ ...(await orig<object>()), loadCompanyDB: async () => {
    server.loads++;
    await new Promise((r) => setTimeout(r, 100));
    if (server.down) throw new Error("503");
    return structuredClone(server.db);
  } }));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: async (op: SaveOp) => {
    server.sent.push(structuredClone(op));
    if (server.hold === op.k) return new Promise(() => {});
    if (op.k === "estimate.save" && server.refuse-- > 0) throw Object.assign(new Error("changed"), { name: "PermanentError", status: 409, code: "40001", hint: "row_version_conflict" });
    if (op.k === "module.op") {
      const { m } = (op as unknown as { payload: { m?: { id: string } } }).payload;
      server.db = withGutterData(server.db, (g) => ({ ...g, measurements: g.measurements.map((x) => (x.id === m?.id ? { ...x, ...m } : x)) }));
    }
  },
  estimateOnServer: async () => server.theirs,
  estimateMark: async () => (server.marks++, server.mark),
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
const links: string[] = [];
vi.mock("@/cloud/estimateLink", () => ({ publishEstimateLinkRpc: async (id: string) => (links.push(id), { ok: true, token: "k".repeat(48) }) }));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
const active = { on: [] as (() => void)[], off: [] as (() => void)[], cb: () => active.on.forEach((f) => f()), leave: () => active.off.forEach((f) => f()) };
vi.mock("@/data/appActive", () => ({ onAppActive: (cb: () => void) => (active.on.push(cb), () => {}), onAppLeave: (cb: () => void) => (active.off.push(cb), () => {}) }));

import { render, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { gutterData, putElement, putMeasurement, withGutterData } from "../src/modules/gutters/data";
import { estimateAction, ofMeasurement } from "../src/modules/gutters/estimateLink";
import { estimateFromDrawing } from "../src/modules/gutters/view/estimateInput";
import { toElements } from "../src/modules/gutters/canvas/model";
import type { ElementRow } from "../src/modules/gutters/canvas/model";
import { SEQ_GOLDEN } from "./gutterSeqGoldenInputs";
import guttersModule from "../src/modules/gutters/module";
import { registerModule } from "../src/modules/registry";
import { makeSeed } from "../src/data/seed";
import { withSavedOn } from "../src/data/estimateConflict";
import type { DB, Estimate, EstimateBase, EstimateDoc } from "../src/data/types";
import type { RejectedOp } from "../src/data/outboxRejected";

registerModule(guttersModule);

type Value = {
  db: DB;
  rejectedOps: RejectedOp[];
  saveEstimate: (e: { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc; auto?: true; drawing?: { module: string; id: string } }) => () => boolean;
  takeRejectedEstimate: (id: string, seen: EstimateBase) => (() => boolean) | null;
  watchEstimate: (id: string) => () => void;
  publishEstimateLink: (id: string, seen: string) => Promise<{ ok: boolean; reason?: string }>;
  estimateSendHold: (id: string) => string | null;
  dismissRejected: (id: string) => () => void;
};
const valueOf = (r: Root<{ children: null }>) => (r.out as { props: { value: Value } }).props.value;
const V1 = { versionId: "v1", rowVersion: 3 }, V2 = { versionId: "v1", rowVersion: 4 };
let root: Root<{ children: null }> | null = null;
let ID = "";
const estNow = () => server.db.estimates.find((e) => e.id === ID)!;
const put = (x: Partial<Estimate>) => (server.db = { ...server.db, estimates: server.db.estimates.map((e) => (e.id === ID ? { ...e, ...x } : e)) });
const qty = (d: EstimateDoc, q: string): EstimateDoc => ({ ...d, options: d.options.map((o, i) => (i ? o : { ...o, lines: o.lines.map((l, j) => (j ? l : { ...l, quantity: q })) })) });
/** the clock is the test's own (`settle` of miniReact waits for the real one); between the steps the real loop runs (imports, storage) */
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += 50) {
    await vi.advanceTimersByTimeAsync(50);
    for (let k = 0; k < 4; k++) await new Promise((r) => setImmediate(r));
  }
};
const settle = () => wait(200);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  links.length = 0;
  storage.clear();
  active.on = [];
  active.off = [];
  Object.assign(server, { theirs: null, mark: null, loads: 0, marks: 0, sent: [], refuse: 0, hold: "", down: false });
  server.db = { ...makeSeed(), me: "u1", costsVisible: true } as DB;
  ID = server.db.estimates.find((e) => e.doc?.options[0]?.lines.length)!.id;
  put({ status: "draft", serverVersion: V1 });
});
afterEach(() => {
  root?.unmount();
  root = null;
  vi.useRealTimers();
});
async function opened() {
  Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "c1", role: "owner", companyName: "Co" } });
  const r = (root = render(StoreProvider as (p: { children: null }) => unknown, { children: null }));
  await settle();
  await wait(500);
  return r;
}
/** the phone saves its own `q`, while the server has got `their` meanwhile */
async function refused(q: string, their: EstimateDoc, flag: object = {}, times = 1) {
  const r = await opened();
  const e = valueOf(r).db.estimates.find((x) => x.id === ID)!;
  put({ doc: their, serverVersion: V2 });
  server.theirs = { status: "draft", title: e.title, base: V2, doc: their };
  server.refuse = times;
  valueOf(r).saveEstimate({ id: ID, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: qty(e.doc!, q), ...flag });
  await wait(3000);
  return r;
}
const cards = (r: Root<{ children: null }>) => valueOf(r).rejectedOps.length;
const here = (r: Root<{ children: null }>) => valueOf(r).db.estimates.find((x) => x.id === ID)!;

describe("unit:estimateConflictStore — a refused save", () => {
  const drawing = { module: "gutters", id: "m1" };
  const measured = (r: Root<{ children: null }>) => gutterData(valueOf(r).db).measurements.find((m) => m.id === "m1")?.status;
  /** Gutters on, the drawing m1 is «in the estimate» on the server */
  const withDrawing = () => {
    const company = { ...server.db.company!, modules: { gutters: { enabled: true, trialEndsAt: "2099-01-01T00:00:00Z", settings: {}, rowVersion: 1 } } };
    server.db = withGutterData({ ...server.db, company } as unknown as DB, putMeasurement({ id: "m1", label: null, status: "ready", propertyId: null, leadId: null } as never));
  };
  const marks = () => server.sent.filter((x) => x.k === "module.op") as unknown as { kind: string; payload: { m: { id: string; status: string } } }[];
  it("С1 the drawing's write over another version: no card, the server's version on the screen — and the drawing is «not in the estimate», on the server too (red before)", async () => {
    withDrawing();
    const r = await refused("7", qty(estNow().doc!, "9"), { drawing });
    expect([cards(r), String(here(r).doc!.options[0]!.lines[0]!.quantity)]).toEqual([0, "9"]);
    expect(measured(r)).toBe("draft");
    expect(marks().map((x) => [x.kind, x.payload.m.id, x.payload.m.status])).toEqual([["measurement.save", "m1", "draft"]]);
    expect(server.sent.filter((x) => x.k === "estimate.save")).toHaveLength(1);
  });
  it("С1 after the refusal «Обновить смету» stands, and its press puts the whole drawing into the estimate (red before: 252 ft went to the client, nothing said)", async () => {
    withDrawing();
    const all = toElements(SEQ_GOLDEN.ref!(), "m1") as ElementRow[];
    const longer = JSON.parse(JSON.stringify(all).replace(/"lengthIn":(-?[\d.]+)/g, (_, n) => `"lengthIn":${Number(n) * 2}`)) as ElementRow[];
    const drawn = (els: ElementRow[]) => (server.db = els.reduce((d, e) => withGutterData(d, putElement(e)), server.db));
    drawn(all);
    // what the first device has on the server: the estimate of the short drawing, with a price typed by hand
    let r = await opened();
    const lead = valueOf(r).db.leads.find((l) => l.propertyId)!;
    const own = { ...server.db.estimates.find((e) => e.id === ID)!, leadId: lead.id };
    put(own);
    server.db = withGutterData(server.db, putMeasurement({ id: "m1", label: null, status: "draft", propertyId: null, leadId: lead.id } as never));
    root!.unmount();
    storage.clear();
    r = await opened();
    const m = () => gutterData(valueOf(r).db).measurements.find((x) => x.id === "m1")!;
    const els = () => gutterData(valueOf(r).db).elements.filter((e) => e.measurementId === "m1");
    const press = () => estimateFromDrawing(valueOf(r) as never, m(), els());
    const feet = (e: Estimate) => e.doc!.options.flatMap((o) => o.lines).filter((l) => ofMeasurement(l, "m1") && l.unit === "ft").reduce((n, l) => n + Number(l.quantity), 0);
    const pressed = press();
    if (!pressed.ok) throw new Error(pressed.reason);
    const made = { id: pressed.estimateId };
    await wait(3000);
    const firstDoc = { ...own, id: made.id, doc: structuredClone(server.sent.at(-1)!.doc) };
    const short = feet(firstDoc);
    expect(short).toBeGreaterThan(0);
    const put2 = (x: Partial<Estimate>) => (server.db = { ...server.db, estimates: [...server.db.estimates.filter((e) => e.id !== made.id), { ...firstDoc, ...x }] });
    put2({ serverVersion: V1 });
    drawn(longer);
    server.db = withGutterData(server.db, putMeasurement({ ...m(), status: "draft" }));
    await wait(31_000);
    // the browser saved the estimate by hand; the phone leaves the longer drawing
    const theirs = { ...firstDoc.doc!, note: "by hand" };
    put2({ doc: theirs, serverVersion: V2 });
    server.theirs = { status: "draft", title: firstDoc.title, base: V2, doc: theirs };
    server.refuse = 1;
    press();
    await wait(3000);
    const e = () => valueOf(r).db.estimates.find((x) => x.id === made.id)!;
    expect([cards(r), e().doc!.note, feet(e())]).toEqual([0, "by hand", short]);
    expect(estimateAction(valueOf(r).db, m(), true).kind).toBe("update");
    press();
    await settle();
    expect([e().doc!.note, feet(e()) > short * 1.5, m().status]).toEqual(["by hand", true, "ready"]);
    await wait(3000);
    expect(server.sent.filter((x) => x.k === "estimate.save").at(-1)!.base).toEqual(V2);
    expect(estimateAction(valueOf(r).db, m(), true).kind).not.toBe("update");
  });
  it("С1 closed before the mark went: it is in the queue on the device, and the next start sends it (red before)", async () => {
    withDrawing();
    server.hold = "module.op";
    await refused("7", qty(estNow().doc!, "9"), { drawing });
    const queue = [...storage].filter(([k]) => k.startsWith("octo.outbox")).map(([, v]) => v).join();
    expect([queue.includes("measurement.save"), queue.includes("estimate.save")]).toEqual([true, false]);
    root!.unmount();
    Object.assign(server, { hold: "", sent: [] });
    const r = await opened();
    expect(measured(r)).toBe("draft");
    await wait(3000);
    expect(marks().map((x) => x.payload.m.status)).toEqual(["draft"]);
  });
  it("С1 the module cannot say it (off, or no such drawing): a card — never in silence", async () => {
    expect(cards(await refused("7", qty(estNow().doc!, "9"), { drawing }))).toBe(1);
  });
  describe("the server's version is not read after the refusal of a drawing's write", () => {
    const saves = () => server.sent.filter((x) => x.k === "estimate.save").length;
    const blind = async (x: Partial<Estimate> = {}) => {
      const { sentAt: _s, lastSentAt: _l, ...never } = estNow();
      server.db = { ...server.db, estimates: server.db.estimates.map((e) => (e.id === ID ? { ...never, ...x } : e)) };
      withDrawing();
      const r = await opened();
      const e = here(r);
      put({ doc: qty(e.doc!, "9"), serverVersion: V2 });
      server.refuse = 99;
      valueOf(r).saveEstimate({ id: ID, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: qty(e.doc!, "7"), drawing });
      return r;
    };
    it("it waits and is asked again: read at last — settled as ever, no card (red before)", async () => {
      const r = await blind();
      await wait(1000);
      expect([saves(), cards(r), measured(r), valueOf(r).estimateSendHold(ID)]).toEqual([1, 0, "ready", "queue"]);
      server.theirs = { status: "approved", title: here(r).title, base: V2, doc: estNow().doc };
      await wait(5000);
      expect([saves(), cards(r), measured(r)]).toEqual([2, 1, "ready"]); // signed there: the card, not «behind»
    });
    it("never read: five tries, then a card — the queue does not wait for ever (red before)", async () => {
      const r = await blind();
      await wait(60_000);
      expect([saves(), cards(r), measured(r), valueOf(r).estimateSendHold(ID)]).toEqual([5, 1, "ready", "card"]);
    });
    it("the client has had it: the card at once; signed on this phone while it waited — at the next try (red before: nothing said)", async () => {
      const sent = await blind({ lastSentAt: "2026-12-29T00:00:00Z" });
      await wait(1000);
      expect([saves(), cards(sent), measured(sent)]).toEqual([1, 1, "ready"]);
      for (const status of ["approved", "awaiting_countersign"] as const) {
        root!.unmount();
        storage.clear();
        Object.assign(server, { sent: [], refuse: 0 });
        put({ serverVersion: V1 });
        const r = await blind();
        await wait(1000);
        expect([saves(), cards(r)]).toEqual([1, 0]);
        here(r).status = status;
        await wait(2000);
        expect([saves(), cards(r), measured(r)]).toEqual([2, 1, "ready"]);
      }
    });
  });
  it("С2 the same edit made on both devices: no card (red before)", async () => {
    expect(cards(await refused("9", qty(estNow().doc!, "9")))).toBe(0);
  });
  it("С3 two edits by hand: a card; the next save over the same version carries them — one card still; over the newer version — both stay", async () => {
    const r = await opened();
    const their = qty(here(r).doc!, "9");
    put({ doc: their, serverVersion: V2 });
    server.theirs = { status: "draft", title: here(r).title, base: V2, doc: their };
    const save = (q: string) => valueOf(r).saveEstimate({ id: ID, customerId: here(r).customerId, propertyId: here(r).propertyId, title: here(r).title, doc: qty(here(r).doc!, q) });
    const kept = () => valueOf(r).rejectedOps.map((x) => String(x.estimateEdit!.doc.options[0]!.lines[0]!.quantity));
    server.refuse = 2;
    save("6");
    save("7");
    await wait(3000);
    expect(kept()).toEqual(["7"]);
    server.refuse = 1;
    save("8"); // made from the version read since
    await wait(3000);
    expect(kept().sort()).toEqual(["7", "8"]);
  });
  it("С4 the server has the app's recount over the same version: the edit goes again over it, no card (red before)", async () => {
    const auto = withSavedOn({ ...qty(estNow().doc!, "9"), savedAt: "2026-12-26T20:00:00.000Z" }, "web", V1, true);
    const r = await refused("7", auto);
    expect(server.sent.map((x) => x.base)).toEqual([V1, V2]);
    expect(cards(r)).toBe(0);
  });
  it("«Взять с этого телефона»: saved over the version that was seen, the card goes; the undo brings both back; an older version, a sent estimate — nothing", async () => {
    const r = await refused("7", qty(estNow().doc!, "9"));
    const id = valueOf(r).rejectedOps[0]!.id;
    expect(valueOf(r).takeRejectedEstimate(id, V1)).toBeNull();
    const undo = valueOf(r).takeRejectedEstimate(id, V2)!;
    await settle();
    expect([cards(r), String(here(r).doc!.options[0]!.lines[0]!.quantity)]).toEqual([0, "7"]);
    expect(undo()).toBe(true);
    await settle();
    expect([cards(r), String(here(r).doc!.options[0]!.lines[0]!.quantity)]).toEqual([1, "9"]);
    valueOf(r).takeRejectedEstimate(id, V2);
    await wait(2000);
    expect(server.sent.at(-1)!.base).toEqual(V2);
    expect(cards(r)).toBe(0);
  });
  it("«Взять» pressed twice before the screen caught up: one save, and one undo takes it all back (red before)", async () => {
    const r = await refused("7", qty(estNow().doc!, "9"));
    const v = valueOf(r), id = v.rejectedOps[0]!.id;
    const was = server.sent.length;
    const undo = v.takeRejectedEstimate(id, V2)!;
    expect(v.takeRejectedEstimate(id, V2)).toBeNull();
    expect(undo()).toBe(true);
    await settle();
    expect([cards(r), String(here(r).doc!.options[0]!.lines[0]!.quantity)]).toEqual([1, "9"]);
    expect(valueOf(r).takeRejectedEstimate(id, V2)).not.toBeNull();
    await wait(2000);
    expect(server.sent.length - was).toBe(1);
  });
  /** saved and «Отправить» at once, the save is refused under the open sheet */
  const sendRefused = async (flag: object = {}) => {
    const r = await opened();
    const e = here(r);
    const their = qty(e.doc!, "9");
    put({ doc: their, serverVersion: V2 });
    server.theirs = { status: "draft", title: e.title, base: V2, doc: their };
    server.refuse = 1;
    valueOf(r).saveEstimate({ id: ID, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: qty(e.doc!, "7"), ...flag });
    await wait(50);
    expect(valueOf(r).estimateSendHold(ID)).toBe("queue");
    let got: unknown;
    void valueOf(r).publishEstimateLink(ID, e.customerId).then((x) => (got = x));
    await wait(5000);
    return { r, got };
  };
  it("«Отправить», and the save is refused: no link to the other version till he has chosen; then the link (red before: it went under his sum)", async () => {
    const { r, got } = await sendRefused();
    expect([got, links, valueOf(r).estimateSendHold(ID)]).toEqual([{ ok: false, reason: "changed" }, [], "card"]);
    valueOf(r).dismissRejected(valueOf(r).rejectedOps[0]!.id);
    await settle();
    expect(valueOf(r).estimateSendHold(ID)).toBeNull();
    expect(await valueOf(r).publishEstimateLink(ID, here(r).customerId)).toMatchObject({ ok: true });
  });
  it("the drawing's write refused, no card: the link only when the server's version is on the screen", async () => {
    withDrawing();
    const { r, got } = await sendRefused({ drawing });
    expect([got, links.length, cards(r), String(here(r).doc!.options[0]!.lines[0]!.quantity), valueOf(r).estimateSendHold(ID)]).toEqual([expect.objectContaining({ ok: true }), 1, 0, "9", null]);
  });
  it("a refused save whose version is not read (no network since, the app closed): nothing goes, also after a restart", async () => {
    server.refuse = 1;
    withDrawing();
    const r = await opened();
    const e = here(r);
    server.theirs = { status: "draft", title: e.title, base: V2, doc: qty(e.doc!, "9") };
    server.down = true;
    valueOf(r).saveEstimate({ id: ID, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: qty(e.doc!, "7"), drawing });
    await wait(3000);
    expect(valueOf(r).estimateSendHold(ID)).toBe("unread");
    root!.unmount();
    const r2 = await opened();
    expect(valueOf(r2).estimateSendHold(ID)).toBe("unread");
    server.down = false;
    await wait(31_000);
    expect(valueOf(r2).estimateSendHold(ID)).toBeNull();
  });
  it("sent meanwhile: the edits are not taken into it", async () => {
    const r = await refused("7", qty(estNow().doc!, "9"));
    put({ status: "sent" });
    await wait(31_000);
    expect(valueOf(r).takeRejectedEstimate(valueOf(r).rejectedOps[0]!.id, V2)).toBeNull();
  });
});

describe("unit:estimateConflictStore — the other device's change comes at once (п.5)", () => {
  it("back in the app: read now, not at the next 30 s; twice in a row — once (red before)", async () => {
    await opened();
    await wait(5000);
    const was = server.loads;
    active.cb();
    active.cb();
    await wait(250);
    active.cb();
    await wait(1000);
    expect(server.loads - was).toBe(1);
  });
  it("an estimate on the screen: asked at once and every 10 s; the company is read only when it has moved, once per move; left — not asked", async () => {
    const r = await opened();
    server.mark = { mark: "draft|v1|3", base: V1 };
    const was = server.loads;
    const stop = valueOf(r).watchEstimate(ID);
    await wait(500);
    expect([server.marks, server.loads - was]).toEqual([1, 0]);
    server.mark = { mark: "draft|v1|4", base: V2 };
    put({ serverVersion: V2 });
    await wait(10_000);
    expect(server.loads - was).toBe(1);
    // the phone in the pocket: nothing is asked till the app is in front (native has no document)
    active.leave();
    const quiet = server.marks;
    await wait(20_000);
    expect(server.marks).toBe(quiet);
    active.cb();
    await wait(1000); // back: the company is read by itself (the test above)
    const back = server.loads;
    // the client signed: the version is the same, the status is not
    server.mark = { mark: "awaiting_countersign|v1|4", base: V2 };
    await wait(10_000);
    expect(server.loads - back).toBe(1);
    stop();
    const asked = server.marks;
    await wait(20_000);
    expect(server.marks).toBe(asked);
  });
  it("a change of this phone waits: nothing is read over it", async () => {
    const r = await opened();
    const e = here(r);
    server.refuse = 0;
    server.mark = { mark: "draft|v1|9", base: { versionId: "v1", rowVersion: 9 } };
    valueOf(r).saveEstimate({ id: ID, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc: qty(e.doc!, "7") });
    const was = server.loads;
    valueOf(r).watchEstimate(ID)();
    await vi.advanceTimersByTimeAsync(100);
    expect([server.marks, server.loads - was]).toEqual([0, 0]);
  });
});
