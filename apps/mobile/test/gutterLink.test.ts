/**
 * unit:gutterLink — spec 33 П24 (founder 09.11): where «Замер желобов» goes (#697), a lead's measurement on its address
 * without a write (S4h, #704), relink / unlink (#692), delete — not under a signed estimate (#690).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: { from: () => ({}), rpc: () => Promise.resolve({ data: null, error: null }) } }));

import { leadPlaces } from "../src/modules/leadPlaces";
import { registerModule, pickLine, placeActions } from "../src/modules/registry";
import gutters from "../src/modules/gutters/module";
import { clientStart, gutterData, K, latestFor, measureHref, measurementsFor, putMeasurement, relink, removeMeasurement, withGutterData } from "../src/modules/gutters/data";
import { signedOn } from "../src/modules/gutters/estimateLink";
import { makeSeed } from "../src/data/seed";
import type { ElementRow, MeasurementRow } from "../src/modules/gutters/canvas/model";
import type { DB } from "../src/data/types";

registerModule(gutters);
const DAY = 86_400_000;
const on = { modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + DAY).toISOString(), settings: {}, rowVersion: 1 } } };
const M = (m: Partial<MeasurementRow>): MeasurementRow => ({ id: "m1", label: null, status: "draft", propertyId: null, leadId: null, ...m });
const DRAW = "/module/gutters/draw";
const VIEW = "/module/gutters/view";
const NEW = "/module/gutters/new";
const DOORS = { draw: DRAW, view: VIEW };

describe("S4h (#704): a lead's measurement shows on its address — no write", () => {
  const g = { measurements: [M({ id: "mL", leadId: "l1", updatedAt: "2026-11-05" }), M({ id: "mP", propertyId: "p2", updatedAt: "2026-11-01" })], elements: [] };
  it("the address finds the measurements of its leads (and its own)", () => {
    expect(latestFor(g, { propertyId: "p1", leadIds: ["l1"] })?.id).toBe("mL");
    expect(latestFor(g, { propertyId: "p1" })).toBeUndefined(); // before: lost on the address
    expect(latestFor(g, { propertyId: "p2", leadIds: ["l9"] })?.id).toBe("mP");
  });
  it("a lead with no address yet finds only its own (another lead's does not leak in)", () => {
    expect(latestFor(g, { leadId: "l2", leadIds: ["l1"] })).toBeUndefined();
  });
  it("the place on the address opens its card (П25.3 В: the card, not the canvas)", () => {
    const a = placeActions("property", on, { role: "sales", propertyId: "p1", leadIds: ["l1"] }, undefined, { gutters: g });
    expect(a[0]).toMatchObject({ labelKey: "mod.gutters.drawing", icon: "ruler", href: `${VIEW}?m=mL` });
  });
});

describe("«Замер желобов» on a client and a visit (#697, П24 А3, А7)", () => {
  it("measureHref: the newest one's card, else a new one linked on the canvas", () => {
    expect(measureHref(DOORS, { measurements: [], elements: [] }, { propertyId: "p1" })).toEqual({ href: `${DRAW}?property=p1` });
    const two = { measurements: [M({ id: "old", leadId: "l1", updatedAt: "2026-11-01" }), M({ id: "new", leadId: "l1", updatedAt: "2026-11-05" })], elements: [] };
    expect(measureHref(DOORS, two, { leadId: "l1" }).href).toBe(`${VIEW}?m=new`);
  });
  it("client: one address → straight to it; several → pick; none → add one on the card", () => {
    const db = makeSeed();
    const two = db.customers.find((c) => db.properties.filter((p) => p.customerId === c.id).length >= 2);
    const one = db.customers.find((c) => db.properties.filter((p) => p.customerId === c.id).length === 1)!;
    const place = db.properties.find((p) => p.customerId === one.id)!;
    expect(clientStart(DOORS, db, one.id)).toEqual({ kind: "go", href: `${DRAW}?property=${place.id}` });
    if (two) expect(clientStart(DOORS, db, two.id)).toMatchObject({ kind: "pick" });
    expect(clientStart(DOORS, db, "nobody")).toEqual({ kind: "none" });
  });
  it("the places: a client of an older core (no addresses given) → the start screen; a visit → its lead's measurement, else its address's", () => {
    expect(placeActions("client", on, { role: "tech", customerId: "c1" }, undefined, {})).toEqual([expect.objectContaining({ labelKey: "mod.gutters.measure", href: "/module/gutters/start?customer=c1" })]);
    expect(placeActions("visit", on, { role: "tech", visitId: "v1", leadId: "l1", propertyId: "p1" }, undefined, {})[0]).toMatchObject({ href: `${DRAW}?lead=l1&property=p1` });
    expect(placeActions("visit", on, { role: "tech", visitId: "v1", propertyId: "p1" }, undefined, {})[0]).toMatchObject({ href: `${DRAW}?property=p1` });
    expect(placeActions("visit", on, { role: "tech", visitId: "v1" }, undefined, {})).toEqual([]);
  });
});

const store = (m: MeasurementRow, estimates: DB["estimates"] = []) => {
  const sent: { kind: string; payload: Record<string, unknown> }[] = [];
  const s = {
    db: { ...withGutterData(makeSeed(), putMeasurement(m)), estimates } as DB,
    sent,
    moduleOp: (_k: string, c: { kind: string; payload: Record<string, unknown>; apply: (d: DB) => DB }) => {
      sent.push({ kind: c.kind, payload: c.payload });
      s.db = c.apply(s.db);
      return () => undefined;
    },
  };
  return s;
};

describe("relink / unlink (#692, П24 Б5)", () => {
  it("an address → a lead: the address goes (one link at a time); a full write of the measurement", () => {
    const s = store(M({ propertyId: "p1" }));
    expect(relink(s as never, "m1", { leadId: "l7" })).toBeTypeOf("function");
    expect(s.sent).toEqual([{ kind: K.mSave, payload: { m: { id: "m1", label: null, status: "draft", propertyId: null, leadId: "l7" } } }]);
    expect(gutterData(s.db).measurements[0]).toMatchObject({ leadId: "l7", propertyId: null });
  });
  it("unlink → a draft (both empty — the server gets nulls, not missing keys)", () => {
    const s = store(M({ leadId: "l1" }));
    relink(s as never, "m1", null);
    expect(s.sent[0]!.payload).toEqual({ m: { id: "m1", label: null, status: "draft", propertyId: null, leadId: null } });
  });
  it("the same link again or an unknown measurement — nothing", () => {
    const s = store(M({ leadId: "l1" }));
    expect(relink(s as never, "m1", { leadId: "l1" })).toBeNull();
    expect(relink(s as never, "nope", null)).toBeNull();
    expect(s.sent).toEqual([]);
  });
});

describe("delete (#690, П24 Б6)", () => {
  const line = (measurementId: string) => ({ id: "x", name: "Gutter", group: "material", quantity: "10", unit: "ft", unitPriceCents: 100, source: { module: "gutters", measurementId } });
  const est = (status: DB["estimates"][number]["status"]) => ({ id: "e1", status, doc: { options: [{ id: "o", name: "A", lines: [line("m1")] }] } }) as unknown as DB["estimates"][number];
  it("soft: measurement.remove; off the phone with its elements", () => {
    const s = store(M({}));
    removeMeasurement(s as never, "m1");
    expect(s.sent).toEqual([{ kind: K.mRemove, payload: { id: "m1" } }]);
    expect(gutterData(s.db).measurements).toEqual([]);
  });
  it("a signed estimate (awaiting countersign, approved) holds it; a draft or sent one does not", () => {
    expect(signedOn({ estimates: [est("approved")] }, "m1")).toBe(true);
    expect(signedOn({ estimates: [est("awaiting_countersign")] }, "m1")).toBe(true);
    expect(signedOn({ estimates: [est("draft")] }, "m1")).toBe(false);
    expect(signedOn({ estimates: [est("sent")] }, "m1")).toBe(false);
    expect(signedOn({ estimates: [est("approved")] }, "m2")).toBe(false);
  });
});

describe("#2271: «Замер» on a client's card knows its target at the press — never the start screen in between", () => {
  const ctx = (places: { id: string; address: string; city?: string; leadIds: string[] }[]) => ({ role: "tech" as const, customerId: "c1", places });
  const act = (places: Parameters<typeof ctx>[0], data: unknown = {}) => placeActions("client", on, ctx(places), undefined, { gutters: data });
  const START = "/module/gutters/start";
  it("one address, nothing measured: the canvas of that address (its leads go with it), no pick, no note", () => {
    const [a] = act([{ id: "p1", address: "1 Main St", leadIds: ["l1"] }]);
    expect(a).toMatchObject({ id: "measure", href: `${DRAW}?property=p1` });
    expect(a!.pick).toBeUndefined();
    expect(a!.noteKey).toBeUndefined();
  });
  it("one address with a measurement of its lead: that measurement's card", () => {
    const g = { measurements: [M({ id: "mL", leadId: "l1", updatedAt: "2026-11-05" })], elements: [] };
    expect(act([{ id: "p1", address: "1 Main St", leadIds: ["l1"] }], g)[0]).toMatchObject({ href: `${VIEW}?m=mL` });
  });
  it("several addresses: a sheet of them, each row the href of its own measurement", () => {
    const [a] = act([{ id: "p1", address: "1 Main St", city: "Austin", leadIds: [] }, { id: "p2", address: "2 Oak Ave", leadIds: [] }]);
    expect(a!.pick).toEqual({
      titleKey: "mod.gutters.start.pick",
      items: [
        { id: "p1", title: "1 Main St", subtitle: "Austin", href: `${DRAW}?property=p1` },
        { id: "p2", title: "2 Oak Ave", href: `${DRAW}?property=p2` },
      ],
    });
  });
  it("no address: a line «add an address» instead of a transition", () => {
    expect(act([])[0]).toMatchObject({ noteKey: "mod.gutters.start.noPlace" });
  });
  it("guard: with the addresses given, no target of the button or of a row is the start screen", () => {
    for (const places of [[{ id: "p1", address: "a", leadIds: [] }], [{ id: "p1", address: "a", leadIds: [] }, { id: "p2", address: "b", leadIds: [] }]]) {
      const [a] = act(places);
      const targets = a!.pick ? a!.pick.items.map((x) => x.href) : [a!.href];
      expect(targets.every((h) => !h.startsWith(START))).toBe(true);
    }
  });
});

/** #5509 (the founder 26.12), #873: the second measurement was made from the client's card — the lead of the same address did not see it */
describe("#5509: every measurement of the house is on the lead, the address, the client and the visit", () => {
  const E = (measurementId: string, ft: number) => ({ id: `${measurementId}-r`, measurementId, kind: "run", geom: { a: [0, 0], b: [ft * 12, 0], len: ft * 12 }, attrs: {}, confidence: "taped" }) as unknown as ElementRow;
  const g = {
    measurements: [
      M({ id: "lead1", leadId: "l1", updatedAt: "2026-12-20T10:00:00Z" }),
      M({ id: "addr", propertyId: "p1", updatedAt: "2026-12-26T10:00:00Z", label: "Garage" }),
      M({ id: "other", leadId: "l2", updatedAt: "2026-12-01T10:00:00Z" }),
      M({ id: "else", propertyId: "p9", updatedAt: "2026-12-27T10:00:00Z" }),
    ],
    elements: [E("lead1", 145), E("addr", 60)],
  };
  const at = (place: "lead" | "property" | "visit" | "client", ctx: object, data: unknown = g) => placeActions(place, on, { role: "director", ...ctx } as never, undefined, { gutters: data });
  const houses = { propertyId: "p1", leadIds: ["l1", "l2"] };
  it("С1: the lead's own, its address's and the address's other lead's — the newest first; another house never", () => {
    expect(measurementsFor(g, { leadId: "l1", ...houses }).map((m) => m.id)).toEqual(["addr", "lead1", "other"]);
    expect(measurementsFor(g, houses).map((m) => m.id)).toEqual(["addr", "lead1", "other"]);
  });
  it("С2: the lead, the address, the visit and the client offer the same choice under «Чертёж»", () => {
    for (const [place, ctx] of [["lead", { leadId: "l1", ...houses }], ["property", houses], ["visit", { visitId: "v1", leadId: "l1", ...houses }], ["client", { customerId: "c1", places: [{ id: "p1", address: "1 Main St", leadIds: ["l1", "l2"] }] }]] as const) {
      const a = at(place, ctx);
      // «Новый замер» beside it where the person stands; a visit of a lead with its own measurement — as before
      expect(a.map((x) => [x.id, x.labelKey, x.opens])).toEqual([["measure", "mod.gutters.drawing", true], ...(place === "visit" ? [] : [["measure-new", "mod.gutters.list.new", undefined]])]);
      if (a[1]) // the lead and the client are asked which address (#5511), the address's own card knows it
        expect(a[1].href).toBe({ lead: `${NEW}?lead=l1`, client: `${NEW}?customer=c1` }[place as string] ?? `${DRAW}?property=p1`);
      expect(a[0]!.pick!.titleKey).toBe("mod.gutters.drawing");
      expect(a[0]!.pick!.items.map((x) => [x.id, x.title, x.what?.params, x.at, x.href])).toEqual([
        ["addr", "Garage", { ft: 60, ds: 0 }, "2026-12-26T10:00:00Z", `${VIEW}?m=addr`],
        ["lead1", "", { ft: 145, ds: 0 }, "2026-12-20T10:00:00Z", `${VIEW}?m=lead1`],
        ["other", "", { ft: 0, ds: 0 }, "2026-12-01T10:00:00Z", `${VIEW}?m=other`],
      ]);
    }
  });
  it("С3: one measurement — it opens at once, no choice; the house's one, not the lead's own — the lead starts its own beside it", () => {
    const one = { measurements: [g.measurements[1]!], elements: [] };
    expect(at("property", houses, one)).toMatchObject([{ href: `${VIEW}?m=addr` }, { id: "measure-new", href: `${DRAW}?property=p1` }]);
    const a = at("lead", { leadId: "l1", ...houses }, one);
    expect(a.map((x) => [x.id, x.href, !!x.pick])).toEqual([["measure", `${VIEW}?m=addr`, false], ["measure-new", `${NEW}?lead=l1`, false]]);
  });
  it("С4: a client of two addresses, one of them with several measurements — «Чертёж» opens what is measured, «Новый замер» asks which address", () => {
    const a = at("client", { customerId: "c1", places: [{ id: "p1", address: "1 Main St", leadIds: ["l1"] }, { id: "p2", address: "2 Oak Ave", city: "Austin", leadIds: [] }] });
    expect(a[0]!.pick!.items.map((x) => [x.id, x.title, x.href])).toEqual([["addr", "1 Main St · Garage", `${VIEW}?m=addr`], ["lead1", "1 Main St", `${VIEW}?m=lead1`]]);
    // «Новый замер» — its screen asks which address, a new one too
    expect(a[1]).toMatchObject({ id: "measure-new", labelKey: "mod.gutters.list.new", href: `${NEW}?customer=c1` });
    expect(a[1]!.pick).toBeUndefined();
  });
  /** a general contractor: one client, many houses (the founder 26.12) */
  const SEED = { properties: [{ id: "p1", customerId: "c1", address: "1 Main St" }, { id: "p9", customerId: "c1", address: "9 Elm Rd" }, { id: "px", customerId: "c2", address: "5 Far Ln" }], leads: [{ id: "l1", propertyId: "p1" }, { id: "l2", propertyId: "p1" }] } as never;
  const leadCtx = (role: "director" | "tech", customerId?: string) => ({ role, leadId: "l1", ...houses, customerId, places: leadPlaces(SEED, role, { propertyId: "p1", customerId }) });
  it("С6: a client's lead shows the measurements of all his addresses, the lead's own first, each row with its address; another client's never", () => {
    const far = { ...g, measurements: [...g.measurements, M({ id: "stranger", propertyId: "px", updatedAt: "2026-12-28T10:00:00Z" })] };
    const items = at("lead", leadCtx("director", "c1"), far)[0]!.pick!.items;
    expect(items.map((x) => [x.id, x.title])).toEqual([["addr", "1 Main St · Garage"], ["lead1", "1 Main St"], ["other", "1 Main St"], ["else", "9 Elm Rd"]]);
  });
  it("С7: a tech, and a lead that is nobody's client yet — the lead's own address only", () => {
    for (const ctx of [leadCtx("tech", "c1"), leadCtx("director")]) expect(at("lead", ctx)[0]!.pick!.items.map((x) => x.id)).toEqual(["addr", "lead1", "other"]);
  });
  it("С8: the only measurement is of another house of the client — it is offered with its address, not opened unseen; the lead starts its own", () => {
    const a = at("lead", leadCtx("director", "c1"), { measurements: [g.measurements[3]!], elements: [] });
    expect(a.map((x) => x.id)).toEqual(["measure", "measure-new"]);
    expect(a[0]!.pick!.items.map((x) => x.title)).toEqual(["9 Elm Rd"]);
  });
  const estOf = (id: string, ms: string[], x: object = {}) => ({ id, number: `EST-${id}`, status: "draft", doc: { options: [{ id: "o1", lines: ms.map((m) => ({ id: `${id}-${m}`, source: { module: "gutters", measurementId: m, key: "k" } })) }] }, ...x });
  it("С9: a row of the choice names its estimate; no estimates given (a tech) — no number", () => {
    const estimates = [estOf("7", ["lead1"])];
    expect(at("lead", { ...leadCtx("director", "c1"), estimates })[0]!.pick!.items.map((x) => x.ref)).toEqual([undefined, "EST-7", undefined, undefined]);
    expect(at("lead", leadCtx("tech", "c1"))[0]!.pick!.items.every((x) => !x.ref)).toBe(true);
    expect(pickLine({ title: "1 Main St", what: { key: "mod.gutters.list.what2", params: {} }, at: "2026-12-20T10:00:00Z", ref: "EST-7" }, "mod.gutters.pick.changed", (k) => k, (d) => d)).toMatch(/ · EST-7$/);
  });
  describe("С10: whose drawing a job is made by — its own estimate's, never the newest of the address", () => {
    const job = (ctx: object, place: "job" | "visit" = "job") => placeActions(place, on, { role: "tech", jobId: "j1", visitId: "v1", propertyId: "p1", estimateId: "e1", ...ctx } as never, undefined, { gutters: byHouse });
    // both of the address: the older is the job's
    const byHouse = { ...g, measurements: [M({ id: "first", propertyId: "p1", updatedAt: "2026-12-01T10:00:00Z" }), M({ id: "second", propertyId: "p1", updatedAt: "2026-12-26T10:00:00Z" })] };
    it("the estimate of the first measurement — the first one's drawing, on the job and on its visit", () => {
      expect(job({ estimate: estOf("e1", ["first"]) })).toMatchObject([{ id: "measure", href: `${VIEW}?m=first&crew=1`, opens: true }]);
      expect(job({ estimate: estOf("e1", ["first"]) })[0]!.pick).toBeUndefined();
      const v = job({ estimate: estOf("e1", ["first"]) }, "visit");
      expect(v.map((x) => [x.id, x.href, !!x.pick])).toEqual([["measure", `${VIEW}?m=first`, false]]);
    });
    it("both in it — a choice; Good / Better signed — the signed option's only", () => {
      const two = estOf("e1", ["first", "second"]);
      expect(job({ estimate: two })[0]!.pick!.items.map((x) => x.href)).toEqual([`${VIEW}?m=second&crew=1`, `${VIEW}?m=first&crew=1`]);
      const o = (id: string, m: string) => ({ id, lines: [{ id: `l${id}`, source: { module: "gutters", measurementId: m, key: "k" } }] });
      expect(job({ estimate: { id: "e1", doc: { options: [o("a", "first"), o("b", "second")] }, approval: { optionId: "a" } } })).toMatchObject([{ href: `${VIEW}?m=first&crew=1` }]);
    });
    it("its measurement is not on the phone — nothing, not another one's; no estimate or no line of a measurement — as before; the estimate not here — a choice", () => {
      expect(job({ estimate: estOf("e1", ["gone"]) })).toEqual([]);
      expect(job({ estimateId: undefined })).toMatchObject([{ href: `${VIEW}?m=second&crew=1` }]);
      expect(job({ estimate: { id: "e1", doc: { options: [{ id: "o1", lines: [{ id: "own" }] }] } } })).toMatchObject([{ href: `${VIEW}?m=second&crew=1` }]);
      expect(job({})[0]!.pick!.items.map((x) => x.id)).toEqual(["second", "first"]);
    });
  });
  it("С5: the module's trial is over — the choice stays (it opens), a new one goes", () => {
    const over = { modules: { gutters: { ...on.modules.gutters, trialEndsAt: new Date(Date.now() - DAY).toISOString() } } };
    const a = placeActions("lead", over, { role: "director", leadId: "l3", ...houses }, undefined, { gutters: g });
    expect(a.map((x) => x.id)).toEqual(["measure"]);
  });
});
