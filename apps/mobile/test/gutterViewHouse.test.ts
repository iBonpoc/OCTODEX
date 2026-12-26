/**
 * #4500 (founder 16.12: «такими же карточками должно быть в замере»): «Что на доме» — a card a kind; open — each piece of it.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing } from "../src/modules/gutters/geometry";
import { houseCards } from "../src/modules/gutters/view/houseRows";
import { viewHelp } from "../src/modules/gutters/view/viewHelp";
import { measureSpec } from "../src/modules/gutters/view/spec";
import { plural, translate } from "../src/i18n/translate";
import { computeGutterParts } from "@octo/estimating-engine";
import { toMeasurement } from "../src/modules/gutters/geometry";

const t = (key: string, p?: Record<string, string | number>) => translate("ru", key as never, p);
const tn = (base: string, n: number, p?: Record<string, string | number>) => plural("ru", base as never, n, p);
// an L: two 5″ gutters joined by an outside corner, a 6″ gutter apart on the second storey; two downspouts, one with an extension
const D: Drawing = {
  runs: [
    { id: "r1", a: [0, 0], b: [240, 0], attrs: { ...DEFAULT_RUN_ATTRS, size: "5" } },
    { id: "r2", a: [240, 0], b: [240, 120], attrs: { ...DEFAULT_RUN_ATTRS, size: "5" } },
    { id: "r3", a: [1000, 0], b: [1360, 0], attrs: { ...DEFAULT_RUN_ATTRS, size: "6", story: 2 } },
  ],
  downspouts: [
    { ...DEFAULT_DS_ATTRS, id: "d1", runId: "r1", atIn: 12, bottom: { kind: "extension", lengthIn: 48 } },
    { ...DEFAULT_DS_ATTRS, id: "d2", runId: "r3", atIn: 12 },
  ],
};

describe("#4500: «Что на доме» — карточки", () => {
  const cards = houseCards(t as never, tn as never, measureSpec(D, []), "ftin");
  it("карточка на вид: gutter 5″, gutter 6″, downspout, углы — со счётом и длиной", () => {
    expect(cards.map((c) => c.key)).toEqual(["gutter-0", "gutter-1", "ds-0", "corners"]);
    expect(cards[0]).toMatchObject({ qty: "2 участка" }); // #4800: a gutter is pieces of the wall, not «шт»
    expect(cards[0]!.title).toMatch(/^Gutter · 5″ · K-Style/);
    expect(cards[1]!.title).toMatch(/^Gutter · 6″ · K-Style/);
    expect(cards[2]).toMatchObject({ qty: "2 шт" });
    // #4925 (founder 20.12): the corners by kind at once, under the name; the count on the right; nothing to open
    expect(cards[3]).toMatchObject({ title: "Углы", qty: "Наружные 1", figure: "1 шт", facts: [] });
  });
  it("раскрытая: каждый участок с длиной, этаж — только выше первого; downspout с низом; углы по видам", () => {
    expect(cards[0]!.facts.map((f) => f.label)).toEqual(["Gutter 1", "Gutter 2"]);
    expect(cards[0]!.facts.every((f) => /′/.test(f.value) && !/этаж/.test(f.value))).toBe(true);
    expect(cards[1]!.facts[0]!.value).toMatch(/этаж 2/);
    expect(cards[2]!.facts.map((f) => f.label)).toEqual(["Downspout 1", "Downspout 2"]);
    expect(cards[2]!.facts[0]!.value).toMatch(/Extension 4′/);
  });
  it("пустой чертёж — карточек нет", () => {
    expect(houseCards(t as never, tn as never, measureSpec({ runs: [], downspouts: [] }, []), "ftin")).toEqual([]);
  });
});

describe("#4800: «Что на доме» — участки, концы и сливы", () => {
  const spec = measureSpec(D, computeGutterParts(toMeasurement(D)).parts);
  const cards = houseCards(t as never, tn as never, spec, "ftin");
  it("желоба — «1 участок / 2 участка / 5 участков», не «шт»", () => {
    expect(tn("mod.gutters.view.housePieces", 1)).toBe("1 участок");
    expect(tn("mod.gutters.view.housePieces", 3)).toBe("3 участка");
    expect(tn("mod.gutters.view.housePieces", 5)).toBe("5 участков");
    expect(tn("mod.gutters.view.housePieces", 21)).toBe("21 участок");
    expect(cards.find((c) => c.key === "gutter-1")).toMatchObject({ qty: "1 участок" });
  });
  it("карточка «Концы, сливы и переходники» — последней: End Cap и Outlet, счёт движка; не раскрывается", () => {
    expect(cards.map((c) => c.key)).toEqual(["gutter-0", "gutter-1", "ds-0", "corners", "ends"]);
    const ends = cards.at(-1)!;
    const n = (part: string) => spec.parts.filter((x) => x.attrs.part === part).reduce((a, x) => a + Number(x.qty), 0);
    expect(n("end_cap")).toBeGreaterThan(0);
    expect(ends).toMatchObject({ title: "Концы, сливы и переходники", qty: [`End Cap ${n("end_cap")}`, ...(n("outlet") ? [`Outlet ${n("outlet")}`] : [])].join(" · "), facts: [] });
  });
  it("без деталей движка карточки концов нет (пустых карточек нет)", () => {
    expect(houseCards(t as never, tn as never, measureSpec(D, []), "ftin").some((c) => c.key === "ends")).toBe(false);
  });
});

describe("#4925: «Что на доме» — вариант A основателя", () => {
  it("углы: наружные и внутренние — видны сразу, по видам, наружные первыми", () => {
    // a notch: out, in, out (code-review #4925: the kinds named, not only counted)
    const U: Drawing = {
      runs: [
        { id: "a", a: [0, 0], b: [360, 0], attrs: { ...DEFAULT_RUN_ATTRS } },
        { id: "b", a: [360, 0], b: [360, 240], attrs: { ...DEFAULT_RUN_ATTRS } },
        { id: "c", a: [360, 240], b: [720, 240], attrs: { ...DEFAULT_RUN_ATTRS } },
        { id: "d", a: [720, 240], b: [720, 480], attrs: { ...DEFAULT_RUN_ATTRS } },
      ],
      downspouts: [],
    };
    const corners = houseCards(t as never, tn as never, measureSpec(U, []), "ftin").find((c) => c.key === "corners")!;
    expect(corners).toMatchObject({ qty: "Наружные 2 · Внутренние 1", figure: "3 шт", facts: [] });
  });
  it("переходники (Reducer) — в карточке концов, счёт движка", () => {
    const R: Drawing = { ...D, downspouts: [{ ...D.downspouts[0]!, reducers: [{ to: "2x3", qty: 2 }] } as never, D.downspouts[1]!] };
    const spec = measureSpec(R, computeGutterParts(toMeasurement(R)).parts);
    const n = spec.parts.filter((x) => x.attrs.part === "reducer").reduce((a, x) => a + Number(x.qty), 0);
    expect(n).toBe(2);
    expect(houseCards(t as never, tn as never, spec, "ftin").at(-1)!.qty).toMatch(/· Reducer 2$/);
  });
  it("слив на конце участка (End with Drop) — тоже в карточке, счёт движка", () => {
    const E: Drawing = { ...D, downspouts: [{ ...D.downspouts[0]!, atIn: 0, endOutlet: "start" } as never, D.downspouts[1]!] };
    const spec = measureSpec(E, computeGutterParts(toMeasurement(E)).parts);
    const n = spec.parts.filter((x) => x.attrs.part === "end_outlet").reduce((a, x) => a + Number(x.qty), 0);
    expect(n).toBeGreaterThan(0);
    expect(houseCards(t as never, tn as never, spec, "ftin").at(-1)!.qty).toMatch(new RegExp(`End with Drop ${n}`));
  });
  it("K-Style одного размера в двух цветах — одна карточка, общие футы; цвет — у каждого участка", () => {
    const C: Drawing = { runs: [D.runs[0]!, { ...D.runs[1]!, attrs: { ...D.runs[1]!.attrs, color: "brown" } }], downspouts: [] };
    const cards = houseCards(t as never, tn as never, measureSpec(C, []), "ftin").filter((c) => c.key.startsWith("gutter-"));
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: "Gutter · 5″ · K-Style", qty: "2 участка" });
    expect(cards[0]!.facts.every((f) => f.value.split(" · ").length >= 2)).toBe(true);
  });
  it("downspouts гладкий и ребристый одного размера — отдельными карточками", () => {
    const S: Drawing = { ...D, downspouts: [{ ...D.downspouts[0]!, dsStyle: "plain" } as never, { ...D.downspouts[1]!, dsStyle: "corrugated" } as never] };
    const cards = houseCards(t as never, tn as never, measureSpec(S, []), "ftin").filter((c) => c.key.startsWith("ds-"));
    expect(cards).toHaveLength(2);
    expect(cards[0]!.title).not.toBe(cards[1]!.title);
  });
});

describe("#4925: «?» замера — четыре части, по роли", () => {
  it("офис: где я · для чего · что делать · «Где настроить» — цены модуля", () => {
    const h = viewHelp(t as never, "director") as { body: string; to: { href: string; label: string } };
    expect(h.body).toMatch(/^Это замер:/);
    expect(h.body).toMatch(/«Что на доме»/);
    expect(h.body).toMatch(/«Править чертёж»/);
    expect(h.to).toMatchObject({ href: "/module/gutters/prices", label: "Где настроить: цены и прайс" });
  });
  it("мастер: без ссылки на цены и без «Поставить цены»", () => {
    const h = viewHelp(t as never, "tech");
    expect(typeof h).toBe("string");
    expect(h as string).not.toMatch(/Поставить цены|прайс/);
    expect(h as string).toMatch(/^Это замер:[\s\S]*«Что на доме»[\s\S]*«Править чертёж»/);
  });
});
