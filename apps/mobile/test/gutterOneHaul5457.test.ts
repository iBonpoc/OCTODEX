/**
 * #5457: «Debris haul-away» is one line of an option too, whatever measurements it has; and a person's own ordinary line of a service — with no price, with a
 * price of the list, with a price nobody can place, and once the drawing takes nothing off any more.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, Estimate, EstimateDoc, PriceHistoryEntry } from "../src/data/types";
import { keptPrice, lineMarks, newDoc, noPriceMark } from "../src/features/estimateDoc";
import { DOC_LANGS, tFor } from "../src/i18n/translate";
import { DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { linesFromParts, type LineSource } from "../src/modules/gutters/estimate";
import { detachDoc, docWithLines, engineChangedFor, sectionIdOf } from "../src/modules/gutters/estimateLink";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { laborRows, partName } from "../src/modules/gutters/prices";
import { nameBefore } from "../src/modules/gutters/prices/legacyNames";
import { rulesOfVersion } from "../src/modules/gutters/settings";

const item = (id: string, priceCents: number, attributes: Record<string, string>, unit = "ea"): CatalogItem => ({ id, companyId: "c", kind: "labor", name: `Item ${id}`, unit, priceCents, attributes }) as CatalogItem;
const catalog = [item("foot", 300, { work: "tearoff" }, "ft"), item("haul", 10000, { work: "haul" }), ...[1, 2, 3].map((s) => item(`svc${s}`, s * 10000, { work: "system_removal", story: String(s) }))];
const name = (p: PartQty) => partName(tFor("en"), p, "ftin");
let n = 0;
const linesOf = (m: string, off: number[], v = "18", cat = catalog) => {
  const runs: Drawing["runs"] = [1, ...off].map((story, i) => ({ id: `${m}${i}`, a: [0, i * 600], b: [240, i * 600], lengthIn: 240, attrs: { ...DEFAULT_RUN_ATTRS, story, tearOff: i > 0, ...(i ? { install: false as const } : {}) } }));
  return linesFromParts(computeGutterParts(toMeasurement({ runs, downspouts: [] }), rulesOfVersion({}, v)).parts, cat, name, () => `l${++n}`, `rev-${m}`, m, "2026-12-26T00:00:00Z", v);
};
type Line = EstimateDoc["options"][number]["lines"][number];
const src = (l: Line) => l.source as unknown as (LineSource & { was?: unknown; kept?: number }) | undefined;
const put = (doc: EstimateDoc | undefined, m: string, off: number[], o: { cat?: CatalogItem[]; history?: PriceHistoryEntry[]; v?: string } = {}) =>
  docWithLines(doc, linesOf(m, off, o.v, o.cat), m, () => newDoc(), o.cat ?? catalog, `Gutters ${m}`, undefined, undefined, { name: (_v, s) => `Item svc${s}`, off: () => undefined, history: o.history });
const all = (d: EstimateDoc, o = 0) => d.options[o]!.lines;
const hauls = (d: EstimateDoc, o = 0) => all(d, o).filter((l) => /work=haul/.test(src(l)?.key ?? "") || (!src(l)?.module && (l.catalogItemId === "haul" || l.id === "own")));
const said = (d: EstimateDoc, o = 0) => hauls(d, o).filter((l) => !src(l)?.gone).map((l) => [src(l)?.measurementId, l.quantity, l.unitPriceCents]);
const edit = (doc: EstimateDoc, f: (l: Line) => Line | null): EstimateDoc => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.flatMap((l) => f(l) ?? []) })) });
const withOwn = (...ls: Line[]): EstimateDoc => ({ ...newDoc(), options: newDoc().options.map((o) => ({ ...o, lines: ls })) });
const own = (over: Partial<Line> = {}): Line => ({ id: "own", name: "Take it away", quantity: "1", unit: "ea", group: "labor", unitPriceCents: 10000, catalogItemId: "haul", ...over }) as Line;
const est = (doc: EstimateDoc) => ({ id: "e", status: "draft", doc }) as unknown as Estimate;
const told = (doc: EstimateDoc, ms: Record<string, number[]>, m: string) => engineChangedFor(est(doc), m, "18", {
  estimates: [est(doc)], catalog,
  moduleData: { gutters: { measurements: Object.keys(ms).map((id) => ({ id, status: "ready" })), elements: Object.entries(ms).flatMap(([k, off]) => [1, ...off].map((story, i) => ({ id: `${k}${i}`, measurementId: k, kind: "run", geom: { a: [0, i * 600], b: [240, i * 600] }, attrs: { story, ...(i ? { install: false, tearOff: true } : {}) } }))) } },
} as never);
/** a draft counted before the one line: a haul for each measurement, each in its section and its memory */
const oldDraft = (f: (l: Line, m: string) => Line = (l) => l): EstimateDoc => {
  const [a, b] = ["house", "wing"].map((m) => put(undefined, m, [1])) as [EstimateDoc, EstimateDoc];
  const oa = a.options[0]!, ob = b.options[0]!;
  const bare = (o: typeof oa, m: string) => ({ lines: o.lines.filter((l) => m === "house" || !/system_removal/.test(src(l)?.key ?? "")).map((l) => (/work=haul/.test(src(l)?.key ?? "") ? f(l, m) : l)), sections: (o.sections ?? []).map((s) => { const { haul: _h, off: _o, ...x } = s as typeof s & { haul?: unknown; off?: unknown }; return x; }) });
  const x = bare(oa, "house"), y = bare(ob, "wing");
  return { ...a, options: [{ ...oa, lines: [...x.lines, ...y.lines], sections: [...x.sections, ...y.sections] as typeof oa.sections }] };
};

describe("unit:gutterOneHaul5457 — one haul for the option", () => {
  const house = put(undefined, "house", [1]);
  it("two measurements, counted again in any order — one, 1 ea; the client pays once", () => {
    let doc = house;
    for (const [m, off] of [["wing", [2]], ["house", [1]], ["wing", [2]], ["wing", [1]], ["house", [3]]] as const) {
      doc = put(doc, m, [...off]);
      expect(said(doc), m).toEqual([["house", "1", 10000]]);
      expect([told(doc, { house: [1], wing: [2] }, "house"), m]).toEqual([false, m]);
    }
  });
  it("one takes nothing off any more, or is deleted — the other's; neither — none", () => {
    const two = put(house, "wing", [2]);
    const left = put(two, "house", []);
    expect(said(left)).toEqual([["wing", "1", 10000]]);
    expect(hauls(left)[0]!.sectionId).toBe(sectionIdOf("wing"));
    expect(hauls(put(left, "wing", []))).toEqual([]);
    expect(said(detachDoc(two, "house", catalog))).toEqual([["wing", "1", 10000]]);
    expect(said(detachDoc(two, "wing", catalog))).toEqual([["house", "1", 10000]]);
  });
  it("deleted by hand, then a measurement deleted (the removal goes to the other one) — still deleted", () => {
    const doc = edit(put(put(undefined, "house", [3]), "wing", [2]), (l) => (/work=haul/.test(src(l)?.key ?? "") ? null : l));
    expect(hauls(put(detachDoc(doc, "wing", catalog), "house", [3]))).toEqual([]);
    const other = put(put(undefined, "wing", [2]), "house", [3]);
    const cut = edit(other, (l) => (/work=haul/.test(src(l)?.key ?? "") ? null : l));
    expect(all(detachDoc(cut, "house", catalog)).filter((l) => /system_removal/.test(src(l)?.key ?? ""))).toHaveLength(1);
    expect(hauls(put(detachDoc(cut, "house", catalog), "wing", [2]))).toEqual([]);
  });
  it("the measurement whose section remembered a deleted line is deleted — still deleted for the others, the removal too", () => {
    for (const off of [[1], [3]]) for (const work of ["haul", "system_removal"]) {
      const re = new RegExp(`work=${work}`), of = (d: EstimateDoc) => all(d).filter((l) => re.test(src(l)?.key ?? ""));
      const cut = edit(put(put(put(undefined, "house", off), "wing", [2]), "shed", [1]), (l) => (re.test(src(l)?.key ?? "") ? null : l));
      for (const [first, then] of [["house", "wing"], ["wing", "house"]] as const) {
        const one = detachDoc(cut, first, catalog), two = detachDoc(one, then, catalog);
        for (const d of [put(one, then, [2]), put(one, "shed", [1]), put(two, "shed", [3])]) expect(of(d), `${work} ${off} ${first}`).toEqual([]);
      }
    }
  });
  it("a person's own line that is not in the sum (an add-on not chosen, quantity 0) takes no paid line out; with none there it is the line, never billed twice", () => {
    for (const work of ["haul", "svc2"]) for (const x of [{ optional: true, selected: false }, { quantity: "0" }]) {
      const line = own({ ...x, catalogItemId: work, unitPriceCents: 9900 } as Partial<Line>), is = (l: Line) => l.id === "own" || (work === "haul" ? /work=haul/ : /system_removal/).test(src(l)?.key ?? "");
      const both = put(undefined, "house", [2]), paid = all(both).find(is)!;
      both.options[0]!.lines.push(line);
      expect(told(both, { house: [2] }, "house")).toBe(false);
      expect(all(put(put(both, "house", [2]), "house", [1])).filter(is).map((l) => l.id).sort(), work).toEqual([paid.id, "own"].sort());
      const alone = put(withOwn(line), "house", [2]);
      // quantity 0 is a line the client can not take: the paid one is written beside it
      expect(all(alone).filter(is).map((l) => [l.id === "own", l.quantity]), work).toEqual(line.optional ? [[true, "1"]] : [[true, "0"], [false, "1"]]);
      expect(all(alone).find((l) => l.id === "own")).toEqual(line);
      expect(told(alone, { house: [2] }, "house")).toBe(false);
    }
    // the drawing grows to the very item of the add-on: the paid line goes there too
    const grown = put(undefined, "house", [1]);
    grown.options[0]!.lines.push(own({ optional: true, selected: false, catalogItemId: "svc2" } as Partial<Line>));
    expect(all(put(grown, "house", [2])).filter((l) => /system_removal/.test(src(l)?.key ?? "")).map((l) => l.unitPriceCents)).toEqual([20000]);
    // the works by the foot of an older draft are paid too: the service takes them in, not the add-on
    const old = put(undefined, "house", [2], { v: "17" });
    old.options[0]!.lines.push(own({ optional: true, selected: false, catalogItemId: "svc3" } as Partial<Line>));
    expect(told(old, { house: [2] }, "house")).toBe(true);
    expect(all(put(old, "house", [2])).filter((l) => /tearoff|system_removal/.test(src(l)?.key ?? "")).map((l) => l.unitPriceCents)).toEqual([20000]);
  });
  it("an old draft, one of the two lines switched off by a person (an add-on, quantity 0): the paid one stays, the other is as it was; again — nothing to say", () => {
    const re = { haul: /work=haul/, svc: /system_removal/ };
    for (const work of ["haul", "svc"] as const) for (const m of ["house", "wing"]) for (const x of [{ optional: true, selected: false }, { quantity: "0" }]) {
      const base = oldDraft();
      const one = all(base).find((l) => re.svc.test(src(l)?.key ?? ""))!;
      // (a draft with a removal of each: no build writes it now, a merge of two phones may)
      if (work === "svc") base.options[0]!.lines.push({ ...one, id: "second", source: { ...src(one)!, measurementId: "wing" } as never });
      const of = (d: EstimateDoc) => all(d).filter((l) => re[work].test(src(l)?.key ?? "") && !src(l)!.gone);
      const off = of(base).find((l) => src(l)!.measurementId === m)!, paid = of(base).find((l) => l !== off)!;
      const old = edit(base, (l) => (l.id === off.id ? { ...l, ...x } as Line : l));
      for (const order of [["house", "wing"], ["wing", "house"]]) {
        let doc = old;
        for (const k of [...order, ...order]) {
          doc = put(doc, k, [1]);
          expect(of(doc).map((l) => [l.id, l.quantity, !!l.optional]).sort(), `${work} ${m} ${order}`).toEqual([[paid.id, "1", false], [off.id, x.quantity ?? "1", !!x.optional]].sort());
        }
        for (const k of order) expect(told(doc, { house: [1], wing: [1] }, k), `${work} ${m} ${k}`).toBe(false);
        // the paid one's measurement needs it no more: the other does, the paid one is its
        const p = m === "house" ? "wing" : "house";
        for (const d of [put(put(doc, p, []), m, [1]), put(detachDoc(doc, p, catalog), m, [1])]) expect(of(d).filter((l) => l.id === paid.id).map((l) => [src(l)!.measurementId, l.quantity]), `${work} ${m}`).toEqual([[m, "1"]]);
      }
    }
  });
  it("deleted by hand — back from no measurement; the removal is not touched by it; taken out by the drawing — back", () => {
    let doc = edit(put(house, "wing", [2]), (l) => (hauls({ options: [{ lines: [l] }] } as never).length ? null : l));
    for (const [m, off] of [["house", [1]], ["wing", [2]], ["house", []], ["house", [3]]] as const) expect(hauls((doc = put(doc, m, [...off]))), m).toEqual([]);
    expect(all(doc).filter((l) => /system_removal/.test(src(l)?.key ?? ""))).toHaveLength(1);
    expect(said(put(put(house, "house", []), "house", [1]))).toEqual([["house", "1", 10000]]);
  });
  it("the price, the name, the quantity typed into it stay, whoever's it is; Good / Better — each its own", () => {
    const hand = edit(put(house, "wing", [2]), (l) => (/work=haul/.test(src(l)?.key ?? "") ? { ...l, unitPriceCents: 25000, name: "Two trips", quantity: "2" } : l));
    for (const doc of [put(hand, "house", [1]), put(hand, "wing", [1]), put(hand, "house", []), detachDoc(hand, "house", catalog)]) expect(hauls(doc).map((l) => [l.unitPriceCents, l.name, l.quantity])).toEqual([[25000, "Two trips", "2"]]);
    const o = house.options[0]!;
    const both = put({ ...house, options: [o, { ...o, id: "o2", lines: o.lines.map((l) => ({ ...l, id: `b-${l.id}` })) }] }, "house", [2]);
    expect([said(both, 0), said(both, 1)]).toEqual([[["house", "1", 10000]], [["house", "1", 10000]]]);
  });
  it("a person's own ordinary line of it is that service — left as it is; by its item or by the module's word", () => {
    for (const line of [own(), own({ unitPriceCents: 7700, quantity: "2" }), own({ catalogItemId: undefined, name: "Вывоз мусора", unitPriceCents: 5000 }), own({ catalogItemId: undefined, name: "debris haul-away", unitPriceCents: 5000 }), own({ unitPriceCents: 0, clientVisible: false })]) {
      const doc = put(put(withOwn(line), "house", [1]), "wing", [2]);
      expect(hauls(doc)).toEqual([line]);
      expect(told(doc, { house: [1], wing: [2] }, "wing")).toBe(false);
    }
  });
  it("a line with no item under the name of before the renaming or of now, in every language, is that service: no second one", () => {
    for (const work of ["haul", "system_removal"]) for (const { part } of laborRows().filter((r) => r.part.attrs.work === work)) for (const l of DOC_LANGS) {
      for (const n of [nameBefore(l, part, "ftin"), partName(tFor(l), part), nameBefore(l, part, "ftin").toUpperCase()]) {
        const line = own({ catalogItemId: undefined, name: n, unitPriceCents: 5000 });
        const doc = put(put(withOwn(line), "house", [1]), "wing", [1]);
        expect(all(doc).filter((x) => x.id === "own" || src(x)?.key.includes(`work=${work}`)), n).toEqual([line]);
        expect(told(doc, { house: [1], wing: [1] }, "house"), n).toBe(false);
      }
    }
  });
  it("an old draft with one for each measurement: it says «the count changed», the update of either leaves one", () => {
    const old = oldDraft();
    expect(said(old)).toHaveLength(2);
    for (const m of ["house", "wing"]) {
      expect(told(old, { house: [1], wing: [1] }, m)).toBe(true);
      const doc = put(old, m, [1]);
      expect(said(doc)).toEqual([[m, "1", 10000]]);
      expect(told(doc, { house: [1], wing: [1] }, m)).toBe(false);
      expect(said(put(put(doc, "house", [1]), "wing", [1]))).toHaveLength(1);
      // the other one's need is remembered
      expect(said(put(doc, m, []))).toHaveLength(1);
    }
  });
  it("…the one a person changed is the one left; both changed — both stay", () => {
    for (const typed of ["house", "wing"]) for (const m of ["house", "wing"]) expect(said(put(oldDraft((l, x) => (x === typed ? { ...l, unitPriceCents: 33300 } : l)), m, [1]))).toEqual([[typed, "1", 33300]]);
    const both = oldDraft((l, x) => ({ ...l, unitPriceCents: x === "house" ? 33300 : 44400 }));
    const doc = put(put(both, "house", [1]), "wing", [1]);
    expect(hauls(doc).map((l) => l.unitPriceCents).sort()).toEqual([33300, 44400]);
    expect(told(doc, { house: [1], wing: [1] }, "house")).toBe(false);
  });
  it("billed twice — the module's untouched line and the person's ordinary one (a measurement deleted from an old draft; picked from the price list): it says so, the update leaves one", () => {
    const left = detachDoc(oldDraft(), "house", catalog);
    const picked = edit(house, (l) => l);
    picked.options[0]!.lines.push(own());
    const old = put(undefined, "house", [2]);
    old.options[0]!.lines.push(own({ name: "Old gutter system removal", catalogItemId: "svc1" }));
    for (const [doc, m, off] of [[left, "wing", 1], [picked, "house", 1], [old, "house", 2]] as const) {
      expect(told(doc, { [m]: [off] }, m)).toBe(true);
      const now = put(doc, m, [off]);
      expect(said(now)).toHaveLength(1);
      expect(all(now).filter((l) => /system_removal/.test(src(l)?.key ?? "") || /^svc/.test(l.catalogItemId ?? ""))).toHaveLength(1);
      expect(told(now, { [m]: [off] }, m)).toBe(false);
    }
    // a line the person changed is their decision: both stay, nothing to say
    const hand = edit(picked, (l) => (/work=haul/.test(src(l)?.key ?? "") ? { ...l, unitPriceCents: 25000 } : l));
    expect(told(hand, { house: [1] }, "house")).toBe(false);
  });
  it("an older build took the one line out with its measurement: the other one says so and brings it back; deleted by a person — silent", () => {
    const two = put(house, "wing", [2]);
    const cut = edit(two, (l) => (/work=haul/.test(src(l)?.key ?? "") ? null : l));
    expect(told(cut, { house: [1], wing: [2] }, "wing")).toBe(false);
    const lost = { ...cut, options: cut.options.map((o) => ({ ...o, sections: o.sections!.map((s) => ({ ...s, keys: (s as { keys?: string[] }).keys?.filter((k) => !/work=haul/.test(k)) })) as typeof o.sections })) };
    expect(told(lost, { house: [1], wing: [2] }, "wing")).toBe(true);
    const back = put(lost, "wing", [2]);
    expect(said(back)).toEqual([["wing", "1", 10000]]);
    expect(told(back, { house: [1], wing: [2] }, "wing")).toBe(false);
  });
  it("any draft with a measurement deleted: two hauls nobody changed are never silent, and the update leaves one that is", () => {
    let seed = 5500;
    const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
    for (let run = 0; run < 150; run++) {
      const ms: Record<string, number[]> = { house: [1], wing: [1] }, log: string[] = [];
      let doc = oldDraft();
      for (let i = 0; i < 6; i++) {
        const m = ["house", "wing", "shed"][rnd(3)]!;
        if (ms[m] && Object.keys(ms).length > 1 && !rnd(2)) {
          doc = detachDoc(doc, m, catalog);
          delete ms[m];
          log.push(`delete ${m}`);
        } else if (!rnd(4)) {
          doc = edit(doc, (l) => l);
          doc.options[0]!.lines.push(own({ id: `own${i}` }));
          log.push("picked");
        } else {
          doc = put(doc, m, (ms[m] = [1 + rnd(3)]));
          log.push(`${m} ${ms[m]}`);
        }
        const mod = all(doc).filter((l) => /work=haul/.test(src(l)?.key ?? "")).length, plain = hauls(doc).length - mod + all(doc).filter((l) => !src(l)?.module && /^own\d/.test(l.id) && l.catalogItemId !== "haul").length;
        for (const k of Object.keys(ms)) {
          if (mod && mod + plain > 1) expect(told(doc, ms, k), log.join("; ")).toBe(true);
          const now = put(doc, k, ms[k]!);
          expect(told(now, ms, k), `${log.join("; ")}; ${k}`).toBe(false);
          expect(all(now).filter((l) => /work=haul/.test(src(l)?.key ?? "")).length + (plain ? 1 : 0), log.join("; ")).toBeLessThanOrEqual(1);
        }
      }
    }
  }, 30000);
  it("whatever is counted, deleted, typed, started with: one haul at most, one when something comes off", () => {
    let seed = 5458;
    const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
    for (let run = 0; run < 200; run++) {
      const kind = rnd(5), log = [`kind ${kind}`], now = new Map<string, number[]>();
      let doc: EstimateDoc | undefined = kind === 0 ? withOwn(own()) : kind === 1 ? withOwn(own({ unitPriceCents: 0 })) : kind === 2 ? withOwn(own({ unitPriceCents: 77700 })) : kind === 3 ? oldDraft() : undefined;
      if (kind === 3) { now.set("house", [1]); now.set("wing", [1]); }
      for (let i = 0; i < 10; i++) {
        const m = ["house", "wing", "shed"][rnd(3)]!;
        if (now.has(m) && !rnd(5) && i) {
          doc = detachDoc(doc!, m, catalog);
          now.delete(m);
          log.push(`delete ${m}`);
          continue;
        }
        const off = [[], [1], [2], [1, 3]][rnd(4)]!;
        doc = put(doc, m, off);
        now.set(m, off);
        log.push(`${m} ${off}`);
        const h = said(doc);
        if (kind !== 3 || off.length) expect(h.length, log.join("; ")).toBeLessThanOrEqual(1);
        if (off.length) {
          expect(h.length, log.join("; ")).toBe(1);
          expect(h[0]!.slice(1), log.join("; ")).toEqual(["1", kind === 2 ? 77700 : 10000]);
        }
        // the person's own line never goes
        if (kind < 3) expect(all(doc).filter((l) => l.id === "own").length, log.join("; ")).toBe(1);
      }
    }
  });
});

describe("unit:gutterOneHaul5457 — the person's own line and its price", () => {
  const svc = (s: number, unitPriceCents: number, over: Partial<Line> = {}) => own({ name: "Old gutter system removal", catalogItemId: `svc${s}`, unitPriceCents, ...over });
  const removal = (d: EstimateDoc) => all(d).filter((l) => l.id === "own" || /system_removal/.test(src(l)?.key ?? ""));
  const was = (over: Partial<PriceHistoryEntry> = {}): PriceHistoryEntry => ({ id: "h", itemId: "svc1", priceCents: 10000, prevPriceCents: 9000, source: "manual", at: "2026-12-20T00:00:00Z", ...over });

  it("$0 — «no price yet»: the list's, at any storey, for the haul too; the estimate says there is something to update", () => {
    for (const [s, off] of [[1, 1], [1, 2], [3, 2]] as const) {
      const doc0 = withOwn(svc(s, 0, { source: noPriceMark() }), ...all(put(undefined, "house", [])));
      const doc = put(doc0, "house", [off]);
      expect(removal(doc).map((l) => [l.id, l.unitPriceCents])).toEqual([["own", off * 10000]]);
      expect(lineMarks(removal(doc)[0]!)).toEqual(["module"]);
      expect(removal(put(doc, "house", [off])).map((l) => l.unitPriceCents)).toEqual([off * 10000]);
    }
    expect(said(put(withOwn(own({ unitPriceCents: 0 })), "house", [1]))).toEqual([["house", "1", 10000]]);
  });
  it("…the list has none either: no price, said so; priced since — the update takes it", () => {
    const none = catalog.map((c) => (/^svc/.test(c.id) ? { ...c, priceCents: 0, placeholder: true } : c)) as CatalogItem[];
    const doc = put(withOwn(svc(1, 0)), "house", [1], { cat: none });
    expect(removal(doc).map((l) => [l.id, l.unitPriceCents, lineMarks(l).includes("noPrice")])).toEqual([["own", 0, true]]);
    expect(removal(put(doc, "house", [1])).map((l) => l.unitPriceCents)).toEqual([10000]);
  });
  it("a price the list had: not a typed one — the new storey's; no question", () => {
    for (const history of [[was()], [was({ priceCents: 9000, prevPriceCents: 8000 })]]) {
      const [l] = removal(put(withOwn(svc(1, 9000)), "house", [2], { history }));
      expect([l!.unitPriceCents, keptPrice(l!)]).toEqual([20000, null]);
    }
  });
  it("a price nobody can place: it stays, and the line says so — until the person takes the new one, keeps the old one or types a third", () => {
    for (const history of [undefined, [was({ itemId: "other" })]]) {
      const doc = put(withOwn(svc(1, 9000)), "house", [2], { history });
      const [l] = removal(doc);
      expect(l!.unitPriceCents).toBe(9000);
      expect(keptPrice(l!)).toEqual({ was: 9000, now: 20000 });
      expect(lineMarks(l!)).toContain("priceKept");
      // counted again, or by another measurement — said still
      expect(keptPrice(removal(put(put(doc, "house", [2]), "wing", [3]))[0]!)).toEqual({ was: 9000, now: 30000 });
      expect(lineMarks({ ...l!, unitPriceCents: 20000 })).not.toContain("priceKept");
      const { kept: _k, ...source } = src(l!)!;
      const settled = put(edit(doc, (x) => (x.id === "own" ? { ...x, source: source as never } : x)), "house", [2]);
      expect([removal(settled)[0]!.unitPriceCents, keptPrice(removal(settled)[0]!)]).toEqual([9000, null]);
    }
    // the new storey has no price yet: nothing to ask with — asked once it has
    const none = catalog.map((c) => (c.id === "svc2" ? { ...c, priceCents: 0, placeholder: true } : c)) as CatalogItem[];
    const wait = put(put(withOwn(svc(1, 9000)), "house", [2], { cat: none }), "house", [2], { cat: none });
    expect([removal(wait)[0]!.unitPriceCents, keptPrice(removal(wait)[0]!)]).toEqual([9000, null]);
    expect(lineMarks(removal(wait)[0]!)).toEqual(["module"]);
    expect(keptPrice(removal(put(wait, "house", [2]))[0]!)).toEqual({ was: 9000, now: 20000 });
    // high enough: the line is the person's, nothing to ask
    expect(lineMarks(removal(put(withOwn(svc(2, 9000)), "house", [2]))[0]!)).toEqual([]);
  });
  it("nothing comes off any more: the line is the person's ordinary one again, as it was — not gone", () => {
    const line = svc(1, 10000, { description: "All of it", sectionId: undefined, unitCostCents: undefined });
    const clean = JSON.parse(JSON.stringify(line));
    for (const start of [line, svc(1, 9000), svc(1, 0, { source: noPriceMark() })]) {
      const doc = put(put(withOwn(start), "house", [2]), "house", []);
      expect(JSON.parse(JSON.stringify(removal(doc)))).toEqual([JSON.parse(JSON.stringify(start))]);
      // …drawn again — the module's again
      expect(removal(put(doc, "house", [3])).map((l) => l.id)).toEqual(["own"]);
    }
    const two = put(put(put(withOwn(line), "house", [2]), "wing", [3]), "wing", []);
    expect(removal(two).map((l) => l.unitPriceCents)).toEqual([20000]);
    expect(JSON.parse(JSON.stringify(removal(put(two, "house", []))))).toEqual([clean]);
    expect(JSON.parse(JSON.stringify(hauls(put(put(withOwn(own({ unitPriceCents: 0 })), "house", [1]), "house", []))))).toEqual([JSON.parse(JSON.stringify(own({ unitPriceCents: 0 })))]);
  });
  it("…with what the person changed in it since", () => {
    const doc = put(withOwn(svc(1, 10000)), "house", [2]);
    const now = put(edit(doc, (l) => (l.id === "own" ? { ...l, unitPriceCents: 55500, quantity: "2", optional: true } : l)), "house", []);
    expect(removal(now)).toMatchObject([{ id: "own", unitPriceCents: 55500, quantity: "2", optional: true, name: "Old gutter system removal", catalogItemId: "svc1" }]);
    expect(src(removal(now)[0]!)).toBeUndefined();
  });
});
