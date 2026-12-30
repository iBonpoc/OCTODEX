/**
 * #5457 (the founder 26.12: «в смете всегда ОДНА строка», «не может быть 1, 2, 3, 4 этаж… одну позицию»): «Old gutter system removal» is one line of an option
 * of the estimate, 1 ea of no storey — whichever of its measurements is counted again, deleted or takes nothing off any more; deleted by hand, it stays
 * deleted. A draft of version 18 (by the storey) keeps its line and its price. The names below are the rows of «этап 0» of the issue.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, GUTTER_PARTS_VERSION, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, Estimate, EstimateDoc } from "../src/data/types";
import { newDoc, summarize } from "../src/features/estimateDoc";
import { tFor } from "../src/i18n/translate";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { linesFromParts, type LineSource, type ModuleLine } from "../src/modules/gutters/estimate";
import { detachDoc, docWithLines, engineChangedFor, estimateOfMeasurement, sectionIdOf } from "../src/modules/gutters/estimateLink";
import { estimateRules } from "../src/modules/gutters/estimateVersion";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { partName } from "../src/modules/gutters/prices";
import { rulesOfVersion } from "../src/modules/gutters/settings";

const item = (id: string, priceCents: number, attributes: Record<string, string>): CatalogItem => ({ id, companyId: "c", kind: "labor", name: attributes.story ? `Old gutter system removal · ${["1st", "2nd", "3rd"][Number(attributes.story) - 1]} story` : `Item ${id}`, unit: "ea", priceCents, ...(priceCents ? {} : { placeholder: true }), attributes }) as CatalogItem;
const foot = { ...item("foot", 300, { work: "tearoff" }), unit: "ft" }, guardFt = { ...item("guardFt", 100, { work: "guard_remove" }), unit: "ft" };
/** the company's list as version 18 left it: an item a storey, each with its price */
const byStorey = [foot, guardFt, ...[1, 2, 3].map((s) => item(`svc${s}`, s * 10000, { work: "system_removal", story: String(s) }))];
/** …and with the position of no storey there is now: its price not said yet, or the company's own single one */
const bare = [...byStorey, { ...item("svc", 0, { work: "system_removal" }), name: "Old gutter system removal" }];
const priced = [...byStorey, { ...item("svc", 45000, { work: "system_removal" }), name: "Old gutter system removal" }];
const name = (p: PartQty) => partName(tFor("en"), p, "ftin");
let n = 0;
type O = { v?: string; cat?: CatalogItem[]; over?: object };
/** a measurement's lines: gutters on these storeys, the old ones come off on `off` */
const linesOf = (m: string, off: number[], { v = GUTTER_PARTS_VERSION, cat = byStorey, over = {} }: O = {}) => {
  const runs: Drawing["runs"] = [1, ...off].map((story, i) => ({ id: `${m}${i}`, a: [0, i * 600], b: [240, i * 600], lengthIn: 240, attrs: { ...DEFAULT_RUN_ATTRS, story, tearOff: i > 0, ...(i ? { install: false as const } : {}) } }));
  return linesFromParts(computeGutterParts(toMeasurement({ runs, downspouts: [] }), { ...rulesOfVersion({}, v), ...over }).parts, cat, name, () => `l${++n}`, `rev-${m}`, m, "2026-12-26T00:00:00Z", v);
};
const put = (doc: EstimateDoc | undefined, m: string, off: number[], o: O = {}) => docWithLines(doc, linesOf(m, off, o), m, () => newDoc(), o.cat ?? byStorey, `Gutters ${m}`, undefined, undefined, { name: () => "Old gutter system removal" });
const isOff = (l: { source?: unknown }) => /work=system_removal/.test((l.source as LineSource | undefined)?.key ?? "");
type Line = EstimateDoc["options"][number]["lines"][number];
const src = (l: Line) => l.source as unknown as LineSource | undefined;
const offOf = (doc: EstimateDoc, o = 0) => doc.options[o]!.lines.filter(isOff) as (ModuleLine & { source: LineSource; sectionId?: string })[];
const KEY = "ea|work=system_removal";
/** [measurement, quantity, price] of the removal lines — each of them of no storey */
const said = (doc: EstimateDoc, o = 0) => offOf(doc, o).filter((l) => !l.source.gone).map((l) => {
  expect(l.source.key).toBe(KEY);
  expect(l.name).not.toMatch(/\bst\b|stor(e?)y|этаж|piso|\d/i);
  return [l.source.measurementId, l.quantity, l.unitPriceCents];
});
const edit = (doc: EstimateDoc, f: (l: Line) => Line | null): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.flatMap((l) => f(l) ?? []) })) });
const type = (d: EstimateDoc, unitPriceCents: number) => edit(d, (l) => (isOff(l) ? { ...l, unitPriceCents } : l));
const est = (doc: EstimateDoc, status = "draft") => ({ id: "e", status, doc }) as unknown as Estimate;
const total = (d: EstimateDoc) => summarize(d).totalCents;
const dbOf = (doc: EstimateDoc, ms: Record<string, number[]>, status = "draft", cat = byStorey) => ({
  estimates: [est(doc, status)], catalog: cat,
  moduleData: { gutters: { measurements: Object.keys(ms).map((id) => ({ id, status: "ready" })), elements: Object.entries(ms).flatMap(([m, off]) => [1, ...off].map((story, i) => ({ id: `${m}${i}`, measurementId: m, kind: "run", geom: { a: [0, i * 600], b: [240, i * 600] }, attrs: { story, ...(i ? { install: false, tearOff: true } : {}) } }))) } },
}) as never;
const told = (doc: EstimateDoc, ms: Record<string, number[]>, m: string, cat = byStorey) => engineChangedFor(est(doc), m, GUTTER_PARTS_VERSION, dbOf(doc, ms, "draft", cat));

describe("unit:gutterRemovalOne5457 — a new draft", () => {
  it("one line, 1 ea, of no storey, with no price — whatever storeys, however many of them have a price in the list", () => {
    for (const off of [[1], [2], [3, 1]]) for (const cat of [byStorey, bare]) {
      const doc = put(undefined, "house", off, { cat }), [l] = offOf(doc);
      expect(said(doc), String(off)).toEqual([["house", "1", 0]]);
      expect(l).toMatchObject({ name: "Old gutter system removal", source: { noPrice: true, priceCents: 0 } });
      expect(l!.catalogItemId).toBe(cat === bare ? "svc" : undefined);
      expect(l!.source.key).not.toContain("story");
    }
  });
  it("the company's own single price — that one", () => {
    const doc = put(undefined, "house", [2], { cat: priced });
    expect(said(doc)).toEqual([["house", "1", 45000]]);
    expect(offOf(doc)[0]).toMatchObject({ catalogItemId: "svc", name: "Old gutter system removal" });
  });
  it("a price typed into it stays, at every update, whatever storey is drawn since; the single price said later is not put over it", () => {
    const doc = type(put(undefined, "house", [1]), 77700), id = offOf(doc)[0]!.id;
    for (const off of [[2], [1, 3], [1]]) for (const cat of [byStorey, bare, priced]) {
      const now = put(put(doc, "house", off, { cat }), "house", off, { cat });
      expect(said(now)).toEqual([["house", "1", 77700]]);
      expect(offOf(now)[0]!.id).toBe(id);
    }
    expect(said(put(put(undefined, "house", [1]), "house", [1], { cat: priced }))).toEqual([["house", "1", 45000]]);
  });
});

/** a house (1st storey) and a wing (2nd) as version 18 wrote them: one line, the wing's, with what the house takes off kept in it */
const two18 = (): EstimateDoc => {
  const [h, w] = [put(undefined, "house", [1], { v: "18" }), put(undefined, "wing", [2], { v: "18" })].map((d) => d.options[0]!) as [EstimateDoc["options"][number], EstimateDoc["options"][number]];
  const job = (s: number, o: typeof h) => ({ s, n: (o.lines.find(isOff)!.source as unknown as LineSource).name });
  const removal = { house: job(1, h), wing: job(2, w) }, haul = (l: Line) => /work=haul/.test(src(l)?.key ?? "");
  const off = (o: typeof h, m: "house" | "wing") => (o.sections ?? []).map((x) => ({ ...x, off: removal[m] })) as typeof o.sections & object;
  return { ...newDoc(), options: [{ ...h, sections: [...off(h, "house"), ...off(w, "wing")], lines: [...h.lines.filter((l) => !isOff(l)), ...w.lines.filter((l) => !haul(l)).map((l) => (isOff(l) ? { ...l, source: { ...src(l)!, removal } as never } : l))] }] };
};

describe("unit:gutterRemovalOne5457 — a draft of version 18 (by the storey)", () => {
  const v18 = { v: "18" };
  const old = put(undefined, "house", [2], v18);
  it("is by the storey, as it was sent", () => expect(offOf(old).map((l) => [l.source.key, l.name, l.unitPriceCents, l.catalogItemId])).toEqual([["ea|story=2|work=system_removal", "Old gutter system removal · 2nd story", 20000, "svc2"]]));
  it("a line with a price (the storey's of the list, or typed): the same line, the price, the cost and the sum stay; the storey goes; again — nothing", () => {
    for (const doc of [old, type(old, 77700)]) for (const cat of [byStorey, bare, priced]) for (const off of [[2], [3]]) {
      const cost = edit(doc, (l) => (isOff(l) ? { ...l, unitCostCents: 5000 } as Line : l)), price = offOf(doc)[0]!.unitPriceCents;
      let now = put(cost, "house", off, { cat });
      expect(said(now)).toEqual([["house", "1", price]]);
      expect(offOf(now)[0]).toMatchObject({ id: offOf(old)[0]!.id, name: "Old gutter system removal", unitCostCents: 5000 });
      expect(offOf(now)[0]!.catalogItemId).toBe(cat === byStorey ? undefined : "svc");
      expect(total(now)).toBe(total(cost));
      expect(told(now, { house: off }, "house", cat)).toBe(false);
      for (let i = 0; i < 2; i++) now = put(now, "house", off, { cat });
      expect(said(now)).toEqual([["house", "1", price]]);
    }
  });
  it("a name the person typed stays", () => {
    const mine = edit(old, (l) => (isOff(l) ? { ...l, name: "Take it all down, 2 stories" } : l));
    expect(offOf(put(mine, "house", [2])).map((l) => [l.source.key, l.name, l.unitPriceCents])).toEqual([[KEY, "Take it all down, 2 stories", 20000]]);
  });
  it("a line with no price: no price still — or the company's own single one", () => {
    const none = byStorey.map((c) => (/^svc/.test(c.id) ? { ...c, priceCents: 0, placeholder: true } : c)) as CatalogItem[];
    const doc = put(undefined, "house", [2], { v: "18", cat: none });
    expect(offOf(doc).map((l) => l.unitPriceCents)).toEqual([0]);
    expect(said(put(doc, "house", [2]))).toEqual([["house", "1", 0]]);
    expect(offOf(put(doc, "house", [2]))[0]!.source.noPrice).toBe(true);
    expect(said(put(doc, "house", [2], { cat: priced }))).toEqual([["house", "1", 45000]]);
    expect(offOf(put(doc, "house", [2]))[0]!.id).toBe(offOf(doc)[0]!.id);
  });
  it("two measurements on different storeys: one line, where it stands, with its price — whichever is counted first", () => {
    const two = two18();
    expect(offOf(two).map((l) => [l.source.measurementId, l.source.key, l.unitPriceCents])).toEqual([["wing", "ea|story=2|work=system_removal", 20000]]);
    for (const order of [["house", "wing"], ["wing", "house"]]) {
      let now = two;
      for (const m of [...order, ...order]) {
        now = put(now, m, [m === "house" ? 1 : 2]);
        expect(said(now), `${order} ${m}`).toEqual([["wing", "1", 20000]]);
        expect(total(now)).toBe(total(two));
      }
      for (const m of order) expect(told(now, { house: [1], wing: [2] }, m)).toBe(false);
    }
  });
  it("a measurement deleted: the other's, with the same price and no storey; the last one — an ordinary line, no storey in its name", () => {
    const two = two18();
    const left = detachDoc(two, "wing", byStorey);
    expect(said(left)).toEqual([["house", "1", 20000]]);
    expect(total(two) - total(left)).toBe(0);
    for (const doc of [old, put(old, "house", [2])]) {
      const last = detachDoc(doc, "house", byStorey);
      expect(offOf(last)).toEqual([]);
      expect(last.options[0]!.lines.filter((l) => l.name === "Old gutter system removal").map((l) => l.unitPriceCents)).toEqual([20000]);
    }
  });
  it("deleted by a person under its storey — it does not come back as the line of no storey", () => {
    let doc = edit(put(old, "wing", [1], v18), (l) => (isOff(l) ? null : l));
    for (const [m, off] of [["house", [2]], ["wing", [1]], ["house", [3]], ["wing", []], ["wing", [2]]] as const) expect(offOf((doc = put(doc, m, [...off], { cat: priced }))), m).toEqual([]);
  });
  it("sent and signed: counted by the rules they were written with, nothing to update; a draft of now — by the ones of now", () => {
    for (const status of ["sent", "approved"]) {
      expect(estimateRules(dbOf(old, { house: [2] }, status), "house"), status).toMatchObject({ removalByStory: true });
      expect(engineChangedFor(est(old, status), "house", GUTTER_PARTS_VERSION, dbOf(old, { house: [2] }, status)), status).toBe(false);
    }
    expect(linesOf("house", [2], v18).filter(isOff).map((l) => [l.source!.key, l.unitPriceCents])).toEqual([["ea|story=2|work=system_removal", 20000]]);
    expect(told(old, { house: [2] }, "house")).toBe(true);
  });
  /** a line of version 18 of this measurement, as a second one in the option */
  const second = (d: EstimateDoc, m: string, storey: number, over: object = {}) => {
    const { removal: _r, ...source } = offOf(d)[0]!.source as LineSource & { removal?: unknown }, name = `Old gutter system removal\u00a0· ${["1st", "2nd"][storey - 1]} story`;
    return { ...offOf(d)[0]!, id: `old-${m}`, sectionId: sectionIdOf(m), name, unitPriceCents: storey * 10000, ...over, source: { ...source, name, measurementId: m, key: `ea|story=${storey}|work=system_removal`, priceCents: storey * 10000 } } as unknown as Line;
  };
  const withLines = (d: EstimateDoc, ls: Line[]): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: [...o.lines.filter((l) => !isOff(l)), ...ls] })) });
  it("two untouched lines, $100 and $200: a press leaves the dearer, whatever their order and whichever measurement is pressed; a typed one of the two — the typed", () => {
    const two = two18();
    for (const cat of [byStorey, bare, priced]) for (const m of ["house", "wing"]) for (const turned of [false, true]) {
      const ls = [second(two, "house", 1), second(two, "wing", 2)], say = `${m} ${turned}`;
      const doc = put(withLines(two, turned ? ls.reverse() : ls), m, [m === "house" ? 1 : 2], { cat });
      expect(said(doc).map((x) => x[2]), say).toEqual([20000]);
      const typed = [second(two, "house", 1, { unitPriceCents: 5000 }), second(two, "wing", 2)];
      expect(said(put(withLines(two, turned ? typed.reverse() : typed), m, [m === "house" ? 1 : 2], { cat })).map((x) => x[2]), say).toEqual([5000]);
    }
  });
  it("nobody touched it, and the drawing takes nothing off any more: it goes, as any untouched line; a price typed since — it is kept «not in the measurement»", () => {
    for (const cat of [byStorey, bare, priced]) {
      const now = put(old, "house", [2], { cat });
      expect(offOf(put(now, "house", [], { cat }))).toEqual([]);
      expect(offOf(put(old, "house", [], { cat }))).toEqual([]);
      expect(offOf(put(type(now, 33300), "house", [], { cat })).map((l) => [l.source.gone, l.unitPriceCents])).toEqual([[true, 33300]]);
    }
  });
  it("a copy the person made of the line: its price stays, no storey in its name either", () => {
    const copied = withLines(old, [second(old, "house", 2), second(old, "house", 2, { id: "copy" }), second(old, "house", 2, { id: "copy2", name: "Shed, 2nd story", unitPriceCents: 7000 })]);
    let now = copied;
    for (let i = 0; i < 2; i++) {
      now = put(now, "house", [2], { cat: priced });
      expect(offOf(now).map((l) => [l.id, l.source.key, l.unitPriceCents])).toEqual([["old-house", KEY, 20000], ["copy", KEY, 20000], ["copy2", KEY, 7000]]);
      expect(offOf(now).slice(0, 2).map((l) => l.name)).toEqual(["Old gutter system removal", "Old gutter system removal"]);
      expect(offOf(now)[2]!.name).toBe("Shed, 2nd story"); // the person's own words
      expect(total(now)).toBe(total(copied));
    }
  });
  it("an older app counted it by the storey again: the line of no storey once more, and the price stays", () => {
    const now = type(put(old, "house", [2]), 77700);
    const back = put(now, "house", [3], v18);
    const again = put(back, "house", [3]);
    expect(said(again)).toEqual([["house", "1", 77700]]);
    expect(offOf(again)[0]!.id).toBe(offOf(old)[0]!.id);
  });
  it("what it keeps of the others is in the shape an older app reads", () => {
    const [l] = offOf(put(put(old, "wing", [1]), "house", [2]));
    expect(Object.values((l!.source as unknown as { removal: object }).removal)).toEqual([{ s: 1, n: expect.any(String) }, { s: 1, n: expect.any(String) }]);
  });
});

describe("unit:gutterRemovalOne5457 — several measurements", () => {
  const p = { cat: priced };
  const house = put(undefined, "house", [1], p);
  it("one line, where it stands first, whatever the storeys and the order; counted again — never a second one", () => {
    let doc = house;
    for (const [m, off] of [["wing", [2]], ["house", [1]], ["house", [3]], ["wing", [1]], ["wing", [3]]] as const) {
      doc = put(doc, m, [...off], p);
      expect(said(doc), m).toEqual([["house", "1", 45000]]);
      expect(offOf(doc)[0]!.sectionId).toBe(sectionIdOf("house"));
    }
  });
  it("one of them takes nothing off any more, or is deleted — the other's; neither — no line; drawn again — back", () => {
    const two = put(house, "wing", [3], p);
    const none = put(two, "house", [], p);
    expect(said(none)).toEqual([["wing", "1", 45000]]);
    expect(offOf(none)[0]).toMatchObject({ sectionId: sectionIdOf("wing"), source: { revisionId: "rev-wing" } });
    expect(said(put(two, "wing", [], p))).toEqual([["house", "1", 45000]]);
    expect(offOf(put(none, "wing", [], p))).toEqual([]);
    expect(said(put(put(none, "wing", [], p), "house", [2], p))).toEqual([["house", "1", 45000]]);
    expect(said(detachDoc(two, "house", priced))).toEqual([["wing", "1", 45000]]);
    expect(said(detachDoc(two, "wing", priced))).toEqual([["house", "1", 45000]]);
    const three = put(two, "shed", [2], p);
    expect(said(put(put(three, "house", [], p), "shed", [], p))).toEqual([["wing", "1", 45000]]);
  });
  it("the typed price goes with the line to another measurement and back", () => {
    const two = type(put(house, "wing", [2], p), 77700);
    expect(said(put(two, "house", [], p))).toEqual([["wing", "1", 77700]]);
    expect(said(detachDoc(two, "house", priced))).toEqual([["wing", "1", 77700]]);
    expect(said(put(two, "wing", [3], p))).toEqual([["house", "1", 77700]]);
  });
  it("no removal in the drawing — the typed line is kept «not in the measurement»; drawn again it is that line", () => {
    const kept = put(type(put(undefined, "house", [1]), 77700), "house", []);
    expect(offOf(kept).map((l) => [l.source.gone, l.unitPriceCents])).toEqual([[true, 77700]]);
    const back = put(kept, "house", [2]);
    expect(said(back)).toEqual([["house", "1", 77700]]);
    expect(offOf(back)).toHaveLength(1);
  });
  it("deleted by hand — it comes back from no measurement, on no storey", () => {
    for (const base of [put(house, "wing", [2], p), put(put(undefined, "wing", [2], p), "house", [1], p), put(put(house, "wing", [2], p), "wing", [], p)]) {
      let doc = edit(base, (l) => (isOff(l) ? null : l));
      for (const [m, off] of [["house", [1]], ["wing", [2]], ["house", [3]], ["wing", [1]], ["house", []], ["house", [2]]] as const) expect(offOf((doc = put(doc, m, [...off], p))), m).toEqual([]);
    }
  });
  it("Good / Better: each option has its own; an option without the measurement is left alone", () => {
    const two = put(house, "wing", [2], p), o = two.options[0]!;
    const copy = { ...two, options: [o, { ...o, id: "o2", lines: o.lines.map((l) => ({ ...l, id: `b-${l.id}` })) }, { ...o, id: "o3", lines: [], sections: [] }] } as EstimateDoc;
    const now = put(copy, "house", [3], p);
    expect([said(now, 0), said(now, 1), said(now, 2)]).toEqual([[["house", "1", 45000]], [["house", "1", 45000]], []]);
    const cut = { ...now, options: now.options.map((x, i) => (i ? x : { ...x, lines: x.lines.filter((l) => !isOff(l)) })) };
    const again = put(put(cut, "wing", [2], p), "house", [], p);
    expect([said(again, 0), said(again, 1)]).toEqual([[], [["wing", "1", 45000]]]);
  });
  it("a measurement whose removal stands in the other's line is not behind; its estimate is still its own", () => {
    const only = docWithLines(house, linesOf("wing", [1], { ...p, over: { haulLine: false } }).filter(isOff), "wing", () => newDoc(), priced, "Gutters wing");
    expect(said(only)).toEqual([["house", "1", 45000]]);
    expect(estimateOfMeasurement({ estimates: [est(only)] }, "wing")?.id).toBe("e");
    expect(estimateOfMeasurement({ estimates: [est(put(house, "wing", [2], p))] }, "house")?.id).toBe("e");
  });
});

/* ---------- an ordinary line of the service: the starter «Замена», the price list, a measurement deleted since ---------- */
const plain = (over: Partial<Line> = {}): Line => ({ id: "own", name: "Old gutter system removal", quantity: "1", unit: "ea", group: "labor", unitPriceCents: 10000, catalogItemId: "svc1", ...over }) as Line;
const withPlain = (...ls: Line[]): EstimateDoc => ({ ...newDoc(), options: newDoc().options.map((o) => ({ ...o, lines: ls })) });
const isPlain = (l: Line) => src(l)?.module === undefined && (l.id === "own" || /^svc/.test(l.catalogItemId ?? "") || /^Old gutter system removal/.test(l.name));
/** every line of the service in the option, whoever wrote it: [price, id] */
const service = (d: EstimateDoc, o = 0) => d.options[o]!.lines.filter((l) => (isOff(l) && !src(l)!.gone) || isPlain(l)).map((l) => [l.unitPriceCents, l.id]);

describe("unit:gutterRemovalOne5457 — a person's own line of the service is that service", () => {
  it("with a price — left as it is, of whatever storey its item is; no second one, nothing to update", () => {
    for (const own of [plain(), plain({ catalogItemId: "svc3", unitPriceCents: 30000 }), plain({ catalogItemId: "svc", unitPriceCents: 5000, name: "Mine" }), plain({ catalogItemId: undefined, unitPriceCents: 700, name: "Демонтаж старой системы" })]) {
      let doc = withPlain(own);
      for (const [m, off] of [["house", [2]], ["wing", [3]], ["house", [1]]] as const) doc = put(doc, m, [...off], { cat: priced });
      expect(doc.options[0]!.lines.filter(isPlain)).toEqual([own]);
      expect(offOf(doc)).toEqual([]);
      expect(told(doc, { house: [1], wing: [3] }, "house", priced)).toBe(false);
    }
  });
  it("with none — it becomes the module's line, in its place: no price, or the company's single one; what the person typed in it stays", () => {
    for (const cat of [bare, priced]) for (const own of [plain({ unitPriceCents: 0 }), plain({ unitPriceCents: 0, catalogItemId: undefined, name: "Retiro del sistema de canaletas viejo" })]) {
      let doc = withPlain(own, plain({ id: "x", name: "Other", catalogItemId: "y" }));
      for (let i = 0; i < 3; i++) expect(service((doc = put(doc, "house", [2], { cat })))).toEqual([[cat === priced ? 45000 : 0, "own"]]);
      expect(doc.options[0]!.lines[0]!.id).toBe("own");
      expect(told(doc, { house: [2] }, "house", cat)).toBe(false);
    }
    const doc = put(withPlain(plain({ unitPriceCents: 0, name: "Take it all down", quantity: "2", optional: true, selected: true } as Partial<Line>)), "house", [3], { cat: priced });
    expect(offOf(doc)[0]).toMatchObject({ id: "own", unitPriceCents: 45000, name: "Take it all down", quantity: "2", optional: true, catalogItemId: "svc" });
  });
  it("an item merged into the service's is that service", () => {
    const old = item("svcOld", 10000, { work: "tear", mergedInto: "svc1" });
    const doc = put(withPlain(plain({ catalogItemId: "svcOld" })), "house", [2], { cat: [...priced, old] });
    expect(service(doc)).toEqual([[10000, "own"]]);
  });
  it("the last measurement deleted, a new one drawn: its line is that service", () => {
    const left = detachDoc(type(put(undefined, "house", [1]), 77700), "house", byStorey);
    expect(service(put(left, "new", [2], { cat: priced })).map((x) => x[0])).toEqual([77700]);
    const none = detachDoc(put(undefined, "house", [1], { cat: bare }), "house", bare);
    const doc = put(none, "new", [2], { cat: priced });
    expect(service(doc).map((x) => x[0])).toEqual([45000]);
    expect(offOf(doc)[0]!.sectionId).toBe(sectionIdOf("new"));
  });
});

describe("unit:gutterRemovalOne5457 — a draft with lines of version 17", () => {
  const p = { cat: priced };
  const isFoot = (l: Line) => /work=(tearoff|guard_remove)/.test(src(l)?.key ?? "");
  const feet = (d: EstimateDoc) => d.options[0]!.lines.filter(isFoot);
  const old = put(undefined, "house", [2], { v: "17", cat: priced });
  it("the other measurement's service takes the untouched works by the foot in", () => {
    expect(feet(old).map((l) => [l.quantity, l.unitPriceCents])).toEqual([["20", 300]]);
    const doc = put(old, "wing", [1], p);
    expect(feet(doc)).toEqual([]);
    expect(said(doc)).toHaveLength(1);
    expect(said(doc)[0]!.slice(1)).toEqual(["1", 45000]);
    expect(said(put(doc, "wing", [], p))).toEqual([["house", "1", 45000]]);
    // the other takes nothing off: nothing is written, the works stay
    expect(feet(put(old, "wing", [], p))).toEqual(feet(old));
  });
  it("a price typed into a work by the foot: no service beside it from either measurement, «the count changed» stays; the person takes it out — then it is written", () => {
    const typed = edit(old, (l) => (isFoot(l) ? { ...l, unitPriceCents: 500 } : l));
    for (const doc of [put(typed, "wing", [1], p), put(typed, "house", [2], p), put(put(typed, "house", [2], p), "wing", [3], p)]) {
      expect(service(doc)).toEqual([]);
      expect(feet(doc)).toEqual(feet(typed));
    }
    const kept = put(typed, "house", [2], p);
    expect(told(kept, { house: [2] }, "house", priced)).toBe(true);
    const done = put(edit(kept, (l) => (isFoot(l) ? null : l)), "house", [2], p);
    expect(said(done)).toEqual([["house", "1", 45000]]);
    expect(told(done, { house: [2] }, "house", priced)).toBe(false);
  });
});

it("unit:gutterRemovalOne5457 — whatever is counted (by 17, 18 or now), deleted, typed, started with: the option has one line of the service, and a price once there never changes by itself", () => {
  let seed = 5457;
  const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
  for (let run = 0; run < 200; run++) {
    const now = new Map<string, number[]>(), log: string[] = [], cat = [byStorey, bare, priced][rnd(3)]!;
    let doc: EstimateDoc | undefined, price = 0;
    const kind = rnd(4);
    if (kind === 0) doc = withPlain(plain({ unitPriceCents: (price = 77700) }));
    if (kind === 1) doc = withPlain(plain({ unitPriceCents: 0 }));
    if (kind > 1) { const off = [1 + rnd(3)], v = kind === 2 ? "17" : "18"; doc = put(doc, "a", off, { v, cat }); now.set("a", off); if (v === "18") price = off[0]! * 10000; }
    log.push(`kind ${kind} cat ${cat.length} ${price}`);
    for (let i = 0; i < 10; i++) {
      const m = ["a", "b", "c"][rnd(3)]!;
      if (doc && !rnd(5) && now.has(m)) { doc = detachDoc(doc, m, cat); now.delete(m); log.push(`delete ${m}`); continue; }
      if (doc && !rnd(6) && offOf(doc).some((l) => !l.source.gone)) { doc = type(doc, (price = 50000 + i)); log.push(`type ${price}`); }
      const off = [[], [1], [2], [3], [1, 2]][rnd(5)]!;
      doc = put(doc, m, off, { cat });
      now.set(m, off);
      log.push(`${m} ${off}`);
      const lines = service(doc);
      expect(lines.length, log.join("; ")).toBeLessThanOrEqual(1);
      // nothing comes off anywhere: an untouched line went with it, and its price
      if (!lines.length && !offOf(doc).length) price = 0;
      if (!off.length) continue;
      expect(lines.length, log.join("; ")).toBe(1);
      expect(lines[0]![0], log.join("; ")).toBe(price || (cat === priced ? 45000 : 0));
      said(doc);
      expect(doc.options[0]!.lines.filter((l) => /work=tearoff/.test(src(l)?.key ?? "")), log.join("; ")).toEqual([]);
    }
  }
});
