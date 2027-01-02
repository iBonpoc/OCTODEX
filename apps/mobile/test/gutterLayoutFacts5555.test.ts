/** #5555, PR 1: the numbers on the client's page — from the estimate's lines alone; and where the drawing and the lines do not agree */
import { dec, type CustomLine } from "@octo/estimating-engine";
import { describe, expect, it } from "vitest";
import type { EstimateDoc } from "../src/data/types";
import { clearLine, replaceLine } from "../src/features/estimateRows";
import type { LineSource, ModuleLine } from "../src/modules/gutters/estimate";
import type { Drawing } from "../src/modules/gutters/geometry";
import { dsRange, layoutDiffs, layoutFacts, type OnPage } from "../src/modules/gutters/view/layoutFacts";
import { A, B, docOf, house } from "./gutterPhotoHouses";

type Line = ModuleLine & { source: LineSource };
const lines = (doc: EstimateDoc, i = 0) => doc.options[i]!.lines as Line[];
const by = (doc: EstimateDoc, has: string) => lines(doc).filter((l) => l.source.key.split("|").includes(has));
/** the estimate after a person's hand: null — the line is out */
const edit = (doc: EstimateDoc, has: string, f: (l: Line) => Partial<CustomLine> | null): EstimateDoc => {
  expect(by(doc, has).length).toBeGreaterThan(0);
  return { ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.flatMap((l) => { if (!(l as Line).source?.key.split("|").includes(has)) return [l]; const x = f(l as Line); return x ? [{ ...l, ...x }] : []; }) })) } as EstimateDoc;
};
const NONE: OnPage & { none: true } = { none: true, runs: new Set(), ds: new Set(), corners: new Set(), optional: new Set(), feet: new Map(), proven: false };
/** the numbers of the page and, from the other function, what is for the sender */
const one = (doc: EstimateDoc, d: Drawing, id = "m1") => { const f = layoutFacts(doc, id, d).options[0]!; return { ...f.in, opt: f.optional, page: f.page ?? { ...NONE }, ...layoutDiffs(doc, id, d)[0]! }; };
/** a thing of the catalog, as «Заменить» puts it in */
const thing = (name: string, unit = "ft") => ({ id: "c", name, group: "material", quantity: "1", unit, unitPriceCents: 900, catalogItemId: "cat1" }) as unknown as Line;
const prefab = (d: Drawing): Drawing => ({ ...d, runs: d.runs.map((r) => ({ ...r, attrs: { ...r.attrs, cornerMethod: { a: "prefab" as const, b: "prefab" as const } } })) });
/** the sum of the lines, counted here by hand */
const sum = (ls: readonly Line[]) => ls.reduce((n, l) => n.add(String(l.quantity)), dec(0)).toNumber();

describe("unit:gutterLayoutFacts5555", () => {
  it("дом A из одобренного макета: 238 ft (86 + 152), downspout 6 · 90 ft, углов 8 — 7 и 1; каждое число — сумма строк сметы", () => {
    const doc = docOf(A), f = one(doc, A);
    expect(f.gutter!.ft).toBe(238);
    expect(f.gutter!.kinds).toHaveLength(1);
    expect(f.gutter!.kinds[0]!.attrs).toMatchObject({ profile: "k", size: "5", material: "aluminum", color: "white" });
    expect(f.floors).toEqual([{ story: 1, ft: 86 }, { story: 2, ft: 152 }]);
    expect(f.downspouts).toMatchObject({ count: 6, ft: 90, floors: [{ story: 1, count: 3, nos: [1, 2, 3] }, { story: 2, count: 3, nos: [4, 5, 6] }] });
    expect(f.corners).toEqual({ count: 8, outside: 7, inside: 1 });
    expect([f.removal, f.guard, f.diffs]).toEqual([undefined, [], []]);
    expect([f.gutter!.ft, f.downspouts!.ft, f.downspouts!.count, f.corners!.count]).toEqual(["part=gutter", "part=downspout", "work=downspout", "work=corner_cut"].map((k) => sum(by(doc, k))));
  });

  it("дом B: три этажа, D1–D9, 22 угла — 18 и 4", () => {
    const f = one(docOf(B), B);
    expect(f.floors).toEqual([{ story: 1, ft: 119 }, { story: 2, ft: 188 }, { story: 3, ft: 92 }]);
    expect([f.gutter!.ft, f.downspouts!.ft, f.downspouts!.count]).toEqual([399, 170, 9]);
    expect(f.downspouts!.floors.map((x) => dsRange(x.nos!))).toEqual(["D1–D3", "D4–D7", "D8–D9"]);
    expect(f.corners).toEqual({ count: 22, outside: 18, inside: 4 });
    expect(dsRange([5, 1, 2, 3])).toBe("D1–D3, D5");
  });

  it("строку изменили руками — число спорит с рисунком: на странице его нет, отправителю — расхождение", () => {
    const f = one(edit(docOf(A), "part=gutter", () => ({ quantity: "250" })), A);
    expect([f.gutter!.ft, f.gutter!.kinds[0]!.ft, f.page.proven]).toEqual([undefined, undefined, false]);
    // the storeys are 238 together: they would not add up to what is written over them
    expect(f.floors).toEqual([{ story: 1 }, { story: 2 }]);
    expect(f.diffs).toEqual([{ what: "gutter", drawing: 238, lines: 250 }]);
  });

  it("этажи не сошлись с итогом из-за округления вверх — этажи без футов, расхождения нет", () => {
    // 20′ 6″ and 10′ 6″: a line of 31 ft, the storeys — 21 and 11
    const d = house([[1, false, [[0, 0], [20.5, 0]]], [2, false, [[0, 40], [10.5, 40]]]]), f = one(docOf(d), d);
    expect(f.gutter!.ft).toBe(31);
    expect(f.floors).toEqual([{ story: 1 }, { story: 2 }]);
    expect(f.diffs).toEqual([]);
    // an estimate of before the whole feet: the feet as drawn, they do add up
    const old = one(docOf(d, "m1", "17"), d);
    expect([old.gutter!.ft, old.floors, old.diffs]).toEqual([31, [{ story: 1, ft: 20.5 }, { story: 2, ft: 10.5 }], []]);
  });

  it("outside / inside — только когда их сумма равна строке; куплённые углы — те же углы", () => {
    const f = one(edit(docOf(A), "work=corner_cut", () => ({ quantity: "6" })), A);
    expect([f.corners, f.page.corners.size, f.page.proven]).toEqual([{}, 0, false]);
    expect(f.diffs).toEqual([{ what: "corners", drawing: 8, lines: 6 }]);
    const bought: Drawing = { ...A, runs: A.runs.map((r) => ({ ...r, attrs: { ...r.attrs, cornerMethod: { a: "prefab" as const, b: "prefab" as const } } })) };
    const doc = docOf(bought);
    expect(by(doc, "part=miter").length).toBeGreaterThan(0);
    expect(one(doc, bought)).toMatchObject({ corners: { count: 8, outside: 7, inside: 1 }, diffs: [] });
  });

  it("скрытые и нулевые строки не выводятся; скрытая — не расхождение; скрытая с ценой видна, как в движке", () => {
    const hid = one(edit(docOf(A), "work=corner_cut", () => ({ clientVisible: false, unitPriceCents: 0 })), A);
    expect([hid.corners, hid.diffs]).toEqual([undefined, []]);
    expect(one(edit(docOf(A), "work=corner_cut", () => ({ clientVisible: false, unitPriceCents: 500 })), A).corners?.count).toBe(8);
    for (const quantity of ["0", "", "abc", "-3"]) {
      const f = one(edit(docOf(A), "work=corner_cut", () => ({ quantity })), A);
      expect([f.corners, f.diffs]).toEqual([undefined, [{ what: "corners", drawing: 8, lines: 0 }]]);
    }
    // the storeys' lines hidden: the total stays, the storeys say no feet
    const work = one(edit(docOf(A), "work=install", () => ({ clientVisible: false, unitPriceCents: 0 })), A);
    expect([work.gutter!.ft, work.floors, work.diffs]).toEqual([238, [{ story: 1 }, { story: 2 }], []]);
  });

  it("«на выбор» — своим набором чисел, в числа сметы не входит; нулей нет", () => {
    const f = one(edit(edit(docOf(A), "part=gutter", () => ({ optional: true })), "work=install", () => ({ optional: true })), A);
    expect([f.gutter, f.opt.gutter?.ft]).toEqual([undefined, 238]);
    const c = one(edit(docOf(A), "work=corner_cut", () => ({ optional: true, selected: true })), A);
    expect([c.corners, c.opt.corners, c.diffs, [...c.page.corners].every((id) => c.page.optional.has(id))]).toEqual([undefined, { count: 8, outside: 7, inside: 1 }, [], true]);
    const ds = one(edit(docOf(A), "work=downspout", (l) => (l.source.key.includes("story=2") ? { optional: true } : {})), A);
    expect([ds.downspouts!.count, ds.downspouts!.floors]).toEqual([3, [{ story: 1, count: 3, nos: [1, 2, 3] }]]);
    expect([ds.opt.downspouts!.count, ds.opt.downspouts!.floors]).toEqual([3, [{ story: 2, count: 3, nos: [4, 5, 6] }]]);
    expect(JSON.stringify([f.opt, c.opt, ds.opt, ds.downspouts])).not.toMatch(/:0[,}]/);
  });

  it("«на выбор» у каждого вида строк — ни одна не попадает в числа сметы", () => {
    const d: Drawing = { runs: A.runs.map((r) => ({ ...r, attrs: { ...r.attrs, guardsIn: 1e4, guardType: "mesh", tearOff: true } })), downspouts: A.downspouts.map((x, i) => (i ? x : { ...x, chain: true as const })) } as Drawing;
    const all = one(docOf(d), d), f = one({ ...docOf(d), options: docOf(d).options.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, optional: true })) })) } as EstimateDoc, d);
    expect(Object.keys(all).filter((k) => ["gutter", "downspouts", "rainChain", "corners", "removal", "splashGuard"].includes(k))).toHaveLength(6);
    expect([f.gutter, f.floors, f.downspouts, f.rainChain, f.corners, f.removal, f.guard, f.splashGuard]).toEqual([undefined, [], undefined, undefined, undefined, undefined, [], undefined]);
    expect(f.opt).toEqual({ gutter: all.gutter, floors: all.floors, downspouts: all.downspouts, rainChain: all.rainChain, corners: all.corners, removal: true, guard: all.guard, splashGuard: all.splashGuard });
  });

  it("Rain Chain: одна в смете, другая на выбор — футы не складываются", () => {
    const d: Drawing = { ...A, downspouts: A.downspouts.map((x, i) => (i ? x : { ...x, chain: true as const })) }, doc = docOf(d), c = by(doc, "part=rain_chain")[0]!;
    const f = one({ ...doc, options: [{ ...doc.options[0]!, lines: [...doc.options[0]!.lines, { ...c, id: "more", quantity: "7", optional: true }] }] } as EstimateDoc, d);
    expect([f.rainChain!.ft, f.opt.rainChain!.ft, f.page.proven]).toEqual([Number(c.quantity), undefined, false]);
  });

  it("на чертеже — только то, что в смете: этажа нет — нет ни его линий, ни его D; «на выбор» — отдельным набором", () => {
    const second = A.runs.filter((r) => r.attrs.story === 2).map((r) => r.id), all = one(docOf(A), A).page;
    expect([all.runs.size, all.ds.size, all.optional.size, all.corners.size, all.proven]).toEqual([A.runs.length, 6, 0, 8, true]);
    // the drawing of the first storey alone gives the lines; the whole drawing is what is shown to the client
    const first = docOf({ runs: A.runs.filter((r) => r.attrs.story === 1), downspouts: A.downspouts.slice(0, 3) }), low = one(first, A).page;
    expect([[...low.runs].some((id) => second.includes(id)), [...low.ds], low.proven]).toEqual([false, ["d1", "d2", "d3"], true]);
    const both = { ...first, options: [{ ...first.options[0]!, lines: [...first.options[0]!.lines, ...docOf({ runs: A.runs.filter((r) => r.attrs.story === 2), downspouts: [] }).options[0]!.lines.map((l) => ({ ...l, id: `x${l.id}`, optional: true }))] }] } as EstimateDoc;
    const mix = one(both, A).page;
    expect([mix.runs.size, [...mix.optional].filter((id) => mix.runs.has(id)).sort(), mix.ds.size]).toEqual([A.runs.length, second.sort(), 3]);
  });

  it("соответствие не доказано: строка скрыта, заменена, в другой единице, другой длины, работа этажа убрана", () => {
    const p = (has: string, f: Parameters<typeof edit>[2]) => one(edit(docOf(A), has, f), A).page;
    expect(p("part=gutter", () => ({ clientVisible: false, unitPriceCents: 0 })).proven).toBe(false);
    expect(p("part=gutter", () => ({ name: "Copper" })).proven).toBe(false);
    expect(p("part=gutter", () => ({ unit: "ea" })).proven).toBe(false);
    expect(p("part=gutter", () => ({ quantity: "250" })).proven).toBe(false);
    expect(p("work=downspout", () => ({ quantity: "2" })).proven).toBe(false);
    expect(p("work=corner_cut", () => ({ quantity: "6" })).proven).toBe(false);
    const c = p("work=corner_cut", () => null);
    expect([c.corners.size, c.proven]).toEqual([0, true]);
    // hidden from the client, but paid for: it stands on the drawing
    expect(p("part=gutter", () => ({ clientVisible: false, unitPriceCents: 0 })).runs.size).toBe(A.runs.length);
  });

  it("какие линии входят, строки не говорят — страницы нет, а не весь дом; мастеру — причина", () => {
    const no = (doc: EstimateDoc, d: Drawing = A) => [layoutFacts(doc, "m1", d).options[0]!.page, layoutDiffs(doc, "m1", d)[0]!.diffs.find((x) => x.what === "noPage")];
    const why = (w: "empty" | "lines") => [null, { what: "noPage", why: w }];
    // the gutter of both storeys is in the material, the work of one of them is out
    expect(no(edit(docOf(A), "work=install", (l) => (l.source.key.includes("story=2") ? null : {})))).toEqual(why("lines"));
    expect(no(edit(docOf(A), "part=gutter", () => ({ quantity: "100" })))).toEqual(why("lines"));
    expect(no(edit(docOf(A), "part=gutter", () => ({ optional: true })))).toEqual(why("lines"));
    // drawn on after the estimate: the page would show what it has not
    expect(no(docOf({ ...A, runs: A.runs.filter((r) => r.id !== "r3-0"), downspouts: A.downspouts.slice(0, 2) }))).toEqual(why("lines"));
    expect(no({ ...docOf(A), options: [{ ...docOf(A).options[0]!, lines: [] }] } as EstimateDoc)).toEqual(why("empty"));
  });

  it("другие gutters в смете — другого замера, от руки, в футах: не доказано, мастер предупреждён; покраска — ничего не меняет", () => {
    const doc = docOf(A), add = (...x: object[]) => one({ ...doc, options: [{ ...doc.options[0]!, lines: [...doc.options[0]!.lines, ...x] }] } as EstimateDoc, A), hand = (name: string, unit: string, o: object = {}) => ({ id: "h", name, group: "labor", quantity: "40", unit, unitPriceCents: 900, ...o });
    const other = (x: object) => { const f = add(x); return [f.page.proven, f.diffs.filter((y) => y.what === "otherGutters").length]; };
    for (const x of [hand("Porch run", "ft"), hand("Porch run", "LF"), hand("Extra gutter", "ea"), hand("Водосток гаража", "шт"), hand("Canaleta del garaje", "ea"), ...lines(docOf(B, "m2")).filter((l) => /part=gutter|work=install|work=downspout|part=downspout/.test(l.source.key))]) expect(other(x), JSON.stringify(x)).toEqual([false, 1]);
    for (const x of [hand("House painting", "job"), hand("Painting", "sq ft"), hand("Extra gutter", "ea", { clientVisible: false, unitPriceCents: 0 }), hand("", "ft", { unitPriceCents: 0 })]) expect(other(x), JSON.stringify(x)).toEqual([true, 0]);
  });

  it("состав не сошёлся — не доказано: работа без материала и наоборот, футы downspout, Rain Chain короче, splash guard; мастеру — расхождение", () => {
    const f = (doc: EstimateDoc, d: Drawing = A) => { const x = one(doc, d); return { x, said: [x.page.proven, x.diffs.map((y) => y.what)] as const }; };
    const work = f(edit(docOf(A), "part=gutter", () => null));
    expect([work.said, work.x.page.runs.size]).toEqual([[false, ["gutter"]], A.runs.length]);
    expect(f(edit(docOf(A), "work=install", () => null)).said).toEqual([false, ["gutterFloor", "gutterFloor"]]);
    expect(f(edit(docOf(A), "part=downspout", () => null)).said).toEqual([false, ["downspoutFt"]]);
    // the work of one storey's downspouts is out, the feet are of all of them: three D stand there, «90 ft» does not
    const b = f(edit(docOf(A), "work=downspout", (l) => (l.source.key.includes("story=2") ? null : {})));
    expect([b.said, [...b.x.page.ds], b.x.downspouts!.count, b.x.downspouts!.ft, b.x.downspouts!.floors.flatMap((y) => y.nos)]).toEqual([[false, ["downspouts", "downspoutFloor"]], ["d1", "d2", "d3"], 3, undefined, [1, 2, 3]]);
    const ft = f(edit(docOf(A), "part=downspout", () => ({ quantity: "45" })));
    expect([ft.said, ft.x.page.ds.size, ft.x.downspouts!.ft, ft.x.downspouts!.count]).toEqual([[false, ["downspoutFt"]], 6, undefined, 6]);
    const d: Drawing = { ...A, downspouts: A.downspouts.map((x, i) => (i > 1 ? x : { ...x, chain: true as const })) }, c = f(edit(docOf(d), "part=rain_chain", () => ({ quantity: "10" })), d);
    expect(f(docOf(d), d).said).toEqual([true, []]);
    expect([c.said, c.x.rainChain, c.x.page.ds.size]).toEqual([[false, ["rainChain"]], { nos: [] }, 4]);
    const sp = f(edit(docOf(A), "part=splash_guard", () => ({ quantity: "3" })));
    expect([sp.said, sp.x.splashGuard]).toEqual([[false, ["splashGuard"]], {}]);
  });

  it("Gutter Guard и splash guard на выбор для gutter, который в смете: число есть, фразе не мешают", () => {
    const d: Drawing = { ...A, runs: A.runs.map((r) => ({ ...r, attrs: { ...r.attrs, ...(r.attrs.story === 2 ? { guardsIn: 1e4, guardType: "mesh" } : {}) } })) } as Drawing;
    const f = one(edit(edit(docOf(d), "part=guard_run", () => ({ optional: true })), "part=splash_guard", () => ({ optional: true })), d);
    expect([f.guard, f.opt.guard, f.opt.splashGuard, f.page.proven, f.diffs]).toEqual([[], [expect.objectContaining({ ft: 152, stories: [2] })], { count: 1 }, true, []]);
  });

  it("правила компании: длина downspout считается ими, как и строки сметы", () => {
    const rules = { dsPerStory: false, storyHeightIn: 132 }, doc = docOf(A), said = layoutDiffs(doc, "m1", A, { rules })[0]!.diffs[0]!, n = said.what === "downspoutFt" ? said.drawing : 0;
    const own = edit(doc, "part=downspout", () => ({ quantity: String(n) }));
    expect([n > 0, n === 90]).toEqual([true, false]);
    expect([layoutFacts(own, "m1", A).options[0]!.page!.proven, layoutFacts(own, "m1", A, { rules }).options[0]!.page!.proven]).toEqual([false, true]);
    expect(layoutDiffs(own, "m1", A, { rules })[0]!.diffs).toEqual([]);
  });

  it("строку заменили («Заменить» хранит source): её имя и число, без свойств прежней, этажа и вида угла; расхождение названо", () => {
    const f = one(edit(docOf(A), "part=gutter", (l) => replaceLine(l, thing("Copper gutter 6″"))), A);
    expect(f.gutter).toMatchObject({ ft: 238, kinds: [{ name: "Copper gutter 6″", attrs: {}, ft: 238 }] });
    expect(JSON.stringify(f.gutter)).not.toContain("white");
    expect(f.diffs).toEqual([expect.objectContaining({ what: "replaced", now: "Copper gutter 6″" })]);
    // in another unit it is no gutter at all
    const box = one(edit(docOf(A), "part=gutter", (l) => replaceLine(l, thing("Dumpster", "ea"))), A);
    expect([box.gutter, box.diffs.map((x) => x.what)]).toEqual([undefined, ["replaced", "gutter"]]);
    // whose storey the other work is, is not known
    const work = one(edit(docOf(A), "story=2", (l) => (l.source.key.includes("work=install") ? replaceLine(l, thing("Steep roof install")) : {})), A);
    expect(work.floors).toEqual([{ story: 1 }, { story: 2 }]);
    const cut = one(edit(docOf(A), "work=corner_cut", (l) => replaceLine(l, thing("Corner, special", "ea"))), A);
    expect([cut.corners, cut.diffs.map((x) => x.what)]).toEqual([{ count: 8 }, ["replaced"]]);
  });

  it("в строке сменили единицу, имя прежнее — её число не футы и не штуки: на странице его нет, отправитель предупреждён", () => {
    const ds = one(edit(docOf(A), "part=downspout", () => ({ quantity: "6", unit: "ea" })), A);
    expect([ds.downspouts!.ft, ds.downspouts!.kinds, ds.downspouts!.count]).toEqual([undefined, [], 6]);
    expect(ds.diffs).toEqual([expect.objectContaining({ what: "replaced", unit: { was: "ft", now: "ea" } }), { what: "downspoutFt", drawing: 90, lines: 0 }]);
    const g = one(edit(docOf(A), "part=gutter", () => ({ quantity: "1", unit: "job" })), A);
    expect([g.gutter, g.diffs.map((x) => x.what)]).toEqual([undefined, ["replaced", "gutter"]]);
  });

  it("«lf», «LF», «FT » — те же футы: строка не заменена, число на странице есть", () => {
    for (const unit of ["lf", "LF", "FT ", "ft."]) {
      const f = one(edit(docOf(A), "part=gutter", () => ({ unit })), A);
      expect([f.gutter?.ft, f.gutter?.kinds[0]!.attrs.profile, f.diffs], unit).toEqual([238, one(docOf(A), A).gutter!.kinds[0]!.attrs.profile, []]);
    }
    expect(one(edit(docOf(A), "part=gutter", () => ({ unit: "ea" })), A).gutter).toBeUndefined();
  });

  it("часть строк вида скрыта за $0 — его числа нет: «3» при шести на рисунке неправда; отправитель предупреждён", () => {
    const hide = { clientVisible: false as const, unitPriceCents: 0 }, doc = docOf(A);
    const ds = one(edit(doc, "work=downspout", (l) => (l.source.key.includes("story=2") ? hide : {})), A), hid = by(doc, "work=downspout").filter((l) => l.source.key.includes("story=2")).map((l) => l.id);
    expect([ds.downspouts!.count, ds.downspouts!.floors, ds.downspouts!.ft]).toEqual([undefined, [], 90]);
    expect(ds.diffs).toEqual([{ what: "partHidden", part: "dsWork", lines: hid }]);
    // two kinds of gutter, one hidden: no total, no feet of the other, no feet of the storeys
    const two: Drawing = { ...A, runs: A.runs.map((r, i) => (i ? r : { ...r, attrs: { ...r.attrs, color: "bronze" } })) } as Drawing;
    const g = one(edit(docOf(two), "part=gutter", (l) => (l.source.key.includes("bronze") ? hide : {})), two);
    expect([g.gutter!.ft, g.gutter!.kinds.map((k) => k.ft), g.floors.some((x) => x.ft !== undefined)]).toEqual([undefined, [undefined], false]);
    expect(g.diffs).toEqual([expect.objectContaining({ what: "partHidden", part: "gutter" })]);
    const d = prefab(A), c = one(edit(docOf(d), "corner=in", () => hide), d);
    expect([c.corners, c.diffs.map((x) => x.what)]).toEqual([{}, ["partHidden"]]);
  });

  it("часть строк вида в другой единице — тоже без числа, расхождение названо строкой", () => {
    const f = one(edit(docOf(A), "work=downspout", (l) => (l.source.key.includes("story=2") ? { quantity: "1", unit: "job" } : {})), A);
    expect([f.downspouts!.count, f.downspouts!.floors]).toEqual([undefined, []]);
    expect(f.diffs).toEqual(expect.arrayContaining([expect.objectContaining({ what: "replaced", unit: { was: "ea", now: "job" } })]));
  });

  it("переименовали работу downspout одного этажа — всего штук как в строках, по этажам не говорим", () => {
    const f = one(edit(docOf(A), "work=downspout", (l) => (l.source.key.includes("story=2") ? { name: "Second floor downspouts" } : {})), A);
    expect([f.downspouts!.count, f.downspouts!.floors]).toEqual([6, []]);
    expect(f.diffs.some((x) => x.what === "replaced")).toBe(true);
  });

  it("очищенная строка (без имени и цены) — не строка, как в сумме сметы; без имени, но с ценой — строка", () => {
    const f = one(edit(docOf(A), "part=gutter", (l) => clearLine(l)), A);
    expect([f.gutter, f.diffs, f.others]).toEqual([undefined, [{ what: "gutter", drawing: 238, lines: 0 }], 0]);
    expect(one(edit(docOf(A), "part=gutter", (l) => ({ ...clearLine(l), unitPriceCents: 900 })), A).gutter!.ft).toBe(238);
  });

  it("куплённые углы сами говорят, какие они: не сошлись с чертежом — только общее число, расхождение — по видам", () => {
    const d = prefab(A), f = one(edit(docOf(d), "part=miter", (l) => ({ quantity: l.source.key.includes("corner=in") ? "2" : "6" })), d);
    expect(f.corners).toEqual({ count: 8 });
    expect(f.diffs).toEqual([{ what: "cornerKind", corner: "in", drawing: 1, lines: 2 }, { what: "cornerKind", corner: "out", drawing: 7, lines: 6 }]);
    // as many as are marked, or no number at all
    expect(one(edit(docOf(d), "corner=out", () => ({ quantity: "9" })), d)).toMatchObject({ corners: {}, page: { proven: false } });
    // a bay corner's key does not say whether it is outside: as drawn, while the two agree
    const bay = prefab(house([[1, true, [[0, 0], [14, 0], [17, -3], [23, -3], [26, 0], [40, 0], [40, 24], [0, 24]]]]));
    expect(one(docOf(bay), bay)).toMatchObject({ corners: { count: 8 }, diffs: [] });
    expect(one(edit(docOf(bay), "corner=bay", () => ({ quantity: "5" })), bay).corners).toEqual({});
  });

  it("guard другого вида, футов столько же — расхождение", () => {
    const g: Drawing = { ...A, runs: A.runs.map((r) => ({ ...r, attrs: { ...r.attrs, guardsIn: 1e4, guardType: "mesh" } })) };
    const f = one(edit(docOf(g), "part=guard_run", (l) => ({ source: { ...l.source, key: l.source.key.replace("mesh", "foam") } })), g);
    expect(f.diffs).toEqual([{ what: "guardKind", drawing: 238, lines: 238 }]);
  });

  it("в числах для клиента нет ни расхождений, ни счёта чужих строк", () => {
    const f = layoutFacts(edit(docOf(A), "part=gutter", () => ({ quantity: "250" })), "m1", A);
    expect(Object.keys(f).sort()).toEqual(["options", "same"]);
    expect(JSON.stringify(f)).not.toMatch(/diffs|others|drawing/);
  });

  it("битые числа чертежа отсекаются: остальное посчитано, ошибки нет", () => {
    const bad: Drawing = { runs: [...A.runs, { ...A.runs[0]!, id: "nan", a: [NaN, 0] }], downspouts: [...A.downspouts, { ...A.downspouts[0]!, id: "dn", atIn: NaN }, { ...A.downspouts[0]!, id: "dm", runId: "nan" }] };
    expect(one(docOf(A), bad)).toMatchObject({ gutter: { ft: 238 }, floors: [{ story: 1, ft: 86 }, { story: 2, ft: 152 }], corners: { count: 8, outside: 7, inside: 1 }, diffs: [] });
  });

  it("два вида gutter — по строке на вид; снятие без футов; guard с этажом; splash guard", () => {
    const d: Drawing = { ...A, runs: A.runs.map((r) => ({ ...r, attrs: { ...r.attrs, ...(r.attrs.story === 1 ? { size: "6" as const } : { guardsIn: 1e4, guardType: "mesh" }), tearOff: true } })) };
    const f = one(docOf(d), d);
    expect(f.gutter!.kinds.map((k) => [k.attrs.size, k.ft]).sort()).toEqual([["5", 152], ["6", 86]]);
    expect(f.gutter!.ft).toBe(238);
    expect(f.removal).toBe(true);
    expect(f.guard).toMatchObject([{ ft: 152, stories: [2], attrs: { guard: "mesh" } }]);
    expect(f.splashGuard).toEqual({ count: 1 });
    expect(f.diffs).toEqual([]);
    // the one removal of the option is written for another measurement and counts this one too (#5457)
    const doc = edit(docOf(d), "work=system_removal", (l) => ({ source: { ...l.source, measurementId: "m2", removal: { m1: { s: 1, n: "Removal" }, m2: { s: 1, n: "Removal" } } } }));
    expect(one(doc, d)).toMatchObject({ removal: true, others: 0, diffs: [] });
    expect(one(edit(doc, "work=system_removal", () => null), d)).toMatchObject({ diffs: [{ what: "removal", drawing: 1, lines: 0 }] });
    // the guard's feet are a person's: whose storeys they are is not known
    const g = one(edit(docOf(d), "part=guard_run", () => ({ quantity: "100" })), d);
    expect([g.guard[0]!.ft, g.guard[0]!.stories, g.diffs]).toEqual([undefined, undefined, [{ what: "guard", drawing: 152, lines: 100 }]]);
  });

  it("good / better: числа каждого варианта свои; одинаковые — `same`", () => {
    const doc = docOf(A), copy = structuredClone(doc.options[0]!);
    const two = { ...doc, options: [doc.options[0]!, { ...copy, id: "o2", name: "Better" }] } as EstimateDoc;
    expect(layoutFacts(two, "m1", A).same).toBe(true);
    const worse = edit({ ...doc, options: [{ ...copy, id: "o2" }] } as EstimateDoc, "part=gutter", (l) => ({ source: { ...l.source, key: l.source.key.replace("color=white", "color=bronze") } }));
    const f = layoutFacts({ ...doc, options: [doc.options[0]!, worse.options[0]!] } as EstimateDoc, "m1", A);
    expect([f.same, f.options.map((o) => o.in.gutter!.kinds[0]!.attrs.color)]).toEqual([false, ["white", "bronze"]]);
    // as many feet of another kind
    expect(layoutDiffs({ ...doc, options: [doc.options[0]!, worse.options[0]!] } as EstimateDoc, "m1", A).map((o) => o.diffs)).toEqual([[], [{ what: "gutterKind", drawing: 238, lines: 238 }]]);
  });

  it("строки без source и чужого замера в числа не идут, только считаются; своих строк нет — ничего, кроме расхождений", () => {
    const doc = docOf(A), bare = { ...doc, options: [{ ...doc.options[0]!, lines: [...doc.options[0]!.lines, { id: "h", name: "Gutter 5″", group: "material", quantity: "40", unit: "ft", unitPriceCents: 900 }, ...docOf(B, "m2").options[0]!.lines.slice(0, 1)] }] } as EstimateDoc;
    const f = one(bare, A);
    expect([f.gutter!.ft, f.others, f.diffs.map((x) => x.what)]).toEqual([238, 2, ["otherGutters"]]);
    const none = one(doc, A, "m9");
    expect([none.gutter, none.downspouts, none.corners, none.guard]).toEqual([undefined, undefined, undefined, []]);
    expect(none.diffs.map((x) => x.what)).toEqual(["noPage", "gutter", "gutterFloor", "gutterFloor", "downspouts", "downspoutFloor", "downspoutFloor", "downspoutFt", "corners", "splashGuard", "otherGutters"]);
  });

  it("чертёж уменьшили после сметы: числа с ним спорят — на странице их нет, расхождения — по этажам", () => {
    const doc = docOf(A), d: Drawing = { ...A, downspouts: A.downspouts.slice(0, 5), runs: A.runs.filter((r) => r.id !== "r3-0") };
    const f = one(doc, d);
    expect([f.gutter!.ft, f.downspouts!.count]).toEqual([undefined, undefined]);
    expect(f.diffs).toEqual(expect.arrayContaining([
      { what: "gutter", drawing: 216, lines: 238 }, { what: "gutterFloor", story: 1, drawing: 64, lines: 86 },
      { what: "downspouts", drawing: 4, lines: 6 }, { what: "downspoutFloor", story: 1, drawing: 2, lines: 3 }, { what: "downspoutFloor", story: 2, drawing: 2, lines: 3 },
    ]));
    expect(f.downspouts!.floors.every((x) => x.nos === undefined)).toBe(true);
  });

  it("снимаемая линия и outlet без трубы — не downspout и не футы; Rain Chain — своей строкой со своим номером", () => {
    const d: Drawing = { runs: A.runs.map((r) => (r.id === "r3-0" ? { ...r, attrs: { ...r.attrs, install: false as const } } : r)), downspouts: A.downspouts.map((x, i) => (i === 0 ? { ...x, chain: true as const } : i === 5 ? { ...x, outletOnly: true as const } : x)) };
    const f = one(docOf(d), d);
    expect(f.diffs).toEqual([]);
    expect([f.gutter!.ft, f.removal, f.rainChain!.nos, f.downspouts!.floors.map((x) => x.nos)]).toEqual([216, true, [1], [[2], [4, 5]]]);
  });
});
