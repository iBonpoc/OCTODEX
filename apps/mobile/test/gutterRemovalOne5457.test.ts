/**
 * #5457 (the founder 26.12: «в смете всегда ОДНА строка»): «Old gutter system removal» is one line of an option of the estimate, by the highest storey among all
 * its measurements — whichever of them is counted again, deleted or takes nothing off any more; deleted by hand, it stays deleted.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, Estimate, EstimateDoc } from "../src/data/types";
import { newDoc } from "../src/features/estimateDoc";
import { tFor } from "../src/i18n/translate";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { linesFromParts, type LineSource, type ModuleLine } from "../src/modules/gutters/estimate";
import { detachDoc, docWithLines, engineChangedFor, estimateOfMeasurement, sectionIdOf } from "../src/modules/gutters/estimateLink";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { partName } from "../src/modules/gutters/prices";
import { rulesOfVersion } from "../src/modules/gutters/settings";

const item = (id: string, priceCents: number, attributes: Record<string, string>): CatalogItem => ({ id, companyId: "c", kind: "labor", name: `Removal ${attributes.story ?? id}`, unit: "ea", priceCents, attributes }) as CatalogItem;
const foot = { ...item("foot", 300, { work: "tearoff" }), unit: "ft" }, guardFt = { ...item("guardFt", 100, { work: "guard_remove" }), unit: "ft" };
const catalog = [foot, guardFt, ...[1, 2, 3].map((s) => item(`svc${s}`, s * 10000, { work: "system_removal", story: String(s) }))];
const name = (p: PartQty) => partName(tFor("en"), p, "ftin");
let n = 0;
/** a measurement's lines: gutters on these storeys, the old ones come off on `off` */
const linesOf = (m: string, off: number[], v = "18", over = {}) => {
  const runs: Drawing["runs"] = [1, ...off].map((story, i) => ({ id: `${m}${i}`, a: [0, i * 600], b: [240, i * 600], lengthIn: 240, attrs: { ...DEFAULT_RUN_ATTRS, story, tearOff: i > 0, ...(i ? { install: false as const } : {}) } }));
  return linesFromParts(computeGutterParts(toMeasurement({ runs, downspouts: [] }), { ...rulesOfVersion({}, v), ...over }).parts, catalog, name, () => `l${++n}`, `rev-${m}`, m, "2026-12-26T00:00:00Z", v);
};
const put = (doc: EstimateDoc | undefined, m: string, off: number[], v = "18") => docWithLines(doc, linesOf(m, off, v), m, () => newDoc(), catalog, `Gutters ${m}`);
const isOff = (l: { source?: unknown }) => /work=system_removal/.test((l.source as LineSource | undefined)?.key ?? "");
type Line = EstimateDoc["options"][number]["lines"][number];
const offOf = (doc: EstimateDoc, o = 0) => doc.options[o]!.lines.filter(isOff) as (ModuleLine & { source: LineSource; sectionId?: string })[];
/** [measurement, storey, quantity, price] of the removal lines */
const said = (doc: EstimateDoc, o = 0) => offOf(doc, o).filter((l) => !l.source.gone).map((l) => [l.source.measurementId, /story=(\d)/.exec(l.source.key)![1], l.quantity, l.unitPriceCents]);
const edit = (doc: EstimateDoc, f: (l: Line) => Line | null): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.flatMap((l) => f(l) ?? []) })) });
const est = (doc: EstimateDoc, status = "draft") => ({ id: "e", status, doc }) as unknown as Estimate;

describe("unit:gutterRemovalOne5457 — one removal for the option", () => {
  const house = put(undefined, "house", [1]);
  it("a house and a second measurement — one line by the highest storey, in its measurement's section, priced by it; whatever the order", () => {
    const two = put(house, "wing", [2]);
    expect(said(two)).toEqual([["wing", "2", "1", 20000]]);
    expect(offOf(two)[0]!.sectionId).toBe(sectionIdOf("wing"));
    expect(offOf(two)[0]).toMatchObject({ name: "Removal 2", catalogItemId: "svc2" });
    expect(said(put(put(undefined, "wing", [2]), "house", [1]))).toEqual([["wing", "2", "1", 20000]]);
    expect(said(put(house, "wing", [1]))).toEqual([["house", "1", "1", 10000]]);
    expect(said(put(house, "wing", []))).toEqual([["house", "1", "1", 10000]]);
  });
  it("counted again, either of them, many times — never a second one; the client is asked for one", () => {
    let doc = put(house, "wing", [2]);
    for (const [m, off] of [["house", [1]], ["wing", [2]], ["house", [1]], ["house", [1]], ["wing", [2]]] as const) {
      doc = put(doc, m, [...off]);
      expect(said(doc), m).toEqual([["wing", "2", "1", 20000]]);
      expect(offOf(doc)).toHaveLength(1);
    }
    doc = put(doc, "house", [3]);
    expect(said(doc)).toEqual([["house", "3", "1", 30000]]);
    expect(offOf(doc)[0]!.sectionId).toBe(sectionIdOf("house"));
  });
  it("one of them takes nothing off any more, or lower — the line is the other's, by its storey; neither — no line", () => {
    const two = put(house, "wing", [3]);
    const none = put(two, "wing", []);
    expect(said(none)).toEqual([["house", "1", "1", 10000]]);
    expect(offOf(none)[0]).toMatchObject({ name: "Removal 1", catalogItemId: "svc1", sectionId: sectionIdOf("house"), source: { revisionId: "rev-house" } });
    expect(said(put(put(two, "house", [2]), "wing", [1]))).toEqual([["house", "2", "1", 20000]]);
    expect(offOf(put(none, "house", []))).toEqual([]);
    expect(said(put(two, "house", []))).toEqual([["wing", "3", "1", 30000]]);
    expect(offOf(put(put(two, "house", []), "wing", []))).toEqual([]);
  });
  it("one of three: the next highest takes it", () => {
    const three = put(put(house, "wing", [3]), "shed", [2]);
    expect(said(three)).toEqual([["wing", "3", "1", 30000]]);
    expect(said(put(three, "wing", []))).toEqual([["shed", "2", "1", 20000]]);
    expect(said(put(put(three, "wing", []), "shed", []))).toEqual([["house", "1", "1", 10000]]);
  });
  it("a measurement deleted — the line stays with the other by its storey; the last one deleted — an ordinary line, as the rest of them", () => {
    const two = put(house, "wing", [2]);
    const left = detachDoc(two, "wing", catalog);
    expect(said(left)).toEqual([["house", "1", "1", 10000]]);
    expect(left.options[0]!.lines.filter((l) => l.catalogItemId === "svc2")).toEqual([]);
    expect(said(put(left, "house", [1]))).toEqual([["house", "1", "1", 10000]]);
    const low = detachDoc(two, "house", catalog);
    expect(said(low)).toEqual([["wing", "2", "1", 20000]]);
    expect(offOf(put(low, "wing", []))).toEqual([]);
    const last = detachDoc(left, "house", catalog);
    expect(offOf(last)).toEqual([]);
    expect(last.options[0]!.lines.filter((l) => l.catalogItemId === "svc1")).toHaveLength(1);
  });
  it("deleted by hand — it comes back from no measurement, on no storey", () => {
    for (const base of [put(house, "wing", [2]), put(put(undefined, "wing", [2]), "house", [1]), put(put(house, "wing", [2]), "wing", [])]) {
      let doc = edit(base, (l) => (isOff(l) ? null : l));
      for (const [m, off] of [["house", [1]], ["wing", [2]], ["house", [3]], ["wing", [1]], ["house", []], ["house", [2]]] as const) expect(offOf((doc = put(doc, m, [...off]))), m).toEqual([]);
    }
  });
  it("taken out by the drawing (not by a person) — drawn again, it is back", () => {
    const two = put(put(house, "wing", [2]), "wing", []);
    expect(said(put(put(two, "house", []), "wing", [2]))).toEqual([["wing", "2", "1", 20000]]);
  });
  it("Good / Better: each option has its own; an option without the measurement is left alone", () => {
    const two = put(house, "wing", [2]);
    const copy = { ...two, options: [two.options[0]!, { ...two.options[0]!, id: "o2", lines: two.options[0]!.lines.map((l) => ({ ...l, id: `b-${l.id}` })) }, { ...two.options[0]!, id: "o3", lines: [], sections: [] }] } as EstimateDoc;
    const now = put(copy, "house", [3]);
    expect([said(now, 0), said(now, 1), said(now, 2)]).toEqual([[["house", "3", "1", 30000]], [["house", "3", "1", 30000]], []]);
    const cut = { ...now, options: now.options.map((o, i) => (i ? o : { ...o, lines: o.lines.filter((l) => !isOff(l)) })) };
    const again = put(put(cut, "wing", [2]), "house", [1]);
    expect([said(again, 0), said(again, 1)]).toEqual([[], [["wing", "2", "1", 20000]]]);
  });
  it("a person's line on the service itself — no second one", () => {
    const own = { id: "own", name: "Removal 2", quantity: "1", unit: "ea", group: "labor", unitPriceCents: 15000, catalogItemId: "svc2" } as Line;
    const doc = { ...newDoc(), options: newDoc().options.map((o) => ({ ...o, lines: [own] })) };
    expect(offOf(put(doc, "wing", [2]))).toEqual([]);
  });
  it("what waits for «Update»: a measurement whose removal stands in the other's line is not behind; its estimate is still its own", () => {
    const two = put(house, "wing", [2]);
    // the measurement with nothing but the removal
    const only = docWithLines(house, linesOf("wing", [1], "18", { haulLine: false }).filter(isOff), "wing", () => newDoc(), catalog, "Gutters wing");
    expect(said(only)).toEqual([["house", "1", "1", 10000]]);
    expect(estimateOfMeasurement({ estimates: [est(only)] }, "wing")?.id).toBe("e");
    expect(estimateOfMeasurement({ estimates: [est(two)] }, "house")?.id).toBe("e");
  });
});

describe("unit:gutterRemovalOne5457 — the price typed into the line", () => {
  const typed = (d: EstimateDoc) => edit(d, (l) => (isOff(l) ? { ...l, unitPriceCents: 77700 } : l));
  it("another highest storey: the typed price goes with the line; the list's price does not — it is the new storey's", () => {
    const one = put(undefined, "house", [1]);
    for (const off of [[2], [1, 3]]) {
      const doc = put(typed(one), "house", off);
      expect(said(doc)).toEqual([["house", String(Math.max(...off)), "1", 77700]]);
      expect(offOf(doc)).toHaveLength(1);
      expect(offOf(doc)[0]!.catalogItemId).toBe(`svc${Math.max(...off)}`);
      expect(offOf(doc)[0]!.id).toBe(offOf(one)[0]!.id);
    }
    expect(said(put(one, "house", [2]))).toEqual([["house", "2", "1", 20000]]);
    // …and stays typed at the updates after
    expect(said(put(put(typed(one), "house", [2]), "house", [2]))).toEqual([["house", "2", "1", 77700]]);
  });
  it("…and when the line goes to another measurement or back, or a measurement is deleted", () => {
    const two = typed(put(put(undefined, "house", [1]), "wing", [2]));
    expect(said(put(two, "wing", []))).toEqual([["house", "1", "1", 77700]]);
    expect(said(put(two, "house", [3]))).toEqual([["house", "3", "1", 77700]]);
    expect(said(detachDoc(two, "wing", catalog))).toEqual([["house", "1", "1", 77700]]);
  });
  it("no removal in the drawing — the typed line is kept «not in the measurement»; drawn again on another storey it is that line", () => {
    const kept = put(typed(put(undefined, "house", [1])), "house", []);
    expect(offOf(kept).map((l) => [l.source.gone, l.unitPriceCents])).toEqual([[true, 77700]]);
    const back = put(kept, "house", [2]);
    expect(said(back)).toEqual([["house", "2", "1", 77700]]);
    expect(offOf(back)).toHaveLength(1);
  });
});

/* ---------- an ordinary line of the service: the starter «Замена», the price list, a measurement deleted since ---------- */
const plain = (s: number, over: Partial<Line> = {}): Line => ({ id: `own${s}`, name: "Old gutter system removal", quantity: "1", unit: "ea", group: "labor", unitPriceCents: s * 10000, catalogItemId: `svc${s}`, ...over }) as Line;
const withPlain = (...ls: Line[]): EstimateDoc => ({ ...newDoc(), options: newDoc().options.map((o) => ({ ...o, lines: ls })) });
const isPlain = (l: Line) => !(l.source as { module?: string } | undefined)?.module && (/^svc/.test(l.catalogItemId ?? "") || /^Old gutter system removal/.test(l.name));
/** every line of the service in the option, whoever wrote it: [its storey, price, id] */
const service = (d: EstimateDoc, o = 0) => d.options[o]!.lines.filter((l) => (isOff(l) && !(l.source as unknown as LineSource).gone) || isPlain(l)).map((l) => [isOff(l) ? Number(/story=(\d)/.exec((l.source as unknown as LineSource).key)![1]) : Number(l.catalogItemId?.slice(3) ?? 1), l.unitPriceCents, l.id]);
const dbOf = (doc: EstimateDoc, ms: Record<string, number[]>, status = "draft") => ({
  estimates: [est(doc, status)], catalog,
  moduleData: { gutters: { measurements: Object.keys(ms).map((id) => ({ id, status: "ready" })), elements: Object.entries(ms).flatMap(([m, off]) => [1, ...off].map((story, i) => ({ id: `${m}${i}`, measurementId: m, kind: "run", geom: { a: [0, i * 600], b: [240, i * 600] }, attrs: { story, ...(i ? { install: false, tearOff: true } : {}) } }))) } },
}) as never;
const told = (doc: EstimateDoc, ms: Record<string, number[]>, m: string) => engineChangedFor(est(doc), m, "18", dbOf(doc, ms));

describe("unit:gutterRemovalOne5457 — a person's own line of the service is that service", () => {
  it("the starter «Замена» (storey 1) and a house of two storeys: $200, not $100 + $200 — the same line, in its place; counted again — the same", () => {
    let doc = withPlain(plain(1), plain(9, { id: "x", name: "Other", catalogItemId: "y" }));
    for (let i = 0; i < 3; i++) {
      doc = put(doc, "house", [2]);
      expect(service(doc)).toEqual([[2, 20000, "own1"]]);
    }
    expect(doc.options[0]!.lines[0]!.id).toBe("own1");
    expect(told(doc, { house: [2] }, "house")).toBe(false);
  });
  it("as high as the drawing or higher (or of no storey) — left as it is, no second one, and nothing to update", () => {
    for (const own of [plain(3), plain(2), plain(2, { unitPriceCents: 5000, name: "Mine" })]) {
      const doc = put(put(withPlain(own), "house", [2]), "house", [2]);
      expect(doc.options[0]!.lines.filter(isPlain)).toEqual([own]);
      expect(offOf(doc)).toEqual([]);
      expect(told(doc, { house: [2] }, "house")).toBe(false);
      // …drawn higher since: it is the module's now
      expect(service(put(doc, "house", [3])).length).toBe(1);
    }
    expect(service(put(put(withPlain(plain(2)), "house", [2]), "house", [3]))).toEqual([[3, 30000, "own2"]]);
    const any = item("svc0", 9000, { work: "system_removal" });
    const doc = docWithLines(withPlain(plain(0, { unitPriceCents: 9000 })), linesOf("house", [3]), "house", () => newDoc(), [...catalog, any], "G");
    expect(service(doc).map((x) => x[1])).toEqual([9000]);
  });
  it("lower: what the person typed stays — the price, the name, the quantity, «optional»", () => {
    const doc = put(withPlain(plain(1, { unitPriceCents: 12345, name: "Take it all down", quantity: "2", optional: true, selected: false } as Partial<Line>)), "house", [3]);
    expect(offOf(doc)).toHaveLength(1);
    expect(offOf(doc)[0]).toMatchObject({ id: "own1", unitPriceCents: 12345, name: "Take it all down", quantity: "2", optional: true, selected: false, catalogItemId: "svc3" });
    expect(offOf(put(doc, "house", [3]))[0]).toMatchObject({ unitPriceCents: 12345, name: "Take it all down", quantity: "2", optional: true });
  });
  it("an item merged into the service's; a line with no item, by the module's name in any language", () => {
    const old = item("svcOld", 10000, { work: "tear", mergedInto: "svc1" });
    const by = (own: Line, cat: CatalogItem[]) => docWithLines(withPlain(own), linesOf("house", [2]), "house", () => newDoc(), cat, "G").options[0]!.lines.filter((l) => l.id === "own1" || isOff(l));
    expect(by(plain(1, { catalogItemId: "svcOld" }), [...catalog, old]).map((l) => [l.id, l.unitPriceCents])).toEqual([["own1", 20000]]);
    for (const name of ["Old gutter system removal", "Демонтаж старой системы", "Retiro del sistema de canaletas viejo"]) {
      expect(by(plain(1, { catalogItemId: undefined, unitPriceCents: 0, name }), catalog).map((l) => [l.id, l.unitPriceCents]), name).toEqual([["own1", 20000]]);
      expect(by(plain(1, { catalogItemId: undefined, unitPriceCents: 700, name }), catalog).map((l) => [l.id, l.unitPriceCents]), name).toEqual([["own1", 700]]);
    }
  });
  it("the last measurement deleted, a new one drawn: its line is that service", () => {
    const left = detachDoc(put(undefined, "house", [1]), "house", catalog);
    const doc = put(left, "new", [2]);
    expect(service(doc).map((x) => x.slice(0, 2))).toEqual([[2, 20000]]);
    expect(offOf(doc)[0]!.sectionId).toBe(sectionIdOf("new"));
    expect(service(put(left, "new", [1])).map((x) => x.slice(0, 2))).toEqual([[1, 10000]]);
  });
  it("several measurements; Good / Better", () => {
    let doc = put(put(withPlain(plain(1)), "house", [1]), "wing", [3]);
    expect(service(doc)).toEqual([[3, 30000, "own1"]]);
    doc = put(doc, "wing", []);
    expect(service(doc)).toEqual([[1, 10000, "own1"]]);
    const two = put(withPlain(plain(1)), "house", [2]);
    const both = { ...two, options: [two.options[0]!, { ...two.options[0]!, id: "o2", lines: [plain(1), ...two.options[0]!.lines.filter((l) => !isOff(l)).map((l) => ({ ...l, id: `b-${l.id}` }))], sections: [] }] } as EstimateDoc;
    const now = put(both, "house", [2]);
    expect([service(now, 0), service(now, 1)]).toEqual([[[2, 20000, "own1"]], [[2, 20000, "own1"]]]);
  });
});

describe("unit:gutterRemovalOne5457 — a draft with lines of version 17", () => {
  const isFoot = (l: Line) => /work=(tearoff|guard_remove)/.test((l.source as unknown as LineSource | undefined)?.key ?? "");
  const feet = (d: EstimateDoc) => d.options[0]!.lines.filter(isFoot);
  const old = put(undefined, "house", [2], "17");
  it("the other measurement's service takes the untouched works by the foot in, with their storey", () => {
    expect(feet(old).map((l) => [l.quantity, l.unitPriceCents])).toEqual([["20", 300]]);
    const doc = put(old, "wing", [1]);
    expect(feet(doc)).toEqual([]);
    expect(said(doc)).toEqual([["house", "2", "1", 20000]]);
    expect(said(put(doc, "house", [2]))).toEqual([["house", "2", "1", 20000]]);
    expect(said(put(doc, "wing", []))).toEqual([["house", "2", "1", 20000]]);
    expect(said(put(old, "wing", [3]))).toEqual([["wing", "3", "1", 30000]]);
    // the other takes nothing off: nothing is written, the works stay
    expect(feet(put(old, "wing", []))).toEqual(feet(old));
  });
  it("a storey the line does not say — of the drawing", () => {
    const noStorey = edit(old, (l) => (isFoot(l) ? { ...l, source: { ...(l.source as object), key: "ft|work=guard_remove" } } as Line : l));
    const doc = docWithLines(noStorey, linesOf("wing", [1]), "wing", () => newDoc(), catalog, "G", undefined, undefined, { name: (_v, s) => `Removal ${s}`, off: () => 2 });
    expect(said(doc)).toEqual([["house", "2", "1", 20000]]);
    expect(offOf(doc)[0]!.name).toBe("Removal 2");
  });
  it("a price typed into a work by the foot: no service beside it from either measurement, «the count changed» stays; the person takes it out — then it is written", () => {
    const typed = edit(old, (l) => (isFoot(l) ? { ...l, unitPriceCents: 500 } : l));
    for (const doc of [put(typed, "wing", [1]), put(typed, "house", [2]), put(put(typed, "house", [2]), "wing", [3])]) {
      expect(service(doc)).toEqual([]);
      expect(feet(doc)).toEqual(feet(typed));
    }
    // …beside the person's own line of the service too: nothing is changed in silence
    const beside = edit(typed, (l) => l), o = beside.options[0]!;
    const both = put({ ...beside, options: [{ ...o, lines: [...o.lines, plain(3)] }] }, "house", [2]);
    expect([feet(both).length, service(both).length, told(both, { house: [2] }, "house")]).toEqual([1, 1, true]);
    const kept = put(typed, "house", [2]);
    expect(told(kept, { house: [2] }, "house")).toBe(true);
    const out = edit(kept, (l) => (isFoot(l) ? null : l));
    expect(told(out, { house: [2] }, "house")).toBe(true);
    const done = put(out, "house", [2]);
    expect(said(done)).toEqual([["house", "2", "1", 20000]]);
    expect(told(done, { house: [2] }, "house")).toBe(false);
  });
});

it("unit:gutterRemovalOne5457 — whatever is counted, deleted, typed, started with: the option has one line of the service, for the highest storey", () => {
  let seed = 5457;
  const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
  for (let run = 0; run < 150; run++) {
    const now = new Map<string, number[]>(), said: string[] = [];
    let doc: EstimateDoc | undefined, price = 0;
    const own = rnd(3) ? 1 + rnd(3) : 0;
    if (own) doc = withPlain(plain(own, rnd(3) ? {} : { unitPriceCents: (price = 77700) }));
    said.push(`own ${own} ${price}`);
    if (!rnd(3)) { const off = [1 + rnd(3)]; doc = put(doc, "a", off, "17"); if (!own) { now.set("a", off); said.push(`v17 a ${off}`); } }
    for (let i = 0; i < 10; i++) {
      const m = ["a", "b", "c"][rnd(3)]!;
      if (doc && !rnd(5) && now.has(m)) {
        doc = detachDoc(doc, m, catalog);
        now.delete(m);
        said.push(`delete ${m}`);
        continue;
      }
      const off = [[], [1], [2], [3], [1, 2]][rnd(5)]!;
      doc = put(doc, m, off);
      now.set(m, off);
      said.push(`${m} ${off}`);
      const need = Math.max(0, ...[...now.values()].flat());
      const lines = service(doc);
      expect(lines.length, said.join("; ")).toBeLessThanOrEqual(1);
      if (off.length) {
        expect(lines.length, said.join("; ")).toBe(1);
        expect(lines[0]![0], said.join("; ")).toBeGreaterThanOrEqual(need);
      }
      if (lines.length && lines[0]![1] !== 77700) expect(lines[0]![1], said.join("; ")).toBe(Number(lines[0]![0]) * 10000);
      if (off.length) expect(doc.options[0]!.lines.filter((l) => /work=tearoff/.test((l.source as unknown as LineSource | undefined)?.key ?? "")), said.join("; ")).toEqual([]);
    }
  }
});
