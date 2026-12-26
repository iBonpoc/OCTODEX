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
import { DEFAULT_HANGER_KITS, GUTTER_PARTS_VERSION, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { DB, Estimate, EstimateDoc } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { markUndo, NO_UNDO } from "../src/data/undo";
import { autoKey, autoRefused, rejectedOf } from "../src/data/outboxRejected";
import { catalogUnitCost, catalogUnitPrice, summarize } from "../src/features/estimateDoc";
import { applyPatch } from "../src/features/estimateRows";
import { isEditorOpen, markEditorOpen, onDraftsWritten } from "../src/features/estimateDraft";
import { holdRecount, isRecountHeld, onRecountFree } from "../src/features/recountHold";
import { editedEstimates, mayRecount, recountHere, recountSaid } from "../src/features/recountRule";
import { tFor } from "../src/i18n/translate";
import gutters from "../src/modules/gutters/module";
import { withHangerStep } from "../src/modules/gutters/settings";
import { toElements, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { engineChangedFor, ofMeasurement, rulesMark, stalePriceCount } from "../src/modules/gutters/estimateLink";
import type { ModuleLine } from "../src/modules/gutters/estimate";
import { laborRows, materialRows, missingItems } from "../src/modules/gutters/prices";
import { recountDraft } from "../src/modules/gutters/recount";
import { estimateFromDrawing, type EstimateStore } from "../src/modules/gutters/view/estimateInput";
import { registerModule, type ModuleEstimateStore } from "../src/modules/registry";

registerModule(gutters);

const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
const list = () => missingItems("11111111-1111-4111-8111-111111111111", [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: 1234, ...(it.kind === "material" ? { costCents: 1234, vendorTaxBps: 0, markupBps: 0 } : {}) }));
const seed = makeSeed();
const P = seed.properties[0]!;
const row = (id: string, x: Partial<MeasurementRow> = {}): MeasurementRow => ({ id, label: null, status: "ready", propertyId: P.id, leadId: null, ...x });
const drawn = (mid: string, ft: number) =>
  toElements(fromElements([
    { id: `${mid}-r`, measurementId: mid, kind: "run", geom: { a: [0, 0], b: [ft * 12, 0] }, attrs: { story: 1 } },
    { id: `${mid}-d`, measurementId: mid, kind: "downspout", geom: { runId: `${mid}-r`, atIn: 60 }, attrs: {} },
  ] as never) as never, mid);
type Saved = Parameters<ModuleEstimateStore["saveEstimate"]>[0];
/** a store that applies what it is told; `saves` and `ops` — what would go to the queue */
const make = (ms: MeasurementRow[], fts: number[], settings: object = {}) => {
  let db = {
    ...seed, estimates: [], catalog: list(),
    company: { ...seed.company!, modules: { gutters: { enabled: true, plan: "paid", paidUntil: "2099-01-01T00:00:00Z", trialEndsAt: "2099-01-01T00:00:00Z", settings, rowVersion: 1 } } },
    moduleData: { gutters: { measurements: ms, elements: ms.flatMap((m, i) => drawn(m.id, fts[i]!)) } },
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
  for (const m of ms) estimateFromDrawing(store, m, db.moduleData!.gutters ? (db.moduleData!.gutters as { elements: never[] }).elements.filter((e: { measurementId: string }) => e.measurementId === m.id) : []);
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
    const { line } = applyPatch(l as CustomLine, { unitCostCents: 55 });
    expect((line as ModuleLine).source!.listed).toBeUndefined();
    expect(line.unitCostCents).toBe(55);
    expect((applyPatch(l as CustomLine, { quantity: "3" }).line as ModuleLine).source!.listed).toBe(true);
  });
  it("a new rule, a new price and the button: the typed cost stays, the others follow the list", () => {
    for (const how of ["rule", "price", "both", "button"] as const) {
      const h = make([row("m1")], [40]);
      const [a, b] = h.lines().filter((l) => l.group === "material" && !l.source!.key.includes("ds_strap_made"));
      set(h, (l) => (l.id === a!.id ? applyPatch(l as CustomLine, { unitCostCents: 55 }).line : (l as CustomLine)));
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
  it("a line of an older build (no mark): the sum the item cost before, by the history on the phone — the list's; no history, another sum — the person's; none — filled", () => {
    for (const [cost, history, want] of [[1234, true, 2000], [1234, false, 1234], [777, true, 777], [undefined, false, 2000]] as const) {
      const h = make([row("m1")], [40]);
      const a = h.lines().find((l) => l.group === "material" && !l.source!.key.includes("ds_strap_made"))!;
      set(h, (l) => {
        const { listed: _l, ...source } = l.source!;
        const { unitCostCents: _c, ...rest } = l;
        return { ...rest, ...(cost === undefined ? {} : { unitCostCents: cost }), source } as CustomLine;
      });
      dearer(h);
      if (history) h.change((d) => ({ ...d, costHistory: [{ id: "h", itemId: a.catalogItemId!, costCents: 1234, vendorTaxBps: 0, source: "manual", at: "2026-12-01T00:00:00Z" }] }));
      recountDraft(h.store, none);
      expect(lineCost(h, a.id), JSON.stringify([cost, history])).toBe(want);
    }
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
