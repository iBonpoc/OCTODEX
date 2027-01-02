/**
 * #5461 (founder 26.12: «чтобы все поменялось на всех… чтоб я ничего не переделывал»): a draft an older parts rule — or other settings of the
 * company — counted is counted again by itself, by the way of «Обновить смету». Sent and signed ones never; what a person typed stays.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
import { computeGutterParts, DEFAULT_HANGER_KITS, GUTTER_PARTS_VERSION, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, CostHistoryEntry, DB, Estimate, EstimateDoc } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { markUndo, NO_UNDO } from "../src/data/undo";
import { autoKey, autoRefused, rejectedOf } from "../src/data/outboxRejected";
import { catalogUnitCost, catalogUnitPrice, linesFromCatalog, optionTotals, summarize } from "../src/features/estimateDoc";
import { applyPatch, replaceLine } from "../src/features/estimateRows";
import { draftRests, isEditorOpen, markEditorOpen, onDraftsWritten } from "../src/features/estimateDraft";
import { holdRecount, isRecountHeld, onRecountFree } from "../src/features/recountHold";
import { editedEstimates, mayRecount, recountHere, recountSaid } from "../src/features/recountRule";
import { tFor } from "../src/i18n/translate";
import gutters from "../src/modules/gutters/module";
import { rulesOfVersion, withHangerStep } from "../src/modules/gutters/settings";
import { toElements, type ElementRow, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { engineChangedFor, ofMeasurement, rulesMark, stalePriceCount } from "../src/modules/gutters/estimateLink";
import { linesFromParts, type ModuleLine } from "../src/modules/gutters/estimate";
import { gutterData } from "../src/modules/gutters/data";
import { colourMarks } from "../src/modules/gutters/deletedLines";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { drawnNow } from "../src/modules/gutters/canvas/readDrawing";
import { laborRows, materialRows, missingItems } from "../src/modules/gutters/prices";
import { keepPrices, recountAsks, recountDraft } from "../src/modules/gutters/recount";
import { estimateFromDrawing, type EstimateStore } from "../src/modules/gutters/view/estimateInput";
import { registerModule, type ModuleEstimateStore } from "../src/modules/registry";

registerModule(gutters);

const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
const list = () => missingItems("11111111-1111-4111-8111-111111111111", [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: 1234, ...(it.kind === "material" ? { costCents: 1234, vendorTaxBps: 0, markupBps: 0 } : {}) }));
const seed = makeSeed();
const P = seed.properties[0]!;
const row = (id: string, x: Partial<MeasurementRow> = {}): MeasurementRow => ({ id, label: null, status: "ready", propertyId: P.id, leadId: null, ...x });
const drawn = (mid: string, ft: number, attrs: object = {}) =>
  toElements(fromElements([
    { id: `${mid}-r`, measurementId: mid, kind: "run", geom: { a: [0, 0], b: [ft * 12, 0] }, attrs: { story: 1, ...attrs } },
    { id: `${mid}-d`, measurementId: mid, kind: "downspout", geom: { runId: `${mid}-r`, atIn: 60 }, attrs: {} },
  ] as never) as never, mid);
type Saved = Parameters<ModuleEstimateStore["saveEstimate"]>[0];
/** a store that applies what it is told; `saves` and `ops` — what would go to the queue */
const make = (ms: MeasurementRow[], fts: number[], settings: object = {}, attrs: object = {}) => {
  let db = {
    ...seed, estimates: [], catalog: list(),
    company: { ...seed.company!, modules: { gutters: { enabled: true, plan: "paid", paidUntil: "2099-01-01T00:00:00Z", trialEndsAt: "2099-01-01T00:00:00Z", settings, rowVersion: 1 } } },
    moduleData: { gutters: { measurements: ms, elements: ms.flatMap((m, i) => drawn(m.id, fts[i]!, attrs)) } },
  } as unknown as DB;
  const saves: Saved[] = [], ops: string[] = [];
  const store: EstimateStore = {
    get db() { return db; },
    role: "director", companyName: "Co",
    moduleOp: (_k, c) => ((db = c.apply(db)), ops.push(c.kind), markUndo(() => true)),
    leadEstimateTarget: () => null,
    undoTogether: () => NO_UNDO,
    saveEstimate: (x) => {
      saves.push(x);
      const prev = db.estimates.find((e) => e.id === x.id);
      const next = { ...(prev ?? { id: x.id, status: "draft" }), customerId: x.customerId, propertyId: x.propertyId, title: x.title, doc: x.doc, ...summarize(x.doc) } as Estimate;
      db = { ...db, estimates: prev ? db.estimates.map((e) => (e.id === x.id ? next : e)) : [...db.estimates, next] };
      return NO_UNDO;
    },
  } as EstimateStore;
  for (const m of ms) {
    // several measurements in one estimate are from before #5509 (since then each has its own): the estimate is the later one's already
    const e = db.estimates[0];
    if (e) db = { ...db, estimates: [{ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: [...o.lines, { id: "held", name: "held", group: "material", quantity: "1", unit: "ea", unitPriceCents: 0, source: { module: "gutters", measurementId: m.id, key: "held" } } as never] })) } }] };
    estimateFromDrawing(store, m, db.moduleData!.gutters ? (db.moduleData!.gutters as { elements: never[] }).elements.filter((e: { measurementId: string }) => e.measurementId === m.id) : []);
    db = { ...db, estimates: db.estimates.map((x) => ({ ...x, doc: { ...x.doc!, options: x.doc!.options.map((o) => ({ ...o, lines: o.lines.filter((l) => l.id !== "held") })) } })) };
  }
  expect(db.estimates).toHaveLength(Math.min(ms.length, 1));
  saves.length = ops.length = 0;
  const change = (f: (d: DB) => DB) => void (db = f(db));
  const edit = (f: (e: Estimate) => Estimate) => change((d) => ({ ...d, estimates: d.estimates.map(f) }));
  /** the lines as version 16 wrote them: every quantity one less */
  const age = (v = "16") => edit((e) => {
    const doc = { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, rules: undefined })), lines: o.lines.map((l) => {
      const s = (l as ModuleLine).source;
      if (!s) return l;
      const qty = String(Math.max(1, Number(s.qty) - 1));
      return { ...l, quantity: qty, source: { ...s, qty, engineVersion: v } } as CustomLine;
    }) })) } as EstimateDoc;
    return { ...e, doc, ...summarize(doc) };
  });
  return { store, saves, ops, change, edit, age, est: () => db.estimates[0]!, lines: () => db.estimates[0]!.doc!.options[0]!.lines as ModuleLine[] };
};
const none = () => false;
const settingsOf = (h: ReturnType<typeof make>, settings: object) =>
  h.change((d) => ({ ...d, company: { ...d.company!, modules: { gutters: { ...d.company!.modules!.gutters!, settings } } } }) as DB);

describe("a draft of an older rule is counted again by itself", () => {
  it("С1: the lines and the total are those of now, one save marked `auto`; the second time — nothing", () => {
    const h = make([row("m1")], [40]);
    const right = h.est().totalCents;
    const ordered = () => h.lines().map((l) => [l.source!.key, l.quantity, l.catalogItemId, l.unitCostCents]);
    const fresh = ordered();
    h.age();
    const was = h.est().totalCents;
    expect(was).not.toBe(right);
    expect(recountDraft(h.store, none)).toEqual([{ estimateId: h.est().id, cents: { was, now: right } }]);
    expect(h.est().totalCents).toBe(right);
    expect(summarize(h.est().doc!).totalCents).toBe(right);
    // what the supplier's order and the PDF read — the lines of a new estimate, to the piece
    expect(ordered()).toEqual(fresh);
    for (const l of h.lines()) expect(l.source!.engineVersion).toBe(GUTTER_PARTS_VERSION);
    expect(h.saves).toHaveLength(1);
    expect(h.saves[0]!.auto).toBe(true);
    // the measurement was ready: it is not written over another phone's drawing
    expect(h.ops.filter((k) => k.startsWith("measurement"))).toEqual([]);
    expect(recountDraft(h.store, none)).toEqual([]);
    expect(h.saves).toHaveLength(1);
  });
  it("С2: a hand price, a hand quantity, an own and a deleted line stay", () => {
    const h = make([row("m1")], [40]);
    h.age();
    const [a, b, c] = h.lines();
    const own = { id: "own", name: "Haul away", group: "service", quantity: "1", unit: "ea", unitPriceCents: 5000 } as never as ModuleLine;
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: [...o.lines.filter((l) => l.id !== c!.id).map((l) => (l.id === a!.id ? { ...l, unitPriceCents: 9999 } : l.id === b!.id ? { ...l, quantity: "77" } : l)), own as CustomLine] })) } }));
    expect(recountDraft(h.store, none)).toHaveLength(1);
    const by = (id: string) => h.lines().find((l) => l.id === id);
    expect(by(a!.id)!.unitPriceCents).toBe(9999);
    expect(by(b!.id)!.quantity).toBe("77");
    expect(by("own")).toEqual(own);
    expect(h.lines().some((l) => l.source?.key === c!.source!.key)).toBe(false);
    expect(recountDraft(h.store, none)).toEqual([]);
  });
  it("С3: a sent, a signed and a declined one are never touched", () => {
    for (const status of ["sent", "awaiting_countersign", "approved", "declined"] as const) {
      const h = make([row("m1")], [40]);
      h.age();
      h.edit((e) => ({ ...e, status }));
      const was = JSON.stringify(h.est());
      expect(recountDraft(h.store, none), status).toEqual([]);
      expect(JSON.stringify(h.est()), status).toBe(was);
      expect(h.saves.length + h.ops.length, status).toBe(0);
    }
  });
  it("С4: an old version that counted the same — nothing is written", () => {
    const h = make([row("m1")], [40]);
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, source: { ...(l as ModuleLine).source!, engineVersion: "16" } }) as CustomLine) })) } }));
    expect(recountDraft(h.store, none)).toEqual([]);
    expect(h.saves).toHaveLength(0);
  });
  it("С5: an emptied drawing, one not on this phone, one changed after the estimate, another person's deal, edits waiting here — as it was", () => {
    const cases: [string, (h: ReturnType<typeof make>) => void, ((id: string) => boolean)?][] = [
      ["emptied", (h) => h.change((d) => ({ ...d, moduleData: { gutters: { measurements: [row("m1")], elements: [] } } }) as DB)],
      ["not here", (h) => h.change((d) => ({ ...d, moduleData: { gutters: { measurements: [], elements: [] } } }) as DB)],
      ["changed since", (h) => h.change((d) => ({ ...d, moduleData: { gutters: { ...(d.moduleData!.gutters as object), measurements: [row("m1", { status: "draft" })] } } }) as DB)],
      ["foreign", (h) => h.edit((e) => ({ ...e, moneyHidden: true }))],
      ["edited here", () => {}, () => true],
    ];
    for (const [what, f, skip] of cases) {
      const h = make([row("m1")], [40]);
      h.age();
      f(h);
      expect(recountDraft(h.store, skip ?? none), what).toEqual([]);
      expect(h.saves.length + h.ops.length, what).toBe(0);
    }
  });
  it("С6: two measurements in one estimate — both counted, one save", () => {
    const h = make([row("m1"), row("m2")], [40, 25]);
    expect(h.store.db.estimates).toHaveLength(1);
    const right = h.est().totalCents;
    h.age();
    expect(recountDraft(h.store, none)).toHaveLength(1);
    expect(h.saves).toHaveLength(1);
    expect(h.est().totalCents).toBe(right);
    for (const id of ["m1", "m2"]) expect(h.lines().filter((l) => ofMeasurement(l, id)).every((l) => l.source!.engineVersion === GUTTER_PARTS_VERSION)).toBe(true);
  });
  it("С7: a part with no price in the list comes as «нет цены», never with a made-up one", () => {
    const h = make([row("m1")], [40]);
    h.age();
    const gone = h.lines().find((l) => l.source!.section !== "gutter")!;
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, keys: (s as { keys?: string[] }).keys?.filter((k) => k !== gone.source!.key) })) as never, lines: o.lines.filter((l) => l.id !== gone.id) })) } }));
    h.change((d) => ({ ...d, catalog: d.catalog.filter((c) => c.id !== gone.catalogItemId) }));
    recountDraft(h.store, none);
    const back = h.lines().find((l) => l.source!.key === gone.source!.key)!;
    expect(back.unitPriceCents).toBe(0);
    expect(back.source!.noPrice).toBe(true);
  });
});

describe("a setting of the company that changes the count", () => {
  // the founder's own case: the hanger's step
  const closer = Object.keys(DEFAULT_HANGER_KITS).reduce<object>((r, kit) => withHangerStep(r, kit, 12), {});
  it("С8: counted again once; the lines a NEWER app wrote are left to it", () => {
    const h = make([row("m1")], [40]);
    expect(recountDraft(h.store, none)).toEqual([]);
    settingsOf(h, closer);
    expect(engineChangedFor(h.est(), "m1", undefined, h.store.db)).toBe(true);
    expect(recountDraft(h.store, none)).toHaveLength(1);
    expect(recountDraft(h.store, none)).toEqual([]);
    settingsOf(h, {});
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, rules: rulesMark(closer, "99") })) as never, lines: o.lines.map((l) => ({ ...l, source: { ...(l as ModuleLine).source!, engineVersion: "99" } }) as CustomLine) })) } }));
    expect(recountDraft(h.store, none)).toEqual([]);
  });
  it("С9: a colour, a star, the order of the keys (jsonb) — not a change; not in the mark", () => {
    expect(rulesMark({ palette: ["White"], rules: { wastePct: 5, corner: "strip" } })).toBe(rulesMark({ rules: { corner: "strip", wastePct: 5 } }));
    expect(rulesMark({ rules: { wasteFt: 7 } })).not.toBe(rulesMark({}));
  });
  it("С10: an older app on another phone wrote its lines over ours and kept our mark — counted again", () => {
    const h = make([row("m1")], [40]);
    const right = h.est().totalCents;
    const mark = h.est().doc!.options[0]!.sections!.find((s) => (s as { rules?: string }).rules);
    expect(mark).toBeTruthy();
    h.age();
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => (s.id === mark!.id ? { ...s, rules: (mark as { rules?: string }).rules } : s)) as never })) } }));
    expect(recountDraft(h.store, none)).toHaveLength(1);
    expect(h.est().totalCents).toBe(right);
  });
});

describe("the price list changed (the way of «Обновить цены», #537)", () => {
  it("С11: a cost, a supplier's tax, a markup — the price AND the cost of now, once; a hand price stays; a sent one stays", () => {
    for (const x of [{ costCents: 2000 }, { vendorTaxBps: 1025 }, { markupBps: 5000 }] as object[]) {
      const h = make([row("m1")], [40]);
      const hand = h.lines().find((l) => l.group === "material")!;
      h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.id === hand.id ? { ...l, unitPriceCents: 7777 } : l)) })) } }));
      h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.kind === "material" ? { ...c, ...x } : c)) }));
      const was = JSON.stringify(h.est());
      h.edit((e) => ({ ...e, status: "sent" }));
      expect(recountDraft(h.store, none)).toEqual([]);
      h.edit((e) => ({ ...e, status: "draft" }));
      expect(JSON.stringify(h.est())).toBe(was);
      expect(recountDraft(h.store, none), JSON.stringify(x)).toHaveLength(1);
      expect(h.saves).toHaveLength(1);
      expect(h.saves[0]!.auto).toBe(true);
      for (const l of h.lines().filter((l) => l.group === "material" && l.id !== hand.id)) {
        const it = h.store.db.catalog.find((c) => c.id === l.catalogItemId)!;
        expect([l.unitPriceCents, l.unitCostCents], l.name).toEqual([catalogUnitPrice(it), catalogUnitCost(it)]);
      }
      expect(h.lines().find((l) => l.id === hand.id)!.unitPriceCents).toBe(7777);
      expect(recountDraft(h.store, none)).toEqual([]);
    }
  });
  it("С12: an old rule and a new price at once — one save, the lines a new estimate would have", () => {
    const h = make([row("m1")], [40]);
    h.age();
    h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.kind === "material" ? { ...c, costCents: 2000 } : c)) }));
    expect(recountDraft(h.store, none)).toHaveLength(1);
    expect(h.saves).toHaveLength(1);
    for (const l of h.lines().filter((x) => x.group === "material" && !x.source!.key.includes("ds_strap_made"))) expect([l.unitPriceCents, l.unitCostCents], l.name).toEqual([2000, 2000]);
    expect(recountDraft(h.store, none)).toEqual([]);
  });
  it("С13: the strap of a v16 draft (the band, 2.09 / an old cost): its price from the band, its cost — by the rule of #5470, an inch of the coil", () => {
    const h = make([row("m1")], [40]);
    h.change((d) => ({ ...d, catalog: d.catalog.flatMap((c) => (c.attributes?.part === "ds_strap_made" ? [] : [c.attributes?.part === "ds_strap" ? { ...c, name: "Band", costCents: 190, markupBps: 1000 } : c.attributes?.part === "gutter" ? { ...c, costCents: 216 } : c])) }));
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, rules: undefined, keys: (s as { keys?: string[] }).keys?.map((k) => k.replace("ds_strap_made", "ds_strap")) })) as never, lines: o.lines.map((l) => {
      const s = (l as ModuleLine).source!;
      return { ...l, ...(s.key.includes("ds_strap_made") ? { unitCostCents: 190 } : {}), source: { ...s, key: s.key.replace("ds_strap_made", "ds_strap"), engineVersion: "16" } } as CustomLine;
    }) })) } }));
    expect(recountDraft(h.store, none)).toHaveLength(1);
    const strap = h.lines().filter((l) => l.source!.key.includes("strap"));
    expect(strap.map((l) => [l.source!.key.includes("ds_strap_made"), l.unitPriceCents, l.unitCostCents])).toEqual([[true, 209, 18]]);
  });
});

describe("a cost typed by hand stays (К1 review №2)", () => {
  const lineCost = (h: ReturnType<typeof make>, id: string) => h.lines().find((l) => l.id === id)!.unitCostCents;
  const set = (h: ReturnType<typeof make>, f: (l: ModuleLine) => CustomLine) => h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l) => f(l as ModuleLine)) })) } }));
  const dearer = (h: ReturnType<typeof make>) => h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.kind === "material" ? { ...c, costCents: 2000 } : c)) }));
  /** nobody but the module wrote it, and the line says so without the sum (people who do not see costs read `source`) */
  it("the module marks its own cost, never the sum; typing takes the mark off", () => {
    const h = make([row("m1")], [40]);
    const l = h.lines().find((x) => x.unitCostCents !== undefined)!;
    expect(l.source!.listed).toBe(true);
    const line = applyPatch(l as CustomLine, { unitCostCents: 55 });
    expect((line as ModuleLine).source!.listed).toBeUndefined();
    expect(line.unitCostCents).toBe(55);
    expect((applyPatch(l as CustomLine, { quantity: "3" }) as ModuleLine).source!.listed).toBe(true);
  });
  it("a new rule, a new price and the button: the typed cost stays, the others follow the list", () => {
    for (const how of ["rule", "price", "both", "button"] as const) {
      const h = make([row("m1")], [40]);
      const [a, b] = h.lines().filter((l) => l.group === "material" && !l.source!.key.includes("ds_strap_made"));
      set(h, (l) => (l.id === a!.id ? applyPatch(l as CustomLine, { unitCostCents: 55 }) : (l as CustomLine)));
      if (how !== "price") h.age();
      if (how !== "rule") dearer(h);
      if (how === "button") estimateFromDrawing(h.store, row("m1"), (h.store.db.moduleData!.gutters as { elements: never[] }).elements);
      else expect(recountDraft(h.store, none), how).toHaveLength(1);
      expect(lineCost(h, a!.id), how).toBe(55);
      expect(h.lines().find((l) => l.id === a!.id)!.source!.listed, how).toBeUndefined();
      expect(lineCost(h, b!.id), how).toBe(how === "rule" ? 1234 : 2000);
      // and once more after that
      h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.kind === "material" ? { ...c, costCents: 3000 } : c)) }));
      recountDraft(h.store, none);
      expect(lineCost(h, a!.id), how).toBe(55);
      expect(lineCost(h, b!.id), how).toBe(3000);
    }
  });
  /** what was read of the server's history of every item */
  const read = (rows: CostHistoryEntry[] = []) => ({ rows, read: () => true });
  const was = (id: string, costCents = 1234): CostHistoryEntry => ({ id: "h", itemId: id, costCents, vendorTaxBps: 0, source: "manual", at: "2026-12-01T00:00:00Z" });
  /** a line as an older build wrote it: no mark whose its cost is */
  const legacy = (cost: number | undefined) => {
    const h = make([row("m1")], [40]);
    const a = h.lines().find((l) => l.group === "material" && !l.source!.key.includes("ds_strap_made"))!;
    set(h, (l) => {
      if (l.id !== a.id) return l as CustomLine;
      const { listed: _l, ...source } = l.source!;
      const { unitCostCents: _c, ...rest } = l;
      return { ...rest, ...(cost === undefined ? {} : { unitCostCents: cost }), source } as CustomLine;
    });
    return { h, a, now: () => h.lines().find((l) => l.id === a.id)! };
  };
  it("a line of an older build, the history read: the sum the item cost before — the list's; another — the person's, the price moves; none — filled", () => {
    for (const how of ["price", "rule"] as const)
      for (const [cost, rows, want] of [[1234, true, 2000], [1234, false, 1234], [777, true, 777], [undefined, false, 2000]] as const) {
        const { h, a, now } = legacy(cost);
        if (how === "rule") h.age();
        dearer(h);
        recountDraft(h.store, none, read(rows ? [was(a.catalogItemId!)] : []));
        expect([now().unitPriceCents, now().unitCostCents], JSON.stringify([how, cost, rows])).toEqual([2000, want]);
      }
  });
  it("#5569: a hand price and no cost — the cost of the list comes, the price stays; one that has a cost stays as it was saved", () => {
    for (const [cost, want] of [[undefined, 2000], [1234, 1234]] as const) {
      const { h, a, now } = legacy(cost);
      set(h, (l) => (l.id === a.id ? ({ ...l, unitPriceCents: 9999 } as CustomLine) : (l as CustomLine)));
      dearer(h);
      recountDraft(h.store, none, read([was(a.catalogItemId!)]));
      expect([now().unitPriceCents, now().unitCostCents]).toEqual([9999, want]);
      expect(recountDraft(h.store, none, read([was(a.catalogItemId!)]))).toEqual([]);
    }
  });
  it("the history is not read: that line keeps the price AND the cost, the others are counted; read the next time — both move (К1 second review В)", () => {
    for (const how of ["price", "rule"] as const) {
      const { h, a, now } = legacy(1234);
      if (how === "rule") h.age();
      dearer(h);
      expect(recountAsks(h.store.db), how).toEqual([a.catalogItemId]);
      expect(recountDraft(h.store, none), how).toHaveLength(1);
      expect([now().unitPriceCents, now().unitCostCents], how).toEqual([1234, 1234]);
      for (const l of h.lines().filter((x) => x.group === "material" && x.id !== a.id && !x.source!.key.includes("ds_strap_made"))) expect([l.unitPriceCents, l.unitCostCents], l.name).toEqual([2000, 2000]);
      // no answer again: nothing written, nothing in the queue
      h.saves.length = h.ops.length = 0;
      expect(recountDraft(h.store, none), how).toEqual([]);
      expect(h.saves.length + h.ops.length, how).toBe(0);
      expect(recountDraft(h.store, none, read([was(a.catalogItemId!)])), how).toHaveLength(1);
      expect([now().unitPriceCents, now().unitCostCents, now().source!.listed], how).toEqual([2000, 2000, true]);
      expect(recountAsks(h.store.db), how).toEqual([]);
      expect(recountDraft(h.store, none, read()), how).toEqual([]);
    }
  });
  it("the price in the list is typed and only the cost moved: not read — the old one stays, read — the cost follows, the total does not move", () => {
    const { h, a, now } = legacy(1234);
    h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.id === a.catalogItemId ? { ...c, costCents: 2000, markupBps: undefined, priceFromCost: false } : c)) }));
    const it = h.store.db.catalog.find((c) => c.id === a.catalogItemId)!;
    if (catalogUnitPrice(it) !== 1234) h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.id === it.id ? { ...c, kind: "service", priceCents: 1234 } : c)) }));
    expect(catalogUnitPrice(h.store.db.catalog.find((c) => c.id === it.id)!)).toBe(1234);
    recountDraft(h.store, none);
    expect(now().unitCostCents).toBe(1234);
    const [x] = recountDraft(h.store, none, read([was(a.catalogItemId!)]));
    expect(x!.cents!.was).toBe(x!.cents!.now);
    expect([now().unitPriceCents, now().unitCostCents]).toEqual([1234, 2000]);
    expect(recountDraft(h.store, none, read())).toEqual([]);
  });
  it("asked only for drafts of this phone's own measurements, never for a sent one or a marked line", () => {
    const { h } = legacy(777);
    expect(recountAsks(h.store.db)).toHaveLength(1);
    h.edit((e) => ({ ...e, status: "sent" }));
    expect(recountAsks(h.store.db)).toEqual([]);
    expect(recountAsks(make([row("m1")], [40]).store.db)).toEqual([]);
  });
});

describe("a price above zero never becomes «нет цены» by itself (К1 review №3)", () => {
  it("the item left the list, or has no price there: the price and the cost stay — by a new rule and by a new price list; the estimate's note says it", () => {
    for (const how of ["rule", "price"] as const)
      for (const lost of ["gone", "zero", "sample"] as const) {
        const h = make([row("m1")], [40]);
        const a = h.lines().find((l) => l.source!.section === "gutter")!;
        if (how === "rule") h.age();
        h.change((d) => ({ ...d, catalog: lost === "gone" ? d.catalog.filter((c) => c.id !== a.catalogItemId) : d.catalog.map((c) => (c.id === a.catalogItemId ? { ...c, priceCents: 0, costCents: lost === "zero" ? 0 : undefined, placeholder: lost === "sample" } : c)) }));
        recountDraft(h.store, none);
        const l = h.lines().find((x) => x.id === a.id)!;
        const what = `${how} ${lost}`;
        expect([l.unitPriceCents, l.unitCostCents, l.catalogItemId, l.source!.noPrice], what).toEqual([1234, 1234, a.catalogItemId, undefined]);
        expect(l.source!.engineVersion, what).toBe(GUTTER_PARTS_VERSION);
        expect(stalePriceCount(h.store.db, h.est()), what).toBeGreaterThan(0);
        const n = h.saves.length;
        expect(recountDraft(h.store, none), what).toEqual([]);
        expect(h.saves, what).toHaveLength(n);
      }
  });
});

describe("a part a person deleted is not a change (К1 review №8)", () => {
  it("an old rule, the counts the same but the deleted part — no word, nothing written", () => {
    const h = make([row("m1")], [40]);
    const cut = h.lines()[1]!;
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.filter((l) => l.id !== cut.id).map((l) => ({ ...l, source: { ...(l as ModuleLine).source!, engineVersion: "16" } }) as CustomLine) })) } }));
    expect(engineChangedFor(h.est(), "m1", undefined, h.store.db)).toBe(false);
    expect(recountDraft(h.store, none)).toEqual([]);
    // the same without the memory of it: the part is new — a change
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, keys: [] })) as never })) } }));
    expect(engineChangedFor(h.est(), "m1", undefined, h.store.db)).toBe(true);
  });
});

describe("nothing of the client's sum changes in silence (К1 third review)", () => {
  const say = (r: ReturnType<typeof recountDraft>, l: "ru" | "en" | "es" = "ru") => recountSaid(r, { t: tFor(l) as never, money: (c) => `$${(c / 100).toFixed(2)}`, moneyWhole: (c) => `$${Math.round(c / 100).toLocaleString("en-US")}` });
  const lines = (h: ReturnType<typeof make>, f: (ls: ModuleLine[], o: number) => ModuleLine[]) => h.edit((e) => { const doc = { ...e.doc!, options: e.doc!.options.map((o, i) => ({ ...o, lines: f(o.lines as ModuleLine[], i) as CustomLine[] })) } as EstimateDoc; return { ...e, doc, ...summarize(doc) }; });
  const two = (h: ReturnType<typeof make>) => h.edit((e) => { const o = e.doc!.options[0]!; return { ...e, doc: { ...e.doc!, options: [o, { ...o, id: "better", name: "Better", recommended: false, lines: o.lines.map((l) => ({ ...l, id: `b-${l.id}` })) }] } }; });
  const old = (l: ModuleLine) => ({ ...l, quantity: String(Number(l.source!.qty) + 5), source: { ...l.source!, qty: String(Number(l.source!.qty) + 5), engineVersion: "16" } });
  const total = (h: ReturnType<typeof make>, o: number) => optionTotals(h.est().doc!, h.est().doc!.options[o]!).total;
  const whole = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
  it("only Better: said with its name and its sums; Good and Better — Good's sums and that others changed; short enough for 390", () => {
    const h = make([row("m1")], [40]);
    two(h);
    lines(h, (ls, o) => (o ? ls.map(old) : ls));
    const was = total(h, 1), good = total(h, 0);
    const said = say(recountDraft(h.store, none));
    expect(total(h, 0)).toBe(good);
    expect(said).toBe(`Смета пересчитана. Better: было ${whole(was)}, стало ${whole(total(h, 1))}`);
    lines(h, (ls) => ls.map(old));
    const g = total(h, 0), r = recountDraft(h.store, none);
    expect(say(r)).toBe(`Смета пересчитана: было ${whole(g)}, стало ${whole(total(h, 0))}. Другие варианты тоже`);
    for (const l of ["ru", "en", "es"] as const) expect(say(r, l)!.length, l).toBeLessThan(85);
    const long = { estimateId: "e", cents: { was: 1, now: 1 }, others: [{ kind: "option" as const, name: "Copper gutters with a lifetime guarantee and guards", was: 211014, now: 281654 }, { kind: "option" as const, name: "x", was: 1, now: 2 }] };
    for (const l of ["ru", "en", "es"] as const) expect(say([long], l)!.length, l).toBeLessThan(100);
  });
  it("only an additional line the client may choose: said with its name; the total is the same", () => {
    const h = make([row("m1")], [40]);
    lines(h, (ls) => ls.map((l, i) => (i ? l : { ...l, name: "Mine", optional: true, selected: false } as ModuleLine)));
    const a = h.lines()[0]!, t0 = h.est().totalCents;
    h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.id === a.catalogItemId ? { ...c, priceCents: 3000, costCents: 3000 } : c)) }));
    const r = recountDraft(h.store, none);
    expect(h.est().totalCents).toBe(t0);
    expect(say(r)).toBe(`Смета пересчитана. Mine: было ${whole(1234 * Number(a.quantity))}, стало ${whole(3000 * Number(a.quantity))}`);
    // chosen, it is in the total already: said once
    const k = make([row("m1")], [40]);
    lines(k, (ls) => ls.map((l, i) => (i ? l : { ...l, optional: true, selected: true } as ModuleLine)));
    k.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.id === a.catalogItemId ? { ...c, priceCents: 3000, costCents: 3000 } : c)) }));
    expect(recountDraft(k.store, none)[0]!.others).toBeUndefined();
  });
  it("a cost alone, a name — no sum changed: silent", () => {
    expect(say([{ estimateId: "e", cents: { was: 5, now: 5 } }])).toBeNull();
  });
  it("«Gutter fabrication», an older draft, and its item is deleted, a sample again or $0: the line stays as it was, the total too; not in the rules any more — it goes", () => {
    const lost = { deleted: (c: CatalogItem[]) => c.filter((x) => x.attributes?.work !== "fabricate"), sample: (c: CatalogItem[]) => c.map((x) => (x.attributes?.work === "fabricate" ? { ...x, placeholder: true } : x)), zero: (c: CatalogItem[]) => c.map((x) => (x.attributes?.work === "fabricate" ? { ...x, priceCents: 0 } : x)) };
    for (const [what, f] of Object.entries(lost)) {
      const h = make([row("m1")], [40]);
      lines(h, (ls) => ls.map((l) => ({ ...l, source: { ...l.source!, engineVersion: "17" } })));
      // something else changed too: the draft is written
      lines(h, (ls) => ls.map((l) => (l.source!.section === "gutter" && l.group === "material" ? old(l) : l)));
      const was = h.lines().find((l) => /work=fabricate/.test(l.source!.key))!;
      expect([was.quantity, was.unitPriceCents]).toEqual(["40", 1234]);
      const gutter = h.lines().find((l) => l.source!.section === "gutter" && l.group === "material")!, t0 = h.est().totalCents, n = h.lines().length;
      h.change((d) => ({ ...d, catalog: f(d.catalog) }));
      expect(recountDraft(h.store, none), what).toHaveLength(1);
      const now = h.lines().find((l) => l.id === was.id)!;
      if (what === "zero") expect([now.quantity, now.unitPriceCents]).toEqual(["40", 1234]);
      else expect(now, what).toEqual(was);
      expect(h.lines(), what).toHaveLength(n);
      expect(h.est().totalCents - t0, what).toBe(-5 * gutter.unitPriceCents);
      const saves = h.saves.length, ops = h.ops.length;
      for (let i = 0; i < 4; i++) expect(recountDraft(h.store, none), what).toEqual([]);
      expect([h.saves.length, h.ops.length], what).toEqual([saves, ops]);
    }
    // the drawing (the rule) has the part no more: it goes though the item is there
    const h = make([row("m1")], [40]);
    const id = h.lines()[1]!.id;
    lines(h, (ls) => ls.map((l) => (l.id === id ? { ...l, source: { ...l.source!, key: "ea|part=no_such", engineVersion: "17" } } : l)));
    recountDraft(h.store, none);
    expect(h.lines().some((l) => l.id === id)).toBe(false);
  });
  describe("the cost of a work by the foot: a person's only when it is proven", () => {
    /** a v17 draft: 40 ft × $2 of the old system off, `cost` in the line; the item as it is in the list now (`null` — deleted) */
    const footDraft = (cost: number | undefined, item: { cost?: number } | null, rows: { cost: number; local?: true }[] = [], hand: Partial<ModuleLine> = {}) => {
      const h = make([row("m1")], [40], {}, { tearOff: true });
      const tear = { id: "tear", companyId: "c", kind: "labor", name: "tear", unit: "ft", priceCents: 200, ...(item?.cost ? { costCents: item.cost } : {}), attributes: { work: "tearoff" } } as unknown as CatalogItem;
      if (item) h.change((d) => ({ ...d, catalog: [...d.catalog, tear] }));
      h.change((d) => ({ ...d, costHistory: rows.map((x, i) => ({ id: `h${i}`, itemId: "tear", source: "manual", at: "2026-12-01T00:00:00Z", costCents: x.cost, ...(x.local ? { local: true } : {}) })) }));
      lines(h, (ls) => ls.map((l) => (/system_removal/.test(l.source!.key) ? { ...l, id: "foot", name: "tear", quantity: "40", unit: "ft", unitPriceCents: 200, catalogItemId: "tear", ...(cost ? { unitCostCents: cost } : {}), source: { module: "gutters", key: "ft|story=1|work=tearoff", section: "labor", qty: "40", unit: "ft", priceCents: 200, name: "tear", measurementId: "m1", engineVersion: "17" }, ...hand } as ModuleLine : l)));
      h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, keys: ((s as { keys?: string[] }).keys ?? []).map((k) => (/system_removal/.test(k) ? "ft|story=1|work=tearoff" : k)) })) as never })) } }));
      const was = h.lines().find((l) => l.id === "foot")!;
      const state = () => [h.lines().filter((l) => /tearoff/.test(l.source!.key)).length, h.lines().filter((l) => /system_removal/.test(l.source!.key)).length];
      const press = () => estimateFromDrawing(h.store, gutterData(h.store.db).measurements[0]!, gutterData(h.store.db).elements);
      return { h, was, state, press };
    };
    const STAYS = [1, 0], SERVICE = [0, 1];
    const readAll = { rows: [], read: () => true };
    type Case = [what: string, cost: number | undefined, item: { cost?: number } | null, rows: { cost: number; local?: true }[], button: number[], auto: number[]];
    const cases: Case[] = [
      ["the list's, the item deleted, no history", 120, null, [], SERVICE, SERVICE],
      ["the list's, the item deleted, the history has it", 120, null, [{ cost: 120 }], SERVICE, SERVICE],
      ["the item deleted, the history has other sums only", 150, null, [{ cost: 120 }], STAYS, STAYS],
      ["the list says $1.30 now, no history on the phone: a press goes on", 120, { cost: 130 }, [], SERVICE, STAYS],
      ["…only this phone's own row of the change", 120, { cost: 130 }, [{ cost: 130, local: true }], SERVICE, STAYS],
      ["…the history has $1.20", 120, { cost: 130 }, [{ cost: 130 }, { cost: 120 }], SERVICE, SERVICE],
      ["typed $1.50, the history has no such sum", 150, { cost: 130 }, [{ cost: 130 }, { cost: 120 }], STAYS, STAYS],
      ["the item's cost of now", 130, { cost: 130 }, [], SERVICE, SERVICE],
      ["no cost at all", undefined, {}, [], SERVICE, SERVICE],
    ];
    it.each(cases)("%s", (_w, cost, item, rows, button, auto) => {
      const a = footDraft(cost, item, rows);
      a.press();
      expect(a.state(), "the button").toEqual(button);
      const b = footDraft(cost, item, rows);
      recountDraft(b.h.store, none, readAll);
      expect(b.state(), "by itself").toEqual(auto);
      if (auto === STAYS) expect(b.h.lines().find((l) => l.id === "foot")).toEqual(b.was);
      const n = b.h.saves.length;
      expect(recountDraft(b.h.store, none, readAll)).toEqual([]);
      expect(b.h.saves.length).toBe(n);
    });
    it("the history could not be read: by itself it waits, then goes on", () => {
      for (const item of [null, { cost: 130 }]) {
        const { h, was, state } = footDraft(120, item);
        recountDraft(h.store, none);
        expect(state()).toEqual(STAYS);
        expect(h.lines().find((l) => l.id === "foot")).toEqual(was);
        expect(recountAsks(h.store.db)).toContain("tear");
        recountDraft(h.store, none, { rows: [{ id: "x", itemId: "tear", source: "initial", at: "2026-11-01T00:00:00Z", costCents: 120 }], read: () => true });
        expect(state()).toEqual(SERVICE);
      }
    });
    it("a price, a quantity, a name typed, a cost on no item: hold it as before", () => {
      for (const hand of [{ unitPriceCents: 250 }, { quantity: "55" }, { name: "Mine" }, { unitCostCents: 90, catalogItemId: undefined }] as Partial<ModuleLine>[]) {
        const a = footDraft(undefined, {}, [], hand);
        a.press();
        expect(a.state(), JSON.stringify(hand)).toEqual(STAYS);
        const b = footDraft(undefined, {}, [], hand);
        recountDraft(b.h.store, none, readAll);
        expect(b.state(), JSON.stringify(hand)).toEqual(STAYS);
      }
    });
  });
  it("an estimate that came without its prices is not counted, nor asked for", () => {
    const h = make([row("m1")], [40]);
    h.age();
    lines(h, (ls) => ls.map((l) => { const { listed: _l, ...source } = l.source!; return { ...l, unitCostCents: 777, source }; }));
    h.edit((e) => ({ ...e, pricesHidden: true }));
    expect(recountAsks(h.store.db)).toEqual([]);
    expect(recountDraft(h.store, none)).toEqual([]);
    expect(h.saves.length + h.ops.length).toBe(0);
  });
});

describe("#5624: another colour of the gutters, counted by itself", () => {
  const run = (id: string, y: number, ft: number, color: string) => ({ id, measurementId: "m1", kind: "run", geom: { a: [0, y], b: [ft * 12, y] }, attrs: { story: 1, color } });
  const draw = (h: ReturnType<typeof make>, runs: object[]) => h.change((d) => ({ ...d, moduleData: { gutters: { ...(d.moduleData!.gutters as object), elements: toElements(fromElements(runs as never) as never, "m1") } } }) as DB);
  const gutter = (h: ReturnType<typeof make>) => h.lines().filter((l) => l.source!.section === "gutter").map((l) => [/color=([^|]*)/.exec(l.source!.key)![1], String(l.quantity), l.unitPriceCents]).sort();
  it("beside a new part with no price: no gutter is billed twice, none is lost, a typed price stays; the caps of before wait for the price; again — nothing", () => {
    const W = run("r1", 0, 30, "white"), W2 = run("r2", 300, 20, "white"), B = run("r1", 0, 30, "brown"), B2 = run("r2", 300, 20, "brown");
    for (const price of [1234, 1500]) for (const [was, now, end] of [
      [[W], [B], [["brown", "30", price]]],
      [[W, W2], [B, W2], [["brown", "30", price], ["white", "20", price]]],
      [[W, B2], [B, B2], [["brown", "50", price]]],
    ] as const) {
      const h = make([row("m1")], [40]);
      draw(h, [...was]);
      h.age("17");
      recountDraft(h.store, none);
      // an older rule: the end caps under another name, all at the price; the caps of now have none
      h.edit((e) => { const doc = { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, rules: undefined, keys: (s as { keys?: string[] }).keys?.map((k) => k.replace("part=end_cap|", "part=end_cap_old|")) })) as never, lines: (o.lines as ModuleLine[]).map((l) => ({ ...l, ...(l.source!.section === "gutter" ? { unitPriceCents: price } : {}), source: { ...l.source!, engineVersion: "17", key: l.source!.key.replace("part=end_cap|", "part=end_cap_old|") } }) as CustomLine) })) } as EstimateDoc; return { ...e, doc, ...summarize(doc) }; });
      h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((x) => ({ ...x, cw: colourMarks(o.lines, "m1") })) as never })) } }));
      h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.attributes?.part === "end_cap" ? { ...c, priceCents: 0, costCents: undefined, placeholder: true } : c)) }));
      draw(h, [...now]);
      const total = h.est().totalCents, ids = h.lines().filter((l) => l.source!.section === "gutter").map((l) => l.id);
      recountDraft(h.store, none);
      const what = JSON.stringify([price, now.map((r) => r.attrs.color)]);
      expect(gutter(h), what).toEqual(end);
      expect(h.est().totalCents, what).toBe(total);
      expect(h.lines().some((l) => l.source!.section === "gutter" && ids.includes(l.id)), what).toBe(true);
      const n = h.saves.length;
      expect(recountDraft(h.store, none), what).toEqual([]);
      expect(h.saves, what).toHaveLength(n);
    }
  });
});
describe("#5700: another size beside a part with no price, counted by itself", () => {
  const run = (id: string, y: number, ft: number, size: string, color = "white") => ({ id, measurementId: "m1", kind: "run", geom: { a: [0, y], b: [ft * 12, y] }, attrs: { story: 1, color, size } });
  const draw = (h: ReturnType<typeof make>, runs: object[]) => h.change((d) => ({ ...d, moduleData: { gutters: { ...(d.moduleData!.gutters as object), elements: toElements(fromElements(runs as never) as never, "m1") } } }) as DB);
  const isGutter = (l: ModuleLine) => l.source?.section === "gutter";
  const gutter = (h: ReturnType<typeof make>) => h.lines().filter(isGutter).map((l) => [/(?:^|\|)size=([^|]*)/.exec(l.source!.key)![1], String(l.quantity), l.unitPriceCents]).sort();
  const old = (h: ReturnType<typeof make>) => h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((x) => ({ ...x, rules: undefined })) as never, lines: (o.lines as ModuleLine[]).map((l) => (l.source ? { ...l, source: { ...l.source, engineVersion: "17" } } : l)) as CustomLine[] })) } }));
  const capOff = (h: ReturnType<typeof make>, size: string) => h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.attributes?.part === "end_cap" && (c.attributes.size ?? c.attributes.gutterSize) === size ? { ...c, priceCents: 0, costCents: undefined, placeholder: true } : c)) }));
  /** the list has every part in 6″ and 7″ too */
  const sizes = (h: ReturnType<typeof make>) => h.change((d) => ({ ...d, catalog: d.catalog.flatMap((c) => [c, ...["6", "7"].filter(() => c.attributes?.size === "5" && c.attributes.profile).map((z) => ({ ...c, id: `${c.id}-${z}`, attributes: { ...c.attributes, size: z } }))]) }));
  const start = (runs: object[]) => { const h = make([row("m1")], [40]); sizes(h); draw(h, runs); old(h); recountDraft(h.store, none); return h; };
  const again = (h: ReturnType<typeof make>, what: string) => { const n = h.saves.length, doc = JSON.stringify(h.est().doc); for (let i = 0; i < 3; i++) expect(recountDraft(h.store, none), what).toEqual([]); expect([h.saves.length, JSON.stringify(h.est().doc)], what).toEqual([n, doc]); };
  const five = run("r1", 0, 30, "5"), six = run("r1", 0, 30, "6");
  const CASES: [string, object[], object[]][] = [
    ["all of it", [five], [six]],
    ["one into the other, whose feet move", [five, run("r2", 300, 20, "6")], [six, run("r2", 300, 20, "7")]],
    ["the size and the colour", [five], [run("r1", 0, 30, "6", "brown")]],
  ];
  it("С1: the measurement waits whole — the lines, their quantities and the sum of before, nothing twice, nothing lost; again — nothing; the price came — as a new estimate", () => {
    for (const [what, was, now] of CASES) {
      const h = start(was), list0 = h.store.db.catalog;
      const before = h.lines(), total = h.est().totalCents, sec = h.est().doc!.options[0]!.sections;
      old(h);
      capOff(h, now.length > 1 ? "7" : "6");
      // (the caps of before are at a price, whatever the list says now)
      draw(h, now);
      recountDraft(h.store, none);
      expect(h.est().totalCents, what).toBe(total);
      expect(h.lines().map((l) => [l.id, l.source!.key, l.quantity, l.unitPriceCents]), what).toEqual(before.map((l) => [l.id, l.source!.key, l.quantity, l.unitPriceCents]));
      const memo = (x: unknown) => { const { rules: _r, ...m } = (x as Record<string, unknown>[])[0]!; return m; };
      expect(memo(h.est().doc!.options[0]!.sections), what).toEqual(memo(sec));
      again(h, what);
      h.change((d) => ({ ...d, catalog: list0 }));
      recountDraft(h.store, none);
      const fresh = start(now);
      const as = (x: ReturnType<typeof make>) => x.lines().map((l) => [l.source!.key, String(l.quantity), l.unitPriceCents]).sort();
      expect(as(h), what).toEqual(as(fresh));
      expect(h.est().totalCents, what).toBe(fresh.est().totalCents);
      again(h, `${what}, priced`);
    }
  });
  it("С2: what a person did stays while it waits: a typed price, a typed quantity, a deleted line; a new price of the list comes", () => {
    const h = start([five]);
    const g = h.lines().find(isGutter)!, cap = h.lines().find((l) => l.source!.key.includes("part=end_cap"))!, hanger = h.lines().find((l) => l.source!.key.includes("hanger"))!;
    const priced = h.lines().find((l) => l.catalogItemId && ![g.id, cap.id, hanger.id].includes(l.id) && l.source!.key.includes("part="))!;
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.filter((l) => l.id !== hanger.id).map((l) => (l.id === g.id ? { ...l, unitPriceCents: 2000, quantity: "44" } : l)) })) } }));
    old(h);
    capOff(h, "6");
    draw(h, [six]);
    h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.id === priced.catalogItemId ? { ...c, priceCents: 1500, costCents: 1500 } : c)) }));
    recountDraft(h.store, none);
    expect(gutter(h)).toEqual([["5", "44", 2000]]);
    expect(h.lines().some((l) => l.source!.key === hanger.source!.key)).toBe(false);
    const now = h.lines().find((l) => l.id === priced.id)!;
    expect([now.quantity, now.unitPriceCents]).toEqual([priced.quantity, h.store.db.catalog.find((c) => c.id === priced.catalogItemId)!.priceCents]);
    again(h, "waits");
  });
  it("С3: a draft of an older build, its section with no memory, or no section: a line deleted while it waits does not come back with the price", () => {
    for (const memory of ["none", "no keys"]) {
      const h = start([five]), list0 = h.store.db.catalog;
      h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: (memory === "none" ? undefined : o.sections?.map((x) => { const { keys: _k, w: _w, cw: _c, colours: _o, pins: _p, hq: _h, rules: _r, ...y } = x as unknown as Record<string, unknown>; return y; })) as never, lines: o.lines.map((l) => { const { sectionId, ...y } = l; return memory === "none" ? y : { ...y, sectionId }; }) as CustomLine[] })) } }));
      old(h);
      capOff(h, "6");
      draw(h, [six]);
      recountDraft(h.store, none);
      expect(gutter(h), memory).toEqual([["5", "30", 1234]]);
      again(h, memory);
      const work = h.lines().find((l) => l.source!.key.includes("work=install"))!.source!.key;
      h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.filter((l) => (l as ModuleLine).source?.key !== work) })) } }));
      h.change((d) => ({ ...d, catalog: list0 }));
      recountDraft(h.store, none);
      expect(gutter(h), memory).toEqual([["6", "30", 1234]]);
      expect(h.lines().some((l) => l.source!.key === work), memory).toBe(false);
      again(h, `${memory}, priced`);
    }
  });
  it("С4: two options — each waits whole", () => {
    const h = start([five]);
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.flatMap((o) => [o, { ...structuredClone(o), id: "better", name: "Better", lines: structuredClone(o.lines).map((l) => ({ ...l, id: `b-${l.id}` })) }]) } }));
    const was = h.est().doc!.options.map((o) => o.lines.map((l) => [l.id, l.quantity, l.unitPriceCents]));
    old(h);
    capOff(h, "6");
    draw(h, [six]);
    recountDraft(h.store, none);
    expect(h.est().doc!.options.map((o) => o.lines.map((l) => [l.id, l.quantity, l.unitPriceCents]))).toEqual(was);
    again(h, "two options");
  });
});
describe("#5590: an expense the person put in the place of a line of the drawing", () => {
  it("by itself — a new rule, a price that came, the cost of another item: the expense stays, no word of new prices; its quantity is the drawing's", () => {
    for (const how of ["rule", "price"] as const) {
      const h = make([row("m1")], [40]);
      const a = h.lines().find((l) => l.source!.section === "gutter")!, qty = a.quantity;
      const it = h.store.db.catalog.find((c) => c.id === a.catalogItemId)!;
      const ads = { ...it, id: "ads", kind: "service", name: "Ads", attributes: undefined, priceCents: 0, costCents: 5000 } as unknown as CatalogItem;
      if (how === "rule") h.age();
      h.change((d) => ({ ...d, catalog: [...d.catalog, ads] }));
      const was = { ...h.lines().find((l) => l.id === a.id)!, unitPriceCents: 0 } as ModuleLine;
      const put = replaceLine({ ...was, source: { ...was.source!, priceCents: 0, noPrice: true } } as CustomLine, linesFromCatalog(ads, [ads])[0]!);
      h.edit((e) => { const doc = { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.id === a.id ? put : l)) })) }; return { ...e, doc, ...summarize(doc) }; });
      expect(stalePriceCount(h.store.db, h.est()), how).toBe(0);
      recountDraft(h.store, none);
      const l = h.lines().find((x) => x.id === a.id)!;
      expect([l.name, l.quantity, l.unitPriceCents, l.unitCostCents, l.catalogItemId, l.source!.priceCents], how).toEqual(["Ads", qty, 0, 5000, "ads", 0]);
      const n = h.saves.length;
      expect(recountDraft(h.store, none), how).toEqual([]);
      expect(h.saves, how).toHaveLength(n);
      // put in the place of a line that waited for a choice: the next arrival takes the word off, nothing else
      h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((x) => (x.id === a.id ? ({ ...x, source: { ...(x as ModuleLine).source!, open: ["color"] } } as CustomLine) : x)) })) } }));
      recountDraft(h.store, none);
      expect(h.lines().find((x) => x.id === a.id), how).toEqual(l);
    }
  });
});
describe("while somebody edits, sends or signs (К1 review №1, №4)", () => {
  it("an open editor and a held screen are known; the last one gone — asked again", async () => {
    const asked: string[] = [];
    const offs = [onDraftsWritten(() => asked.push("editor")), onRecountFree(() => asked.push("free"))];
    const close = markEditorOpen();
    expect(isEditorOpen()).toBe(true);
    close();
    expect(isEditorOpen()).toBe(false);
    const a = holdRecount(), b = holdRecount();
    expect(isRecountHeld()).toBe(true);
    a(); a();
    expect(isRecountHeld()).toBe(true);
    await new Promise((r) => setTimeout(r, 5));
    expect(asked).toEqual(["editor"]);
    b();
    expect(isRecountHeld()).toBe(false);
    await new Promise((r) => setTimeout(r, 5));
    expect(asked).toEqual(["editor", "free"]);
    offs.forEach((f) => f());
  });
});

describe("who, where and what is said (recountRule)", () => {
  const s = { db: { company: { plan: undefined }, costsVisible: true }, role: "director", mode: "cloud", online: true, serverRead: true } as never as Parameters<typeof mayRecount>[0];
  it("С14: only who sees prices and costs, with network, after the server's data came, in a company that writes", () => {
    expect(mayRecount(s)).toBe(true);
    for (const x of [{ role: "tech" }, { online: false }, { serverRead: false }, { db: { company: {}, costsVisible: false } }, { db: { company: { plan: { status: "past_due", graceUntil: "2020-01-01T00:00:00Z" } }, costsVisible: true } }] as object[])
      expect(mayRecount({ ...s, ...x }), JSON.stringify(x)).toBe(false);
  });
  it("С15: not over the canvas, a client's page, a signature, an estimate's editor, a sending", () => {
    for (const p of ["/today", "/estimates", "/estimate/e1", "/module/gutters/view", "/"]) expect(recountHere(p), p).toBe(true);
    for (const p of ["/module/gutters/draw", "/p/tok", "/f/tok", "/auth/sign-in", "/estimate/signature", "/estimate/new"]) expect(recountHere(p), p).toBe(false);
    // opened to be sent: the sum does not change between «Отправить» and the send
    expect(recountHere("/estimate/e1", "1")).toBe(false);
    expect(recountHere("/estimate/e1", undefined)).toBe(true);
  });
  it("С16: only an edit of a saved estimate holds it", () => {
    expect([...editedEstimates([{ ctx: "edit|e1", estimateId: "e1" }, { ctx: "new|l1|||", estimateId: "e2" }])]).toEqual(["e1"]);
  });
  it("С17: the toast — the sums of one; the same total — silent; the same dollars — with cents; several — how many; no total — without sums", () => {
    const say = { t: tFor("ru"), money: (c: number) => `$${(c / 100).toFixed(2)}`, moneyWhole: (c: number) => `$${Math.round(c / 100)}` } as never;
    const one = (was: number, now: number) => ({ estimateId: "e", cents: { was, now } });
    expect(recountSaid([one(100000, 120000)], say)).toBe("Смета пересчитана: было $1000, стало $1200");
    expect(recountSaid([one(100000, 100000)], say)).toBeNull();
    expect(recountSaid([one(100000, 100020)], say)).toBe("Смета пересчитана: было $1000.00, стало $1000.20");
    expect(recountSaid([one(1, 2), one(3, 4), one(5, 5)], say)).toBe("Пересчитано смет: 2");
    expect(recountSaid([{ estimateId: "e" }], say)).toBe("Смета пересчитана");
    expect(recountSaid([], say)).toBeNull();
  });
  it("С18: another phone was first: the app's own save goes without a card, a person's save keeps its card", () => {
    const op = { k: "estimate.save", id: "e1", versionId: "v", customerId: "c", propertyId: "p", title: "T", doc: { options: [] }, costs: {}, totalCents: 1, depositCents: 0, base: { versionId: "v", rowVersion: 1 } };
    const item = (x: object) => ({ id: "i", op: { ...op, ...x }, at: "2026-12-26T00:00:00Z", tries: 0 }) as never;
    expect(rejectedOf(item({ auto: true }), "conflict", 0, null, "row_version_conflict")).toBeNull();
    expect(rejectedOf(item({}), "conflict", 0, null, "row_version_conflict")).toMatchObject({ reason: "estimate_changed_meanwhile" });
  });  it("С19: refused for another reason than another phone: no card, and this version is remembered; another version is asked anew (К1 review №7)", () => {
    const save = (x: object) => ({ k: "estimate.save", id: "e1", base: { versionId: "v", rowVersion: 1 }, ...x }) as never;
    expect(autoRefused(save({ auto: true }), "row_version_conflict")).toBeNull();
    expect(autoRefused(save({}), "other")).toBeNull();
    expect(autoRefused(save({ auto: true }), "other")).toBe(autoKey("e1", { versionId: "v", rowVersion: 1 }));
    expect(autoKey("e1", { versionId: "v", rowVersion: 2 })).not.toBe(autoKey("e1", { versionId: "v", rowVersion: 1 }));
  });
});

describe("the old system off: three works by the foot became one service (К1 second review А)", () => {
  const rate = (id: string, work: string, priceCents: number) => ({ id, companyId: "c", kind: "labor", name: id, unit: "ft", priceCents, attributes: { work } }) as unknown as CatalogItem;
  const SERVICE = "system_removal";
  /** the drafts as version 17 wrote them, the service in the price list with no price of its own (as `missingItems` makes it) */
  const before18 = (ms: MeasurementRow[], fts: number[], stories: number[] = []) => {
    const h = make(ms, fts, {}, { tearOff: true, tearOffGuard: true });
    h.change((d) => {
      const catalog = [...d.catalog.map((c) => (c.attributes?.work === SERVICE ? { ...c, priceCents: 0, placeholder: true } : c)), rate("tear", "tearoff", 200), rate("tds", "tearoff_ds", 150), rate("guard", "guard_remove", 100)];
      const g = d.moduleData!.gutters as { measurements: MeasurementRow[]; elements: ElementRow[] };
      const elements = g.elements.map((x) => (x.kind === "run" && stories.length ? { ...x, attrs: { ...x.attrs, story: stories[ms.findIndex((m) => m.id === x.measurementId)] } } : x)) as ElementRow[];
      const all = ms.map((m) => ({ m, lines: linesFromParts(computeGutterParts(toMeasurement(drawnNow(m, elements.filter((x) => x.measurementId === m.id))), rulesOfVersion({}, "17")).parts, catalog, name, () => `v17-${m.id}-${++n}`, "rev17", m.id, "2026-12-20T00:00:00Z", "17") }));
      const estimates = d.estimates.map((e) => {
        const doc = { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o,
          sections: o.sections?.map((s) => { const of = all.find((x) => s.id === `gutters:${x.m.id}`); return of ? { ...s, rules: undefined, keys: of.lines.map((l) => l.source!.key) } : s; }),
          lines: all.flatMap((x) => x.lines.map((l) => ({ ...l, sectionId: `gutters:${x.m.id}` }))) as CustomLine[] })) } as EstimateDoc;
        return { ...e, doc, ...summarize(doc) };
      });
      return { ...d, catalog, estimates, moduleData: { gutters: { ...g, elements } } } as DB;
    });
    return h;
  };
  let n = 0;
  const work = (l: ModuleLine) => /work=([a-z_]+)/.exec(l.source?.key ?? "")?.[1] ?? "";
  const off = (h: ReturnType<typeof make>) => h.lines().filter((l) => [SERVICE, "tearoff", "tearoff_ds", "guard_remove"].includes(work(l)));
  const rest = (h: ReturnType<typeof make>) => h.lines().filter((l) => !off(h).includes(l));
  const sum = (ls: ModuleLine[]) => ls.reduce((a, l) => a + Math.round(l.unitPriceCents * Number(l.quantity)), 0);
  const quiet = (h: ReturnType<typeof make>, what = "") => {
    const saves = h.saves.length, ops = h.ops.length, was = JSON.stringify(h.est().doc);
    for (let i = 0; i < 4; i++) expect(recountDraft(h.store, none), what).toEqual([]);
    expect([h.saves.length, h.ops.length], what).toEqual([saves, ops]);
    expect(JSON.stringify(h.est().doc), what).toBe(was);
  };
  const price = (h: ReturnType<typeof make>, cents: number, storey?: string) => h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.attributes?.work === SERVICE && (storey === "none" ? !c.attributes.story : !storey || c.attributes.story === storey) ? { ...c, priceCents: cents, placeholder: false } : c)) }));

  it("the service has no price: the lines by the foot stay as they were, in their place, the rest is counted anew; again — nothing", () => {
    const h = before18([row("m1")], [100]);
    const old = off(h), places = h.lines().map((l) => l.id);
    expect(old.map((l) => [work(l), l.quantity, l.unitPriceCents])).toEqual(expect.arrayContaining([["tearoff", "100", 200], ["guard_remove", "100", 100]]));
    // the rest was counted otherwise by the older version
    h.edit((e) => { const doc = { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l) => ((l as ModuleLine).source?.section === "gutter" ? ({ ...l, quantity: "90", source: { ...l.source, qty: "90" } } as CustomLine) : l)) })) }; return { ...e, doc, ...summarize(doc) }; });
    const was = sum(rest(h)), total = h.est().totalCents;
    expect(recountDraft(h.store, none)).toHaveLength(1);
    expect(off(h)).toEqual(old);
    expect(h.lines().map((l) => l.id).filter((id) => places.includes(id))).toEqual(places);
    expect(h.est().totalCents - total).toBe(sum(rest(h)) - was);
    expect(sum(rest(h)) - was).toBe(12340);
    for (const l of rest(h)) expect(l.source!.engineVersion, l.name).toBe(GUTTER_PARTS_VERSION);
    quiet(h);
  });
  it("a price is typed into the list: one line of the service, the lines by the foot go; again — nothing", () => {
    const h = before18([row("m1")], [100]);
    recountDraft(h.store, none);
    price(h, 45000);
    expect(recountDraft(h.store, none)).toHaveLength(1);
    expect(off(h).map((l) => [work(l), l.quantity, l.unitPriceCents])).toEqual([[SERVICE, "1", 45000]]);
    quiet(h);
  });
  it("priced from the start: one line at once", () => {
    const h = before18([row("m1")], [100]);
    price(h, 45000);
    recountDraft(h.store, none);
    expect(off(h).map((l) => [work(l), l.unitPriceCents])).toEqual([[SERVICE, 45000]]);
    quiet(h);
  });
  it("a price typed by hand into a line by the foot: never lost, and never billed beside the service", () => {
    for (const listed of [0, 45000]) {
      const h = before18([row("m1")], [100]);
      if (listed) price(h, listed);
      const guard = off(h).find((l) => work(l) === "guard_remove")!;
      h.edit((e) => { const doc = { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.id === guard.id ? { ...l, unitPriceCents: 175 } : l)) })) }; return { ...e, doc, ...summarize(doc) }; });
      const old = off(h), was = sum(old);
      recountDraft(h.store, none);
      expect(off(h), String(listed)).toEqual(old);
      expect(sum(off(h))).toBe(was);
      quiet(h, String(listed));
    }
  });
  it("two measurements, whatever their storeys: neither's sum falls, both wait for the price; priced — one line", () => {
    for (const stories of [[1, 1], [1, 2]]) {
      const h = before18([row("m1"), row("m2")], [100, 30], stories);
      const old = off(h), total = h.est().totalCents, was = sum(rest(h));
      expect(new Set(old.map((l) => l.source!.measurementId)).size).toBe(2);
      recountDraft(h.store, none);
      expect(off(h)).toEqual(old);
      expect(h.est().totalCents - total).toBe(sum(rest(h)) - was);
      quiet(h, String(stories));
      price(h, 45000);
      expect(recountDraft(h.store, none)).toHaveLength(1);
      expect(off(h).map((l) => [work(l), l.unitPriceCents])).toEqual([[SERVICE, 45000]]);
      quiet(h, `${stories} priced`);
    }
  });
  it("the service is one line of the option, written by one of its measurements: the lines by the foot of the others wait with it", () => {
    const h = before18([row("m1"), row("m2")], [100, 30]);
    const before = h.est().doc!, old = off(h);
    const service: ModuleLine = { ...old[0]!, id: "service", unitPriceCents: 0, quantity: "1", unit: "ea", source: { ...old[0]!.source!, key: "ea|work=system_removal", priceCents: 0, noPrice: true, measurementId: "m1" } };
    const after = { ...before, options: before.options.map((o) => ({ ...o, lines: [...o.lines.filter((l) => !old.some((x) => x.id === l.id)), service] })) } as EstimateDoc;
    expect((keepPrices(before, after).options[0]!.lines as ModuleLine[]).map((l) => l.id)).toEqual(h.lines().map((l) => l.id));
    const priced = { ...after, options: after.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.id === "service" ? { ...l, unitPriceCents: 45000 } : l)) })) } as EstimateDoc;
    expect(keepPrices(before, priced)).toEqual(priced);
  });
  /** the options of the draft, each through `f`, the totals anew */
  const options = (h: ReturnType<typeof make>, f: (o: EstimateDoc["options"][number]) => EstimateDoc["options"][number][]) => h.edit((e) => { const doc = { ...e.doc!, options: e.doc!.options.flatMap(f) } as EstimateDoc; return { ...e, doc, ...summarize(doc) }; });
  const better = (h: ReturnType<typeof make>) => options(h, (o) => [o, { ...structuredClone(o), id: "better", name: "Better", lines: structuredClone(o.lines).map((l) => ({ ...l, id: `b-${l.id}` })) }]);
  /** the person's ordinary line of the service (the starter «Замена») */
  const ordinary = (h: ReturnType<typeof make>) => ({ id: "own", name: "Old gutter system removal", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 10000, catalogItemId: h.store.db.catalog.find((c) => c.attributes?.work === SERVICE)!.id }) as unknown as CustomLine;
  it("the person's own line of the service, $100, beside the works by the foot: by itself nothing of them changes in any option — a press takes the works out", () => {
    const h = before18([row("m1")], [100], [2]);
    const own = ordinary(h);
    options(h, (o) => [{ ...o, lines: [own, ...o.lines] }]);
    better(h);
    const was = h.est().doc!.options.map((o) => (o.lines as ModuleLine[]).filter((l) => !l.source || off(h).some((x) => x.source!.key === l.source!.key)));
    const total = h.est().totalCents, others = sum(rest(h)), ids = h.lines().map((l) => l.id);
    recountDraft(h.store, none);
    expect(h.est().doc!.options.map((o, i) => o.lines.filter((l) => was[i]!.some((x) => x.id === l.id)))).toEqual(was);
    expect(h.lines().map((l) => l.id)).toEqual(ids);
    expect(h.est().totalCents - total).toBe(sum(rest(h)) - others);
    quiet(h);
  });
  it("…alone — it is the service: nothing is written beside it, and its price stays", () => {
    const h = make([row("m1")], [100], {}, { tearOff: true });
    options(h, (o) => [{ ...o, lines: [ordinary(h), ...o.lines.filter((l) => work(l as ModuleLine) !== SERVICE)] }]);
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, rules: undefined })) })) } as EstimateDoc }));
    price(h, 45000);
    recountDraft(h.store, none);
    expect(off(h)).toEqual([]);
    expect(h.lines().filter((l) => l.id === "own")).toEqual([ordinary(h)]);
    quiet(h);
  });
  /** the draft as version 18 wrote it: the service by the storey, at that storey's price of the list — or with none */
  const of18 = (cents: number, ms = [row("m1")], fts = [100]) => {
    const h = make(ms, fts, {}, { tearOff: true, story: 2 });
    const storey = { id: "st2", companyId: "c", kind: "labor", name: "Old gutter system removal · 2nd story", unit: "ea", priceCents: cents, ...(cents ? {} : { placeholder: true }), attributes: { work: SERVICE, story: "2" } } as unknown as CatalogItem;
    h.change((d) => ({ ...d, catalog: [...d.catalog.map((c) => (c.attributes?.work === SERVICE ? { ...c, priceCents: 0, placeholder: true } : c)), storey] }));
    options(h, (o) => [{ ...o, sections: o.sections?.map((s) => ({ ...s, rules: undefined, keys: (s as { keys?: string[] }).keys?.map((k) => (/system_removal/.test(k) ? "ea|story=2|work=system_removal" : k)) })) as never,
      lines: (o.lines as ModuleLine[]).map((l) => ({ ...l, source: { ...l.source!, engineVersion: "18", ...(work(l) === SERVICE ? { key: "ea|story=2|work=system_removal", name: storey.name, priceCents: cents, noPrice: cents ? undefined : true } : {}) }, ...(work(l) === SERVICE ? { name: storey.name, unitPriceCents: cents, catalogItemId: storey.id } : {}) })) as CustomLine[] }]);
    return h;
  };
  it("a draft of version 18, a price of its storey or a typed one: the same line, no storey, the sum to the cent; the prices taken again — still it", () => {
    for (const typed of [0, 77700]) for (const two of [false, true]) {
      const h = of18(20000, two ? [row("m1"), row("m2")] : [row("m1")], two ? [100, 30] : [100]);
      if (typed) options(h, (o) => [{ ...o, lines: o.lines.map((l) => (work(l as ModuleLine) === SERVICE ? { ...l, unitPriceCents: typed } : l)) }]);
      const [was] = off(h), total = h.est().totalCents, say = `${typed} ${two}`;
      expect(off(h), say).toHaveLength(1);
      expect(recountDraft(h.store, none).every((r) => !r.cents || r.cents.was === r.cents.now), say).toBe(true);
      expect(off(h).map((l) => [l.id, l.source!.key, l.name, l.quantity, l.unitPriceCents]), say).toEqual([[was!.id, "ea|work=system_removal", h.store.db.catalog.find((c) => c.attributes?.work === SERVICE)!.name, "1", typed || 20000]]);
      expect(h.est().totalCents, say).toBe(total);
      quiet(h, say);
      // the list's own single price said later is not put over it, and the estimate asks for no new prices because of it
      price(h, 45000, "none");
      recountDraft(h.store, none);
      expect(off(h).map((l) => l.unitPriceCents), say).toEqual([typed || 20000]);
      expect(h.est().totalCents, say).toBe(total);
    }
  });
  /** the module's line of version 18 for this measurement and storey, from the draft's own one */
  const lineOf18 = (h: ReturnType<typeof make>, m: string, storey: number, over: object = {}) => {
    const [l] = off(h), { removal: _r, ...source } = l!.source! as unknown as Record<string, unknown>, name = `Old gutter system removal\u00a0· ${storey === 1 ? "1st" : "2nd"} story`;
    return { ...l!, id: `old-${m}-${storey}`, name, unitPriceCents: storey * 10000, sectionId: `gutters:${m}`, ...over, source: { ...source, measurementId: m, name, priceCents: storey * 10000, key: `ea|story=${storey}|work=system_removal` } } as unknown as CustomLine;
  };
  const isService = (l: CustomLine) => work(l as ModuleLine) === SERVICE;
  it("two untouched lines of version 18, $100 and $200, in either order: by itself nothing of them changes, and the estimate goes on saying the count did", () => {
    for (const turned of [false, true]) for (const single of [0, 45000]) {
      const h = of18(20000, [row("m1"), row("m2")], [100, 30]), two = [lineOf18(h, "m1", 1), lineOf18(h, "m2", 2)];
      if (turned) two.reverse();
      options(h, (o) => [{ ...o, lines: [...o.lines.filter((l) => !isService(l)), ...two] }]);
      if (single) price(h, single, "none");
      const total = h.est().totalCents, say = `${turned} ${single}`, places = off(h).map((l) => l.id);
      recountDraft(h.store, none);
      expect(off(h), say).toEqual(two);
      expect(off(h).map((l) => l.id), say).toEqual(places);
      expect(h.est().totalCents, say).toBe(total);
      expect(["m1", "m2"].some((m) => engineChangedFor(h.est(), m, GUTTER_PARTS_VERSION, h.store.db)), say).toBe(true);
      quiet(h, say);
    }
  });
  it("one switched off (an add-on not chosen, quantity 0) beside the paid one: its price stays, whatever the list says; no storey in its name", () => {
    for (const how of [{ optional: true, selected: false }, { quantity: "0" }]) for (const single of [0, 45000]) {
      const h = of18(20000, [row("m1"), row("m2")], [100, 30]), paid = off(h)[0]!.source!.measurementId!, other = paid === "m1" ? "m2" : "m1";
      options(h, (o) => [{ ...o, lines: [...o.lines, lineOf18(h, other, 1, how)] }]);
      if (single) price(h, single, "none");
      const total = h.est().totalCents, say = `${JSON.stringify(how)} ${single}`;
      const plain = h.store.db.catalog.find((c) => c.attributes?.work === SERVICE && !c.attributes.story)!.name;
      recountDraft(h.store, none);
      expect(off(h).map((l) => [l.name, l.unitPriceCents, l.source!.key]), say).toEqual([[plain, 20000, "ea|work=system_removal"], [plain, 10000, "ea|work=system_removal"]]);
      expect(off(h)[1], say).toMatchObject(how);
      expect(h.est().totalCents, say).toBe(total);
      quiet(h, say);
    }
  });
  it("the list's single price is the line's own by chance, and moves later: the line does not follow it, and nothing asks for new prices", () => {
    const h = of18(20000), total = h.est().totalCents;
    price(h, 20000, "none");
    recountDraft(h.store, none);
    price(h, 60000, "none");
    expect(recountDraft(h.store, none)).toEqual([]);
    expect(off(h).map((l) => l.unitPriceCents)).toEqual([20000]);
    expect(h.est().totalCents).toBe(total);
    expect(stalePriceCount(h.store.db, h.est())).toBe(0);
    // a price the person types over it is theirs, as any
    options(h, (o) => [{ ...o, lines: o.lines.map((l) => (isService(l) ? { ...l, unitPriceCents: 33300 } : l)) }]);
    recountDraft(h.store, none);
    expect(off(h).map((l) => l.unitPriceCents)).toEqual([33300]);
  });
  it("…with no price: no price still, of no storey; the company's own single price said — it takes it", () => {
    const h = of18(0), total = h.est().totalCents;
    recountDraft(h.store, none);
    expect(off(h).map((l) => [l.source!.key, l.unitPriceCents, l.source!.noPrice])).toEqual([["ea|work=system_removal", 0, true]]);
    expect(h.est().totalCents).toBe(total);
    quiet(h);
  });
  it("a sent or signed one of version 18 is never counted again", () => {
    for (const status of ["sent", "approved"]) {
      const h = of18(20000);
      h.edit((e) => ({ ...e, status }) as Estimate);
      const was = JSON.stringify(h.est());
      expect(recountDraft(h.store, none)).toEqual([]);
      expect(JSON.stringify(h.est()), status).toBe(was);
    }
  });
  it("Good / Better, the works by the foot: each option as it was, then each its one line", () => {
    const h = before18([row("m1"), row("m2")], [100, 30], [1, 2]);
    better(h);
    const total = h.est().totalCents, was = off(h);
    recountDraft(h.store, none);
    expect(off(h)).toEqual(was);
    expect((h.est().doc!.options[1]!.lines as ModuleLine[]).filter((l) => was.some((x) => `b-${x.id}` === l.id))).toHaveLength(was.length);
    // (the two hauls of the two measurements became one, #5457)
    expect(h.est().totalCents).toBe(total - 1234);
    quiet(h);
    price(h, 45000);
    recountDraft(h.store, none);
    for (const o of h.est().doc!.options) expect((o.lines as ModuleLine[]).filter((l) => [SERVICE, "tearoff", "guard_remove"].includes(work(l))).map((l) => l.unitPriceCents)).toEqual([45000]);
    quiet(h, "priced");
  });
  it("a line by the foot with no price either: the service comes and says «нет цены», as any new part", () => {
    const h = before18([row("m1")], [100]);
    h.edit((e) => { const doc = { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l) => (off(h).some((x) => x.id === l.id) ? ({ ...l, unitPriceCents: 0, source: { ...l.source, priceCents: 0, noPrice: true } } as CustomLine) : l)) })) }; return { ...e, doc, ...summarize(doc) }; });
    recountDraft(h.store, none);
    expect(off(h).map((l) => [work(l), l.unitPriceCents, l.source!.noPrice])).toEqual([[SERVICE, 0, true]]);
    quiet(h);
  });
  it("any other part: a line with a price is not replaced by one without — until it has a price", () => {
    const h = make([row("m1")], [40]);
    const caps = h.lines().find((l) => l.source!.key.includes("end_cap"))!;
    const was = "ea|part=end_cap_old";
    h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, sections: o.sections?.map((s) => ({ ...s, rules: undefined, keys: (s as { keys?: string[] }).keys?.map((k) => (k === caps.source!.key ? was : k)) })) as never, lines: o.lines.map((l) => ({ ...l, source: { ...(l as ModuleLine).source!, engineVersion: "17", ...(l.id === caps.id ? { key: was } : {}) } }) as CustomLine) })) } }));
    const it = h.store.db.catalog.find((c) => c.id === caps.catalogItemId)!;
    h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.id === it.id ? { ...c, priceCents: 0, costCents: undefined, placeholder: true } : c)) }));
    const total = h.est().totalCents;
    recountDraft(h.store, none);
    expect(h.est().totalCents).toBe(total);
    expect(h.lines().filter((l) => l.source!.key.includes("end_cap")).map((l) => [l.source!.key, l.unitPriceCents])).toEqual([[was, 1234]]);
    quiet(h);
    h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.id === it.id ? it : c)) }));
    recountDraft(h.store, none);
    expect(h.lines().filter((l) => l.source!.key.includes("end_cap")).map((l) => l.source!.key)).toEqual([caps.source!.key]);
    quiet(h);
  });
  /* #5457: «Debris haul-away» — a line of each measurement became one of the option; by itself it goes as the removal does */
  const hauls = (h: ReturnType<typeof make>) => h.lines().filter((l) => work(l) === "haul" || l.id === "own");
  const haulItem = (h: ReturnType<typeof make>) => h.store.db.catalog.find((c) => c.attributes?.work === "haul")!;
  const onHaul = (h: ReturnType<typeof make>, f: (l: ModuleLine) => ModuleLine) => options(h, (o) => [{ ...o, lines: (o.lines as ModuleLine[]).map((l) => (work(l) === "haul" ? f(l) : l)) as CustomLine[] }]);
  const haulPrice = (h: ReturnType<typeof make>, x: Partial<CatalogItem>) => h.change((d) => ({ ...d, catalog: d.catalog.map((c) => (c.attributes?.work === "haul" ? { ...c, ...x } : c)) }));
  /** the removal waits as it is (no price), so the hauls alone move the sum */
  const twoHauls = () => { const h = before18([row("m1"), row("m2")], [100, 30]); expect(hauls(h).map((l) => l.unitPriceCents)).toEqual([1234, 1234]); return h; };
  it("two hauls of two measurements: one, and the sums before and after are said; again — nothing", () => {
    const h = twoHauls(), was = h.est().totalCents, others = sum(h.lines()) - 2468;
    const [said, ...more] = recountDraft(h.store, none);
    expect(more).toEqual([]);
    expect(said).toEqual({ estimateId: h.est().id, cents: { was, now: h.est().totalCents } });
    expect(hauls(h).map((l) => [l.quantity, l.unitPriceCents])).toEqual([["1", 1234]]);
    expect(sum(h.lines()) - 1234).toBe(others);
    expect(was - h.est().totalCents).toBe(1234);
    quiet(h);
  });
  it("…the item has no price now, or is gone: both stay with what they had, nothing is said; priced — one", () => {
    const gone = twoHauls(), it = haulItem(gone);
    gone.change((d) => ({ ...d, catalog: d.catalog.filter((c) => c.id !== it.id) }));
    const bare = twoHauls();
    haulPrice(bare, { priceCents: 0, placeholder: true });
    for (const h of [gone, bare]) {
      const was = h.est().totalCents;
      for (const r of recountDraft(h.store, none)) expect(r.cents!.now).toBe(r.cents!.was);
      expect(hauls(h).map((l) => l.unitPriceCents)).toEqual([1234, 1234]);
      expect(h.est().totalCents).toBe(was);
      quiet(h);
      // each is in the memory of its measurement: neither is taken for a deleted one
      expect(h.est().doc!.options[0]!.sections!.map((s) => ((s as { keys?: string[] }).keys ?? []).filter((k) => /work=haul/.test(k)).length)).toEqual([1, 1]);
    }
    haulPrice(bare, { priceCents: 5000, placeholder: false });
    expect(recountDraft(bare.store, none)).toHaveLength(1);
    expect(hauls(bare).map((l) => l.unitPriceCents)).toEqual([5000]);
    quiet(bare);
  });
  it("…a price typed into one — that one is left; into both — both stay, the sum does not move", () => {
    const one = twoHauls(), id = hauls(one)[1]!.id;
    onHaul(one, (l) => (l.id === id ? { ...l, unitPriceCents: 7700 } : l));
    recountDraft(one.store, none);
    expect(hauls(one).map((l) => [l.id, l.unitPriceCents])).toEqual([[id, 7700]]);
    quiet(one);
    const both = twoHauls();
    onHaul(both, (l) => ({ ...l, unitPriceCents: 7700 }));
    const was = both.est().totalCents;
    recountDraft(both.store, none);
    expect(hauls(both).map((l) => l.unitPriceCents)).toEqual([7700, 7700]);
    expect(both.est().totalCents).toBe(was);
    // each is of the count of now: no «the count changed» that a press can not answer
    for (const m of ["m1", "m2"]) expect(hauls(both).find((l) => l.source!.measurementId === m)!.source!.engineVersion).toBe(GUTTER_PARTS_VERSION);
    quiet(both);
  });
  it("…a cost nobody can judge: both wait for the item's history; read, and it is the list's — one; a person's — it is the one left", () => {
    const h = twoHauls(), it = haulItem(h), [a, b] = hauls(h);
    haulPrice(h, { costCents: 500 });
    onHaul(h, (l) => ({ ...l, unitCostCents: l.id === a!.id ? 300 : 310 }));
    expect(recountAsks(h.store.db)).toContain(it.id);
    recountDraft(h.store, none);
    expect(hauls(h).map((l) => [l.id, l.unitPriceCents, l.unitCostCents])).toEqual([[a!.id, 1234, 300], [b!.id, 1234, 310]]);
    quiet(h);
    const rows = (...costs: number[]) => ({ rows: costs.map((costCents, i) => ({ id: `r${i}`, itemId: it.id, costCents, source: "manual", at: "2026-12-01T00:00:00Z" })) as CostHistoryEntry[], read: () => true });
    const typed = make([], []);
    typed.change(() => h.store.db);
    recountDraft(h.store, none, rows(300, 310));
    expect(hauls(h).map((l) => l.unitCostCents)).toEqual([500]);
    recountDraft(typed.store, none, rows(300));
    expect(hauls(typed).map((l) => [l.id, l.unitCostCents])).toEqual([[b!.id, 310]]);
  });
  it("…an ordinary haul beside them: it is the line, and stays as it is; at $0 — takes the list's price; Good / Better each its own", () => {
    for (const cents of [5000, 0]) {
      const h = twoHauls();
      options(h, (o) => [{ ...o, lines: [...o.lines, { id: "own", name: "Take it away", group: "labor", quantity: "1", unit: "ea", unitPriceCents: cents, catalogItemId: haulItem(h).id } as unknown as CustomLine] }]);
      better(h);
      const [said] = recountDraft(h.store, none);
      expect(said!.cents ?? said!.others ?? cents === 0).toBeTruthy();
      expect(hauls(h).map((l) => [l.id, l.unitPriceCents])).toEqual([["own", cents || 1234]]);
      expect((h.est().doc!.options[1]!.lines as ModuleLine[]).filter((l) => work(l) === "haul" || l.id === "b-own").map((l) => [l.id, l.unitPriceCents])).toEqual([["b-own", cents || 1234]]);
      quiet(h, String(cents));
    }
  });
  it("…deleted by a person — it stays deleted", () => {
    const h = twoHauls();
    options(h, (o) => [{ ...o, lines: o.lines.filter((l) => work(l as ModuleLine) !== "haul") }]);
    recountDraft(h.store, none);
    expect(hauls(h)).toEqual([]);
    quiet(h);
  });
  it("any draft: a price of the haul is never lost or changed in silence, a second arrival writes nothing", () => {
    let seed = 5461;
    const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
    for (let i = 0; i < 120; i++) {
      const count = 1 + rnd(3), ms = Array.from({ length: count }, (_, k) => row(`m${k + 1}`));
      const h = before18(ms, ms.map(() => 20 + rnd(80)), ms.map(() => 1 + rnd(2)));
      const log = [`${count}`];
      if (!rnd(3)) { price(h, 45000); log.push("service priced"); }
      if (!rnd(3)) { onHaul(h, (l) => (rnd(2) ? { ...l, unitPriceCents: 7700 } : l)); log.push("typed"); }
      const aside = rnd(4);
      if (!rnd(3)) { options(h, (o) => [{ ...o, lines: [...o.lines, { id: "own", name: "Take it away", group: "labor", quantity: aside === 2 ? "0" : "1", unit: "ea", unitPriceCents: [0, 1234, 6600][rnd(3)], ...(aside === 1 ? { optional: true, selected: false } : {}), catalogItemId: haulItem(h).id } as unknown as CustomLine] }]); log.push(`own ${aside}`); }
      // a line of the module a person switched off
      let left = h.lines().filter((l) => work(l) === "haul").length;
      if (!rnd(2)) onHaul(h, (l) => { if (left < 2 || rnd(2)) return l; left--; return (rnd(2) ? { ...l, quantity: "0" } : { ...l, optional: true, selected: false }) as ModuleLine; });
      const paid = (ls: ModuleLine[]) => ls.filter((l) => l.unitPriceCents > 0 && Number(l.quantity) > 0 && !((l as unknown as CustomLine).optional && !(l as unknown as CustomLine).selected));
      const offs = hauls(h).filter((l) => l.id !== "own" && !paid([l]).length && l.unitPriceCents > 0).map((l) => l.id);
      if (offs.length) log.push(`off ${offs.length}`);
      const kind = rnd(4), out0 = (aside === 1 || aside === 2) && log.some((x) => x.startsWith("own"));
      if (kind === 0) haulPrice(h, { priceCents: 0, placeholder: true });
      if (kind === 1) haulPrice(h, { priceCents: 5000 });
      log.push(`item ${kind}`);
      const before = hauls(h), was = h.est().totalCents, hand = before.filter((l) => l.unitPriceCents === 7700).length;
      const out = recountDraft(h.store, none), after = hauls(h), what = log.join("; ");
      expect(after.length, what).toBeGreaterThan(0);
      expect(after.length, what).toBeLessThanOrEqual(before.length);
      expect(after.filter((l) => l.unitPriceCents === 7700).length, what).toBe(hand);
      if (before.some((l) => l.unitPriceCents > 0)) expect(Math.max(...after.map((l) => l.unitPriceCents)), what).toBeGreaterThan(0);
      if (kind !== 0 && hand < 2 && !(hand && before.some((l) => l.id === "own"))) expect(after.length, what).toBe((out0 ? 2 : 1) + offs.length);
      if (paid(before).length) expect(paid(after).length, what).toBeGreaterThan(0);
      expect(after.filter((l) => offs.includes(l.id)).length, what).toBe(offs.length);
      // the paid one is not taken out for a line that is not in the sum
      if (out0) expect(paid(after).some((l) => l.id !== "own"), what).toBe(true);
      if (h.est().totalCents !== was && out[0]?.cents) expect(out[0].cents, what).toEqual({ was, now: h.est().totalCents });
      if (h.est().totalCents !== was) expect(out, what).toHaveLength(1);
      quiet(h, what);
    }
  }, 60000);
  it("nothing to save — nothing to the queue: 4 arrivals at a draft counted otherwise whose document stays the same — 0 operations (Б)", () => {
    const h = before18([row("m1"), row("m2")], [100, 30]);
    const seen: string[] = [];
    const store = { ...h.store, get db() { return h.store.db; }, moduleOp: ((k, c) => (seen.push(c.kind), h.store.moduleOp(k, c))) as EstimateStore["moduleOp"], saveEstimate: ((x) => (seen.push("save"), h.store.saveEstimate(x))) as EstimateStore["saveEstimate"] };
    expect(recountDraft(store, none)).toHaveLength(1);
    // the revision of each measurement goes before the estimate that is counted from it
    expect(seen).toEqual(["revision.add", "revision.add", "save"]);
    h.saves.length = h.ops.length = 0;
    expect(engineChangedFor(h.est(), "m1", undefined, h.store.db)).toBe(true);
    for (let i = 0; i < 4; i++) recountDraft(h.store, none);
    expect([h.ops, h.saves]).toEqual([[], []]);
  });
});

// #5457 on top of #5461: a draft written under the names of before meets the version with the new ones
describe("a draft under the parts' names of before", () => {
  /** every line as an older build named it; the first one — renamed by a person */
  const oldNames = (h: ReturnType<typeof make>, mine: string) => h.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l, i) => {
    const s = (l as ModuleLine).source!;
    return { ...l, name: i ? `Old ${l.name}` : mine, source: { ...s, name: `Old ${s.name}` } } as CustomLine;
  }) })) } as EstimateDoc }));

  it("nothing else changed — opening writes nothing, whatever the names are", () => {
    const h = make([row("m1")], [40]);
    oldNames(h, "My gutter");
    const was = JSON.stringify(h.est().doc);
    expect(recountDraft(h.store, none)).toEqual([]);
    expect(h.saves.length + h.ops.length).toBe(0);
    expect(JSON.stringify(h.est().doc)).toBe(was);
  });

  it("an older rule: counted once, a typed name stays, the sums are those of the same draft under the names of now, the second time — nothing", () => {
    const h = make([row("m1")], [40]);
    const right = h.est().totalCents;
    h.age();
    oldNames(h, "My gutter");
    const [first] = h.lines();
    expect(recountDraft(h.store, none)).toHaveLength(1);
    expect(h.lines().find((l) => l.id === first!.id)!.name).toBe("My gutter");
    expect(h.lines().filter((l) => l.id !== first!.id).every((l) => !l.name.startsWith("Old "))).toBe(true);
    // the typed line keeps its quantity too — as a line a person touched; the rest is counted as new
    const same = make([row("m1")], [40]);
    same.age();
    same.edit((e) => ({ ...e, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: o.lines.map((l, i) => (i ? l : { ...l, name: "My gutter" })) })) } }));
    recountDraft(same.store, none);
    expect(h.est().totalCents).toBe(same.est().totalCents);
    expect(Math.abs(h.est().totalCents - right)).toBeLessThanOrEqual(first!.unitPriceCents);
    expect(recountDraft(h.store, none)).toEqual([]);
    expect(h.saves).toHaveLength(1);
  });

  it("#5571: a draft's own screen at rest is no open editor; something typed on it, or another editor — is", () => {
    let rest = true;
    const off = draftRests(() => rest), close = markEditorOpen();
    expect(isEditorOpen()).toBe(false);
    rest = false;
    expect(isEditorOpen()).toBe(true);
    rest = true;
    const other = markEditorOpen();
    expect(isEditorOpen()).toBe(true);
    other();
    close();
    expect(isEditorOpen()).toBe(false);
    off();
  });
});
