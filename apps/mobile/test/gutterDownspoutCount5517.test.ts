/**
 * #5517 (the founder 30.12: «по поводу изменить число elbow, outlet и крепеж… нужно спрашивать»): the number of downspouts changed by a person in the
 * estimate — what is offered with it. The numbers are the engine's by the drawing; which of the downspouts went is not guessed. The names are the rows of
 * the table of the issue.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, GUTTER_PARTS_VERSION, type CustomLine } from "@octo/estimating-engine";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, Estimate } from "../src/data/types";
import { linkedWrites, writeLinked } from "../src/features/estimate/linkedQty";
import { duplicateLine } from "../src/features/estimateRows";
import { toTemplateDoc } from "../src/features/estimateTemplate";
import { clientDoc, cloneOption, newDoc, otherQty, storedDoc } from "../src/features/estimateDoc";
import { tFor } from "../src/i18n/translate";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, toElements } from "../src/modules/gutters/canvas/model";
import { lineDescribe } from "../src/modules/gutters/lineDescribe";
import { linesFromParts, type LineSource } from "../src/modules/gutters/estimate";
import { docWithLines } from "../src/modules/gutters/estimateLink";
import { toMeasurement, type Drawing, type DrawnDownspout } from "../src/modules/gutters/geometry";
import gutters from "../src/modules/gutters/module";
import { partName } from "../src/modules/gutters/prices";
import { rulesOfVersion } from "../src/modules/gutters/settings";
import { linkedQtyOf, registerModule } from "../src/modules/registry";

registerModule(gutters);
type Ds = Partial<DrawnDownspout> & { story?: number };
/** a house: a gutter of its own for each downspout, on the downspout's storey */
const house = (...ds: Ds[]): Drawing => ({
  runs: ds.map((x, i) => ({ id: `r${i}`, a: [0, i * 600], b: [480, i * 600], attrs: { ...DEFAULT_RUN_ATTRS, story: x.story ?? 1 } })),
  downspouts: ds.map(({ story: _s1, ...x }, i) => ({ ...DEFAULT_DS_ATTRS, dsStyle: "corrugated", ...x, id: `d${i}`, runId: `r${i}`, atIn: 60 })),
}) as Drawing;
const of = (n: number, x: Ds = {}): Ds[] => Array.from({ length: n }, () => x);
const drain: Ds = { bottom: { kind: "drain" } };

let n = 0;
const V = GUTTER_PARTS_VERSION;
const make = (d: Drawing, m = "m", v = V, settings: object = {}, catalog: CatalogItem[] = [], lang: "en" | "ru" | "es" = "en") =>
  linesFromParts(computeGutterParts(toMeasurement(d), rulesOfVersion(settings, v)).parts, catalog, (p) => partName(tFor("en"), p, "ftin"), () => `l${++n}`, "rev", m, "2026-12-30T00:00:00Z", v, lineDescribe(tFor(lang))) as CustomLine[];
const dbOf = (ms: Record<string, Drawing>, settings: object = {}): DB => {
  const seed = makeSeed();
  return { ...seed, company: { ...seed.company!, modules: { gutters: { enabled: true, unlimited: true, rowVersion: 0, settings } } },
    moduleData: { gutters: { measurements: Object.keys(ms).map((id) => ({ id, status: "ready" })), elements: Object.entries(ms).flatMap(([id, d]) => toElements(d, id)), revisions: [] } } } as unknown as DB;
};
const key = (l: CustomLine) => (l.source as unknown as LineSource | undefined)?.key ?? "";
const isFeet = (l: CustomLine) => /part=downspout/.test(key(l)), isWork = (l: CustomLine) => /work=downspout/.test(key(l));
const isElbow = (l: CustomLine) => /part=elbow/.test(key(l)), isOutlet = (l: CustomLine) => /part=outlet(\||$)/.test(key(l));
/** the short word of a line: its part, or its work */
const word = (l: CustomLine) => /(?:part|work)=([a-z_]+)/.exec(key(l))![1]! + (/style=(\w)/.exec(key(l))?.[1] ?? "") + (/screw=(\w+)/.exec(key(l))?.[1] ?? "");
const sum = (ls: readonly CustomLine[], f: (l: CustomLine) => boolean) => ls.filter(f).reduce((a, l) => a + Number(l.quantity), 0);
/** the line `f` typed to `to`; what is asked, and the lines after «Изменить» */
const type = (db: DB, ls: CustomLine[], f: (l: CustomLine) => boolean, to: string, e?: Pick<Estimate, "status">) => {
  const line = ls.find(f)!, from = String(line.quantity), now = ls.map((l) => (l === line ? { ...l, quantity: to } : l));
  const ask = linkedQtyOf(db, e, now, line.id, from);
  const ws = ask ? linkedWrites(ask, { id: line.id, from, to }, ls) : [];
  const by = (xs: { id: string; from: string; to: string | string[] }[] = []) => Object.fromEntries(xs.map((x) => [word(ls.find((l) => l.id === x.id)!), `${x.from} → ${[x.to].flat().join("|")}`]));
  return { ask, now, change: by(ask?.change), depends: by(ask?.depends), byHand: by(ask?.byHand), after: writeLinked(now, ws), ws };
};

describe("unit:gutterDownspoutCount5517 — nine alike", () => {
  const d = house(...of(9)), db = dbOf({ m: d }), ls = make(d);
  it("the founder's example: 9 → 8 — elbow 27 → 24, outlet 9 → 8, straps, screws; the end caps, gutter and hangers are not of it", () => {
    expect([sum(ls, isElbow), sum(ls, isOutlet), sum(ls, isWork), sum(ls, isFeet)]).toEqual([27, 9, 9, 90]);
    const r = type(db, ls, isWork, "8");
    expect([sum(r.after, isElbow), sum(r.after, isOutlet), sum(r.after, isWork), sum(r.after, isFeet)]).toEqual([24, 8, 8, 80]);
    expect(r.change).toMatchObject({ outlet: "9 → 8", downspout: "90 → 80", ds_strap_made: "18 → 16" });
    expect([r.depends, r.byHand]).toEqual([{}, {}]);
    expect(Object.keys(r.change).filter((k) => /end_cap|gutter|hanger|install/.test(k))).toEqual([]);
    expect(r.ask!.params).toMatchObject({ now: 8, drawn: 9 });
  });
  it("every number offered is the very one of an estimate made of eight", () => {
    const eight = make(house(...of(8))), r = type(db, ls, isWork, "8"), count = new Map(eight.map((l) => [key(l), String(l.quantity)]));
    for (const l of r.after) if (!/part=(gutter|end_cap|hanger)|work=(install|fabricate)|fastens=hanger/.test(key(l)) && r.ws.some((w) => w.id === l.id)) expect([word(l), String(l.quantity)]).toEqual([word(l), count.get(key(l))]);
    expect(r.ws.length).toBeGreaterThan(5);
  });
  it("two screws an outlet and an elbow, two a strap: 9 → 8 takes 2 × (1 + 3 + 2) = 12 of them", () => {
    const screws = (xs: readonly CustomLine[]) => sum(xs, (l) => /part=screw/.test(key(l)) && /screw=8x0.5/.test(key(l)));
    expect(screws(ls) - screws(type(db, ls, isWork, "8").after)).toBe(12);
  });
  it("in feet the same: 90 → 80 ft is eight, the installation goes with it", () => {
    const r = type(db, ls, isFeet, "80");
    expect([sum(r.after, isElbow), sum(r.after, isOutlet), sum(r.after, isWork)]).toEqual([24, 8, 8]);
    expect(r.ask).toMatchObject({ noteKey: "mod.gutters.dsCount.noteFt", params: { now: 8, drawn: 9, ft: "80" } });
  });
  it("a length, not a number (90 → 85 ft): nothing is asked", () => expect(type(db, ls, isFeet, "85").ask).toBeNull());
  it("more of them: 9 → 11", () => {
    const r = type(db, ls, isWork, "11");
    expect([sum(r.after, isElbow), sum(r.after, isOutlet), sum(r.after, isFeet)]).toEqual([33, 11, 110]);
  });
  it("0 or no number: nothing is asked", () => {
    for (const q of ["0", "", "x"]) expect(type(db, ls, isWork, q).ask, q).toBeNull();
    expect(type(db, ls, isWork, "9").ask).toBeNull();
  });
  it("changed again after «Изменить» — by the drawing, never twice; back to the drawing's — all as they were", () => {
    const a = type(db, ls, isWork, "8"), b = type(db, a.after, isWork, "7");
    expect(b.byHand).toEqual({});
    expect([sum(b.after, isElbow), sum(b.after, isOutlet), sum(b.after, isFeet)]).toEqual([21, 7, 70]);
    expect(type(db, b.after, isWork, "9").after.map((l) => String(l.quantity))).toEqual(ls.map((l) => String(l.quantity)));
    // «Оставить», then once more
    expect(sum(type(db, a.now, isWork, "7").after, isElbow)).toBe(21);
    // the other line of them typed to the same number since: nothing left to ask
    expect(type(db, a.after.map((l) => (isFeet(l) ? { ...l, quantity: "90" } : l)), isFeet, "80").ask).toBeNull();
  });
  it("«Вернуть» takes all of it back at once; a line edited since stays as edited, a deleted one does not come back", () => {
    const r = type(db, ls, isWork, "8");
    expect(writeLinked(r.after, r.ws, true)).toEqual(ls);
    const since = r.after.filter((l) => !isOutlet(l)).map((l) => (isElbow(l) ? { ...l, quantity: "30" } : l)), back = writeLinked(since, r.ws, true);
    expect([sum(back, isElbow), back.some(isOutlet), sum(back, isWork)]).toEqual([30, false, 9]);
  });
  it("typed by hand before — said apart with what it would be, never changed; deleted — never comes back", () => {
    const hand = ls.filter((l) => !isOutlet(l)).map((l) => (isElbow(l) ? { ...l, quantity: "30" } : l)), r = type(db, hand, isWork, "8");
    expect(Object.values(r.byHand)).toEqual(["30 → 24"]);
    expect([sum(r.after, isElbow), r.after.some(isOutlet), r.after.length]).toEqual([30, false, hand.length]);
  });
  it("the words under the pipe say the new number too («9 × 10′ lengths» → 8), in the language they were written in; a person's own stay; «Вернуть» — as they were", () => {
    for (const lang of ["en", "ru", "es"] as const) {
      const ls1 = make(d, "m", V, {}, [], lang), eight = make(house(...of(8)), "m", V, {}, [], lang), words = (xs: readonly CustomLine[]) => xs.find(isFeet)!.description;
      expect(words(ls1)).toMatch(/\b9\b/);
      for (const [f, q] of [[isWork, "8"], [isFeet, "80"]] as const) {
        const r = type(db, ls1, f, q);
        expect(words(r.after)).toBe(words(eight));
        expect(writeLinked(r.after, r.ws, true)).toEqual(ls1);
        // once more, down to one: nothing to say of one length
        const last = type(db, r.after, isWork, "1");
        expect([words(last.after), words(writeLinked(last.after, last.ws, true))]).toEqual([undefined, words(eight)]);
      }
      const own = ls1.map((l) => (isFeet(l) ? { ...l, description: "to the pond" } : l));
      expect(words(type(db, own, isWork, "8").after)).toBe("to the pond");
    }
  });
  it("only the quantity is written: the price, the name and the module's own mark stay", () => {
    const r = type(db, ls.map((l) => ({ ...l, unitPriceCents: 777 })), isWork, "8");
    for (const [i, l] of r.after.entries()) expect({ ...l, quantity: "", description: "", source: { ...l.source, linked: undefined } }).toEqual({ ...ls[i]!, unitPriceCents: 777, quantity: "", description: "" });
  });
  it("sent or signed: nothing is asked; a draft and a new one — asked", () => {
    for (const status of ["sent", "approved", "awaiting_countersign", "declined"] as const) expect(type(db, ls, isWork, "8", { status }).ask, status).toBeNull();
    expect(type(db, ls, isWork, "8", { status: "draft" }).ask).not.toBeNull();
  });
  it("a line of no measurement (a person's own), one let go of it, one no longer in it, a copy, another unit: nothing is asked", () => {
    const own = (l: CustomLine) => { const { source: _x, ...x } = l; return x as CustomLine; };
    const mine = ls.map((l) => (isWork(l) ? { ...own(l), id: "own" } : l));
    expect(linkedQtyOf(db, undefined, mine.map((l) => (l.id === "own" ? { ...l, quantity: "8" } : l)), "own", "9")).toBeNull();
    expect(type(db, ls.map((l) => (isWork(l) ? { ...l, source: { ...l.source!, gone: true } as never } : l)), isWork, "8").ask).toBeNull();
    expect(type(db, [...ls, { ...ls.find(isWork)!, id: "copy" }], isWork, "8").ask).toBeNull();
    expect(type(db, ls.map((l) => (isFeet(l) ? { ...l, unit: "ea" } : l)), isFeet, "80").ask).toBeNull();
  });
  it("an elbow or an outlet typed by itself asks nothing", () => {
    for (const f of [isElbow, isOutlet]) expect(type(db, ls, f, "5").ask).toBeNull();
  });
  it("the drawing changed since the lines were written: «Обновить смету» first — nothing is asked", () => expect(type(dbOf({ m: house(...of(10)) }), ls, isWork, "8").ask).toBeNull());
  it("the module is off: nothing is asked", () => expect(type({ ...db, company: { ...db.company!, modules: {} } }, ls, isWork, "8").ask).toBeNull());
  it("an add-on the client has not taken: no question from it; one among the others changes its number and stays an add-on", () => {
    const off = (f: (l: CustomLine) => boolean) => ls.map((l) => (f(l) ? { ...l, optional: true, selected: false } : l));
    expect(type(db, off(isWork), isWork, "8").ask).toBeNull();
    expect(type(db, off(isElbow), isWork, "8").after.filter(isElbow)).toMatchObject([{ optional: true, selected: false, quantity: "24" }]);
  });
  it("the estimate says the drawing's number beside a person's", () => {
    const r = type(db, ls, isWork, "8");
    expect(r.after.filter((l) => otherQty(l)).length).toBe(r.ws.length);
    expect(otherQty(r.after.find(isWork)!)).toBe("9");
    expect(ls.map(otherQty).filter(Boolean)).toEqual([]);
  });
});

describe("unit:gutterDownspoutCount5517 — «Изменить», then «Оставить»: the numbers the module wrote are still the module's (review №1)", () => {
  const d = house(...of(9)), db = dbOf({ m: d }), ls = make(d), q = (l: CustomLine) => String(l.quantity);
  /** 9 → 8 «Изменить», 8 → 7 «Оставить» (a saved and opened again estimate) */
  const kept = JSON.parse(JSON.stringify(type(db, type(db, ls, isWork, "8").after, isWork, "7").now)) as CustomLine[];
  const elbow = (xs: readonly CustomLine[]) => sum(xs, isElbow);
  it.each([["9", 27], ["8", 24], ["6", 18], ["5", 15]])("then → %s: asked where the elbows differ, never called a person's", (to, want) => {
    const r = type(db, kept, isWork, to);
    expect(r.byHand).toEqual({});
    expect([elbow(r.after), sum(r.after, isOutlet)]).toEqual([want, want / 3]);
    if (to === "9") expect(r.after.map(q)).toEqual(ls.map(q));
  });
  it("in feet: 90 → 80 «Изменить», 80 → 75 (a length), 75 → 70 and 75 → 90", () => {
    const at75 = type(db, type(db, ls, isFeet, "80").after, isFeet, "75");
    expect(at75.ask).toBeNull();
    for (const [to, n1] of [["70", 7], ["90", 9]] as const) {
      const r = type(db, at75.now, isFeet, to);
      expect(r.byHand).toEqual({});
      expect([elbow(r.after), sum(r.after, isOutlet), sum(r.after, isWork)]).toEqual([n1 * 3, n1, n1]);
    }
  });
  it("the words go on with the number: «9 ×» → «8 ×», kept at 7, → 6 and back to 9; taken off at one, back at nine", () => {
    const words = (xs: readonly CustomLine[]) => xs.find(isFeet)!.description;
    expect(words(type(db, kept, isWork, "6").after)).toMatch(/^6 ×/);
    expect(words(type(db, kept, isWork, "9").after)).toMatch(/^9 ×/);
    const one = type(db, ls, isWork, "1").after;
    expect([words(one), words(type(db, one, isWork, "9").after)]).toEqual([undefined, words(ls)]);
  });
  it("a person typed another number over it — his: the mark says nothing; the same number typed by hand with no answer — his too", () => {
    const mine = type(db, ls, isWork, "8").after.map((l) => (isElbow(l) ? { ...l, quantity: "30" } : l)), r = type(db, mine, isWork, "7");
    expect(Object.values(r.byHand)).toEqual(["30 → 21"]);
    const typed = type(db, ls, isWork, "8").now.map((l) => (isElbow(l) ? { ...l, quantity: "24" } : l));
    expect([Object.values(type(db, typed, isWork, "7").byHand), elbow(type(db, typed, isWork, "7").after)]).toEqual([["24 → 21"], 24]);
  });
  it("«Вернуть» takes the mark back too: the first answer's stays, before any — none", () => {
    const a = type(db, ls, isWork, "8"), b = type(db, a.after, isWork, "6");
    expect(a.after.filter((l) => l.source?.linked).length).toBe(a.ws.length);
    expect(writeLinked(b.after, b.ws, true)).toEqual(a.after);
    expect(writeLinked(a.after, a.ws, true)).toEqual(ls);
  });
  it("an estimate of before (no mark), a second option, a line let into another one: nothing is lost, nothing is asked twice", () => {
    expect(elbow(type(db, ls, isWork, "8").after)).toBe(24);
    const doc = { ...newDoc(), options: [{ ...newDoc().options[0]!, lines: kept }] }, copy = cloneOption(doc.options[0]!, "Better").lines;
    expect(elbow(type(db, copy, isWork, "9").after)).toBe(27);
  });
  it("the mark never goes to the client and stays in the stored estimate; «Дублировать» and a template take none", () => {
    const doc = { ...newDoc(), options: [{ ...newDoc().options[0]!, lines: kept }] };
    expect(JSON.stringify(storedDoc(doc))).toContain('"linked"');
    expect(JSON.stringify(clientDoc(doc))).not.toMatch(/linked|source/);
    const l = kept.find(isElbow)!, dup = duplicateLine(kept, l.id, () => "dup")!;
    expect(dup.lines.find((x) => x.id === "dup")!.source?.linked).toBeUndefined();
    expect(JSON.stringify(toTemplateDoc(doc, true))).not.toContain("linked");
  });
});

describe("unit:gutterDownspoutCount5517 — not alike: which one went is not guessed", () => {
  it("one of nine goes into a drain (2 elbows and an offset): the outlet is sure, the elbows, offset and adapter depend on which", () => {
    const d = house(...of(8), drain), r = type(dbOf({ m: d }), make(d), isWork, "8");
    expect(r.change).toMatchObject({ outlet: "9 → 8", downspout: "90 → 80" });
    expect(Object.entries(r.depends).filter(([k]) => /elbow|offset|drain_adapter/.test(k)).map(([k, v]) => [k.replace(/[AB]$/, ""), v]).sort()).toEqual([["drain_adapter", "1 → 0|1"], ["elbow", "26 → 23|24"], ["offset", "1 → 0|1"]]);
    expect(sum(r.after, isElbow)).toBe(26);
  });
  it("all into a drain: 2 elbows, an offset, an adapter each", () => {
    const d = house(...of(4, drain)), r = type(dbOf({ m: d }), make(d), isWork, "3");
    expect(sum(r.after, isElbow)).toBe(6);
    expect([sum(r.after, (l) => /part=offset/.test(key(l))), sum(r.after, (l) => /drain_adapter/.test(key(l)))]).toEqual([3, 3]);
  });
  it("two sizes: the feet of one touch only its own; the installation of both — the outlets of each depend, the strap too", () => {
    const d = house(...of(3), ...of(2, { size: "3x4" })), db = dbOf({ m: d }), ls = make(d), big = (l: CustomLine) => isFeet(l) && /size=3x4/.test(key(l));
    const r = type(db, ls, big, "10");
    expect(sum(r.after, (l) => isElbow(l) && /size=3x4/.test(key(l)))).toBe(3);
    expect(sum(r.after, (l) => isElbow(l) && /size=2x3/.test(key(l)))).toBe(9);
    expect(sum(r.after, isWork)).toBe(4);
    const w = type(db, ls, isWork, "4");
    expect(w.after.filter((l) => isElbow(l) || isOutlet(l) || isFeet(l)).map((l) => l.quantity)).toEqual(ls.filter((l) => isElbow(l) || isOutlet(l) || isFeet(l)).map((l) => l.quantity));
  });
  it("two styles of one size: each its own", () => {
    const d = house(...of(3), ...of(2, { dsStyle: "plain", elbowBend: "ready" })), r = type(dbOf({ m: d }), make(d), (l) => isFeet(l) && /dsStyle=plain/.test(key(l)), "10");
    expect(sum(r.after, (l) => isElbow(l) && /dsStyle=corrugated/.test(key(l)))).toBe(9);
    expect(sum(r.after, isOutlet)).toBe(4);
  });
  it("storeys: the installation is by the storey — one of the 2nd is 20 ft; 20 ft of the common feet is one of the 2nd or two of the 1st — only the straps are sure, the rest is said", () => {
    const d = house(...of(3), ...of(2, { story: 2 })), db = dbOf({ m: d }), ls = make(d);
    const second = (l: CustomLine) => isWork(l) && /story=2/.test(key(l)), r = type(db, ls, second, "1");
    expect([sum(ls, isFeet), sum(r.after, isFeet), sum(r.after, isElbow), sum(r.after, isOutlet)]).toEqual([70, 50, 12, 4]);
    const f = type(db, ls, isFeet, "50");
    expect(f.change).toEqual({ ds_strap_made: "14 → 10", anchor: "14 → 10", screw10x1: "14 → 10" });
    expect(f.depends).toMatchObject({ elbowA: "15 → 9|12", outlet: "5 → 3|4", downspout: "2 → 1|2" });
    expect(f.ask!.noteKey).toBe("mod.gutters.dsCount.noteAny");
    // 10 ft can be only one of the 1st
    expect(sum(type(db, ls, isFeet, "60").after, isElbow)).toBe(12);
  });
  it("round ones, bent on site and an outlet with no downspout: counted by their own; the outlet alone is no downspout", () => {
    const round = house(...of(3, { shape: "round", size: "3", dsStyle: undefined })), a = type(dbOf({ m: round }), make(round), isWork, "2");
    expect(sum(a.after, isElbow)).toBe(6);
    const bent = house(...of(3, { dsStyle: "plain" })), b = type(dbOf({ m: bent }), make(bent), isWork, "2");
    expect(b.after.some(isElbow)).toBe(false);
    expect(sum(b.after, isOutlet)).toBe(2);
    const only = house(...of(2), { outletOnly: true }), c = type(dbOf({ m: only }), make(only), isWork, "1");
    expect([sum(make(only), isOutlet), sum(c.after, isOutlet)]).toEqual([3, 2]);
  });
  it("another wall, its own elbows, straps by the company's step — by the settings and the drawing, not a proportion", () => {
    const d = house(...of(3, { wall: "brick", elbows: [{ style: "A", qty: 4 }] })), settings = { rules: { dsFastenerSpacingFt: 3 } }, ls = make(d, "m", V, settings);
    const r = type(dbOf({ m: d }, settings), ls, isWork, "2"), two = new Map(make(house(...of(2, { wall: "brick", elbows: [{ style: "A", qty: 4 }] })), "m", V, settings).map((l) => [key(l), l.quantity]));
    expect(sum(r.after, isElbow)).toBe(8);
    for (const w of r.ws) { const l = r.after.find((x) => x.id === w.id)!; expect([key(l), l.quantity]).toEqual([key(l), two.get(key(l))]); }
  });
});

describe("unit:gutterDownspoutCount5517 — beside other lines", () => {
  const p = { name: () => "Old gutter system removal" };
  const put = (doc: Parameters<typeof docWithLines>[0], d: Drawing, m = "m") => docWithLines(doc, make(d, m) as never, m, () => newDoc(), [], `Gutters ${m}`, undefined, undefined, p);
  const nine = house(...of(9)), lines = (doc: ReturnType<typeof put>, o = 0) => doc.options[o]!.lines;
  it("two measurements in one estimate: only the lines of its own", () => {
    const other = house(...of(4)), ls = [...make(nine), ...make(other, "b")], r = type(dbOf({ m: nine, b: other }), ls, isWork, "8");
    expect(r.after.filter((l) => (l.source as unknown as LineSource).measurementId === "b")).toEqual(ls.filter((l) => (l.source as unknown as LineSource).measurementId === "b"));
    expect(sum(r.after, isElbow)).toBe(24 + 12);
  });
  it("the removal of the old gutter and its haul are not of it", () => {
    const d = house(...of(3, { tearOff: true })), r = type(dbOf({ m: d }), make(d), isWork, "2");
    expect(Object.keys({ ...r.change, ...r.depends, ...r.byHand }).filter((k) => /removal|haul/.test(k))).toEqual([]);
    expect(sum(r.after, (l) => /system_removal/.test(key(l)))).toBe(1);
  });
  it("«Обновить» after «Изменить», the drawing as it was: the person's numbers stay, all of them together; again — nothing", () => {
    const doc = put(undefined, nine), r = type(dbOf({ m: nine }), lines(doc) as CustomLine[], isWork, "8");
    let now = { ...doc, options: doc.options.map((o) => ({ ...o, lines: r.after })) } as typeof doc;
    for (let i = 0; i < 2; i++) now = put(now, nine);
    expect(lines(now).map((l) => [key(l), String(l.quantity)])).toEqual(r.after.map((l) => [key(l), String(l.quantity)]));
  });
  it("…the drawing brought to eight: the same numbers, once, and the module's again — the next change of the drawing goes into them", () => {
    const doc = put(undefined, nine), r = type(dbOf({ m: nine }), lines(doc) as CustomLine[], isWork, "8"), eight = house(...of(8));
    let now = put({ ...doc, options: doc.options.map((o) => ({ ...o, lines: r.after })) } as typeof doc, eight);
    expect([sum(lines(now), isElbow), sum(lines(now), isOutlet), sum(lines(now), isWork)]).toEqual([24, 8, 8]);
    expect(lines(now).map((l) => otherQty(l)).filter(Boolean)).toEqual([]);
    expect(lines(now).map((l) => l.description)).toEqual(make(eight).map((l) => l.description));
    now = put(now, house(...of(7)));
    expect([sum(lines(now), isElbow), sum(lines(now), isOutlet), sum(lines(now), isWork)]).toEqual([21, 7, 7]);
  });
  it("…the drawing brought to ten: the person's stay together, and each line says the drawing's", () => {
    const doc = put(undefined, nine), r = type(dbOf({ m: nine }), lines(doc) as CustomLine[], isWork, "8");
    const now = put({ ...doc, options: doc.options.map((o) => ({ ...o, lines: r.after })) } as typeof doc, house(...of(10)));
    expect([sum(lines(now), isElbow), sum(lines(now), isOutlet), sum(lines(now), isWork)]).toEqual([24, 8, 8]);
    expect(otherQty(lines(now).find(isElbow)! as CustomLine)).toBe("30");
  });
  it("«Обновить» after «Изменить» and «Оставить» keeps whose the numbers are: the next change asks for all of them; the drawing at ten — by ten", () => {
    const doc = put(undefined, nine), eight = type(dbOf({ m: nine }), lines(doc) as CustomLine[], isWork, "8").after, seven = type(dbOf({ m: nine }), eight, isWork, "7").now;
    const at = { ...doc, options: doc.options.map((o) => ({ ...o, lines: seven })) } as typeof doc;
    const a = type(dbOf({ m: nine }), lines(put(at, nine)) as CustomLine[], isWork, "9");
    expect([a.byHand, sum(a.after, isElbow)]).toEqual([{}, 27]);
    const ten = house(...of(10)), b = type(dbOf({ m: ten }), lines(put(at, ten)) as CustomLine[], isWork, "6");
    expect([b.byHand, sum(b.after, isElbow), sum(b.after, isOutlet)]).toEqual([{}, 18, 6]);
  });
  it("a draft of an older version is counted by the rules its lines were written with", () => {
    const ls = make(nine, "m", "17"), r = type(dbOf({ m: nine }), ls, isWork, "8"), eight = new Map(make(house(...of(8)), "m", "17").map((l) => [key(l), String(l.quantity)]));
    expect(r.ws.length).toBeGreaterThan(5);
    for (const w of r.ws) { const l = r.after.find((x) => x.id === w.id)!; expect([key(l), String(l.quantity)]).toEqual([key(l), eight.get(key(l))]); }
  });
});

it("unit:gutterDownspoutCount5517 — whatever is drawn and typed: a sure number is the count of every way it could be; no other line moves", () => {
  let seed = 5517;
  const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
  let asked = 0;
  for (let run = 0; run < 60; run++) {
    const kinds: Ds[] = [{}, drain, { size: "3x4" }, { story: 2 }, { dsStyle: "plain" }];
    const ds = Array.from({ length: 2 + rnd(5) }, () => kinds[rnd(rnd(2) ? 1 : kinds.length)]!), d = house(...ds), db = dbOf({ m: d }), ls = make(d);
    const work = ls.filter(isWork), at = work[rnd(work.length)]!, story = Number(/story=(\d)/.exec(key(at))![1]);
    if (Number(at.quantity) < 2) continue;
    const r = type(db, ls, (l) => l === at, String(Number(at.quantity) - 1));
    // each of the downspouts of that storey taken out in turn
    const each = ds.flatMap((x, i) => ((x.story ?? 1) === story ? [new Map(make({ ...d, downspouts: d.downspouts.filter((_, j) => j !== i) }).map((l) => [key(l), Number(l.quantity)]))] : []));
    for (const c of r.ask?.change ?? []) { asked++; for (const e of each) expect(e.get(key(ls.find((l) => l.id === c.id)!)) ?? 0).toBe(Number(c.to)); }
    for (const c of r.ask?.depends ?? []) expect([...new Set(each.map((e) => e.get(key(ls.find((l) => l.id === c.id)!)) ?? 0))].sort((a, b) => a - b).map(String)).toEqual(c.to);
    for (const [i, l] of r.after.entries()) if (!r.ws.some((w) => w.id === l.id)) expect(l).toEqual(ls[i]);
  }
  expect(asked).toBeGreaterThan(50);
});
