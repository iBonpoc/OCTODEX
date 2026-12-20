/**
 * #4500 (founder 16.12: «такими же карточками должно быть в замере»): «Что на доме» — a card a kind; open — each piece of it.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing } from "../src/modules/gutters/geometry";
import { houseCards } from "../src/modules/gutters/view/houseRows";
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
    expect(cards[0]!.title).toMatch(/^5″ K-Style/);
    expect(cards[1]!.title).toMatch(/^6″ K-Style/);
    expect(cards[2]).toMatchObject({ qty: "2 шт" });
    expect(cards[3]).toMatchObject({ title: "Углы", qty: "1 шт" });
    expect(cards[3]!.figure).toBeUndefined(); // the count once (design-review): no bare «1» where the lengths stand
  });
  it("раскрытая: каждый участок с длиной, этаж — только выше первого; downspout с низом; углы по видам", () => {
    expect(cards[0]!.facts.map((f) => f.label)).toEqual(["Gutter 1", "Gutter 2"]);
    expect(cards[0]!.facts.every((f) => /′/.test(f.value) && !/этаж/.test(f.value))).toBe(true);
    expect(cards[1]!.facts[0]!.value).toMatch(/этаж 2/);
    expect(cards[2]!.facts.map((f) => f.label)).toEqual(["Downspout 1", "Downspout 2"]);
    expect(cards[2]!.facts[0]!.value).toMatch(/Extension 4′/);
    expect(cards[3]!.facts).toEqual([{ label: "Наружные", value: "1 шт" }]);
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
  it("карточка «Концы и сливы» — последней: End Cap и Outlet, счёт движка", () => {
    expect(cards.map((c) => c.key)).toEqual(["gutter-0", "gutter-1", "ds-0", "corners", "ends"]);
    const ends = cards.at(-1)!;
    const n = (part: string) => spec.parts.filter((x) => x.attrs.part === part).reduce((a, x) => a + Number(x.qty), 0);
    expect(n("end_cap")).toBeGreaterThan(0);
    expect(ends).toMatchObject({ title: "Концы и сливы", qty: [`End Cap ${n("end_cap")}`, ...(n("outlet") ? [`Outlet ${n("outlet")}`] : [])].join(" · ") });
    expect(ends.facts).toEqual([
      { label: "End Cap", value: `${n("end_cap")} шт` },
      { label: "Outlet", value: `${n("outlet")} шт` },
    ]);
  });
  it("без деталей движка карточки концов нет (пустых карточек нет)", () => {
    expect(houseCards(t as never, tn as never, measureSpec(D, []), "ftin").some((c) => c.key === "ends")).toBe(false);
  });
});
