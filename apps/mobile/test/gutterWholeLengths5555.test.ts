/** #5555: the lengths on the client's drawing add up to the numbers printed under it: of the whole, of each kind of gutter, of each storey */
import { dec, wholeFt } from "@octo/estimating-engine";
import { describe, expect, it } from "vitest";
import type { EstimateDoc } from "../src/data/types";
import { tFor } from "../src/i18n/translate";
import type { Drawing, DrawnRun } from "../src/modules/gutters/geometry";
import { layoutFacts } from "../src/modules/gutters/view/layoutFacts";
import { photoPages } from "../src/modules/gutters/view/photoPage";
import { wholeLengths, type WallLength } from "../src/modules/gutters/view/wholeLengths";
import { docOf, house } from "./gutterPhotoHouses";

const wall = (id: string, ft: number | string, o: Partial<WallLength> = {}): WallLength => ({ id, ft: dec(ft), byPhoto: true, line: "a", floor: "1", ...o });
const got = (ws: readonly WallLength[]) => { const m = wholeLengths(ws); return ws.map((w) => m.get(w.id)); };
/** the sum as it is read off the page: a length by hand is as it was entered */
const total = (ws: readonly WallLength[], of: readonly WallLength[] = ws) => { const m = wholeLengths(ws); return of.reduce((n, w) => n.add(m.get(w.id) ?? w.ft), dec(0)); };
const real = (ws: readonly WallLength[]) => ws.reduce((n, w) => n.add(w.ft), dec(0));

describe("unit:gutterWholeLengths5555", () => {
  it("недостающие футы — тем, у кого остаток больше; каждая ближе фута к настоящей", () => {
    // 10.2 + 20.7 + 5.4 + 8.9 = 45.2 → 46; each up by itself would be 47
    expect(got([wall("1", 10.2), wall("2", 20.7), wall("3", 5.4), wall("4", 8.9)])).toEqual([10, 21, 6, 9]);
  });

  it("ни одного участка, один участок, целые футы", () => {
    expect(wholeLengths([]).size).toBe(0);
    expect(got([wall("1", 26.1)])).toEqual([27]);
    expect(got([wall("1", 26)])).toEqual([26]);
    // a trace of adding up is no foot
    expect(got([wall("1", "26.0001"), wall("2", "9.9999")])).toEqual([26, 10]);
  });

  it("поровну остатки (.5): футы — первым по чертежу, всегда одним и тем же", () => {
    const ws = [1, 2, 3, 4, 5].map((n) => wall(String(n), n + 10.5));
    expect(got(ws)).toEqual([12, 13, 14, 14, 15]);
    expect(total(ws).toNumber()).toBe(68); // 67.5
    expect(got(ws)).toEqual(got(ws));
  });

  it("вписанные руками не меняются: целые — сумма ровно итог, с дюймами — вверх до фута тот же итог", () => {
    const ws = [wall("h", 30, { byPhoto: false }), wall("1", 10.4), wall("2", 11.4)];
    expect([...wholeLengths(ws).keys()]).toEqual(["1", "2"]);
    expect(total(ws).toNumber()).toBe(52); // 51.8
    const inches = [wall("h", 26.5, { byPhoto: false }), wall("1", 10.4), wall("2", 11.4)]; // 48.3 → 49
    expect(wholeLengths(inches).has("h")).toBe(false);
    expect(total(inches).toNumber()).toBe(48.5);
    expect(wholeFt(total(inches)).toNumber()).toBe(49);
    expect(wholeLengths([wall("h", 26.5, { byPhoto: false })]).size).toBe(0);
  });

  it("стена короче фута берёт фут первой: «0′» на чертеже нет", () => {
    expect(got([wall("1", 10.9), wall("2", 0.3), wall("3", 7.2)])).toEqual([11, 1, 7]); // 18.4 → 19
  });

  it("разные gutter: сходится каждый вид и каждый этаж", () => {
    const ws = [wall("1", 10.6, { line: "a", floor: "1" }), wall("2", 10.5, { line: "a", floor: "2" }), wall("3", 7.6, { line: "b", floor: "1" }), wall("4", 7.7, { line: "b", floor: "2" }), wall("5", 3.1, { line: "b", floor: "2" })];
    for (const [k, v, n] of [["line", "a", 22], ["line", "b", 19], ["floor", "1", 19], ["floor", "2", 22]] as const) expect(total(ws, ws.filter((w) => w[k] === v)).toNumber(), `${k} ${v}`).toBe(n);
  });

  it("сто домов: сумма сходится всегда — по видам, по этажам, где они сами складываются в итог; никто не дальше фута", () => {
    let seed = 7, floorsKept = 0;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let h = 0; h < 400; h++) {
      const kinds = 1 + Math.floor(rnd() * 3), storeys = 1 + Math.floor(rnd() * 3);
      const ws = Array.from({ length: 1 + Math.floor(rnd() * 20) }, (_, i) => wall(String(i), dec(12 + Math.floor(rnd() * 600)).div(12).toString(), { line: `k${Math.floor(rnd() * kinds)}`, floor: `s${Math.floor(rnd() * storeys)}`, byPhoto: rnd() > 0.15 }));
      const m = wholeLengths(ws), group = (by: "line" | "floor") => [...new Set(ws.map((w) => w[by]))].map((k) => ws.filter((w) => w[by] === k));
      for (const g of group("line")) expect(wholeFt(total(ws, g)).toNumber(), `${h}`).toBe(wholeFt(real(g)).toNumber());
      for (const w of ws) if (w.byPhoto) expect(Math.abs(m.get(w.id)! - w.ft.toNumber()), `${h} ${w.id}`).toBeLessThan(1); else expect(m.has(w.id)).toBe(false);
      const sum = (gs: WallLength[][]) => gs.reduce((n, g) => n + wholeFt(real(g)).toNumber(), 0);
      if (ws.every((w) => w.byPhoto) && sum(group("line")) === sum(group("floor"))) { floorsKept++; for (const g of group("floor")) expect(total(ws, g).toNumber(), `${h} floor`).toBe(wholeFt(real(g)).toNumber()); }
    }
    expect(floorsKept).toBeGreaterThan(30);
  });
});

describe("unit:gutterWholeLengths5555 на странице", () => {
  const t = tFor("en") as Parameters<typeof photoPages>[0];
  /** walls with inches, as a photo gives them */
  const L = house([[2, true, [[10.3, 10.1], [52.7, 10.1], [52.7, 41.6], [34.4, 41.6], [34.4, 34.9], [10.3, 34.9]]], [1, false, [[12.2, 38], [12.2, 47.7], [32.9, 47.7], [32.9, 38]]]], [[12.2, 40, 1], [52.7, 14, 2]]);
  const frame = { x: 0, y: 0, w: 64 * 12, h: 56 * 12 };
  const run = (d: Drawing, f: (r: DrawnRun, i: number) => DrawnRun): Drawing => ({ ...d, runs: d.runs.map(f) });
  const pages = (d: Drawing, doc: EstimateDoc = docOf(d)) => photoPages(t, doc, "m1", d, frame);
  const feet = (s: string) => { const m = /^(\d+)′(?: (\d+)″)?$/.exec(s); if (!m) throw new Error(s); return Number(m[1]) + Number(m[2] ?? 0) / 12; };
  type Sheet = ReturnType<typeof pages>[number]["phone"];
  /** every length of a sheet: on the drawing and in the list of those that had no place, by the storey's colour */
  const said = (s: Sheet) => [
    ...s.items.flatMap((i) => (i.t === "word" && !i.full && i.ink !== "downspout" ? [{ ink: i.ink as string, ft: feet(i.s) }] : [])),
    ...(s.parts ?? []).flatMap((p) => p.rows.flatMap((r) => (r.value && r.sign?.t === "line" ? [{ ink: r.sign.ink as string, ft: feet(r.value) }] : []))),
  ];
  const sum = (xs: { ft: number }[]) => Math.round(xs.reduce((n, x) => n + x.ft, 0) * 1e4) / 1e4;
  const printed = (d: Drawing, doc?: EstimateDoc) => pages(d, doc)[0]!.parts[0]!.rows.map((r) => Number(r.value?.replace(" ft", "")));

  it("телефон и бумага: подписи складываются в напечатанный итог и в этажи под ним", () => {
    const pg = pages(L)[0]!, rows = printed(L), up = L.runs.reduce((n, r) => n + Math.ceil(Math.round(Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1])) / 12), 0);
    expect(up).toBeGreaterThan(rows[0]!); // each up by itself: more than is printed
    for (const s of [pg.phone, pg.paper]) {
      const xs = said(s);
      expect(xs).toHaveLength(L.runs.length);
      expect(sum(xs)).toBe(rows[0]);
      if (!Number.isNaN(rows[1])) expect([sum(xs.filter((x) => x.ink === "story1")), sum(xs.filter((x) => x.ink === "story2"))]).toEqual(rows.slice(1, 3));
    }
  });

  it("два вида gutter в смете: сходится каждый", () => {
    const d = run(L, (r, i) => (i % 2 ? { ...r, attrs: { ...r.attrs, color: "black" } } : r)), f = layoutFacts(docOf(d), "m1", d).options[0]!, of = (odd: number) => d.runs.filter((_, i) => i % 2 === odd).reduce((n, r) => n + f.page!.feet.get(r.id)!, 0);
    expect(f.in.gutter!.kinds).toHaveLength(2);
    expect([of(0), of(1)].sort()).toEqual(f.in.gutter!.kinds.map((k) => k.ft).sort());
    expect(sum(said(pages(d)[0]!.phone))).toBe(f.in.gutter!.ft);
  });

  it("вписанная руками стоит как вписана, итог держат остальные", () => {
    const d = run(L, (r, i) => { if (i) return r; const { byPhoto: _b, ...hand } = r; return { ...hand, lengthIn: 42 * 12 + 5 }; }), s = pages(d)[0]!.phone;
    expect(s.items.some((i) => i.t === "word" && i.s === "42′ 5″") || JSON.stringify(s.parts).includes("42′ 5″")).toBe(true);
    expect(Math.ceil(sum(said(s)))).toBe(printed(d)[0]);
  });

  it("итог в смете поправлен руками: длины — по чертежу, как были", () => {
    const doc = docOf(L), more = { ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.name.startsWith("gutter.") ? { ...l, quantity: String(Number(l.quantity) + 5) } : l)) })) } as EstimateDoc;
    expect(printed(L, more)[0]).toBe(printed(L)[0]! + 5);
    expect(said(pages(L, more)[0]!.phone)).toEqual(said(pages(L)[0]!.phone));
  });
});
