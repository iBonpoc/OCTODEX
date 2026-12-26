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
const catalog = [1, 2, 3].map((s) => item(`svc${s}`, s * 10000, { work: "system_removal", story: String(s) }));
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
  it("lines of version 17 (by the foot) are left as they are by the other measurement's update", () => {
    const old = put(undefined, "house", [1], "17");
    const foot = (d: EstimateDoc) => d.options[0]!.lines.filter((l) => /work=tearoff/.test((l.source as LineSource).key));
    expect(foot(old).length).toBeGreaterThan(0);
    expect(foot(put(old, "wing", [2]))).toEqual(foot(old).map((l) => expect.objectContaining({ id: l.id, quantity: l.quantity, unitPriceCents: l.unitPriceCents })));
    expect(engineChangedFor(est(old, "sent"), "house")).toBe(false);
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
