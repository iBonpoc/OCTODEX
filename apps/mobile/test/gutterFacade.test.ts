/**
 * #4419 (founder 13.12 on #4327): the drawing's parts are the house's sides. A gutter may carry the side it hangs on (`attrs.facade`);
 * a panel of the sheet is named by the sides of its gutters when all of them have one, else it stays «Участок N»; the word is the
 * reader's language (rule 7). The side never reaches the engine (strict catalogMatch) and never goes to the next gutters drawn.
 */
import { describe, expect, it } from "vitest";
import type { DocPrim } from "../src/features/docPages";
import { tFor } from "../src/i18n/translate";
import { toMeasurement, type DrawnRun, type Drawing, type P } from "../src/modules/gutters/geometry";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { panelTitles, runsText, sidesLabel } from "../src/modules/gutters/draw/facade";
import { patchRun } from "../src/modules/gutters/canvas/toolDefaults";
import { MODULE_CHOICES } from "../src/modules/gutters/settings";
import { setRunAttrs } from "../src/modules/gutters/canvas/edit";
import { diffElements, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { drawingPrint as DP } from "@octo/design-tokens";
import type { Facade } from "../src/modules/gutters/draw/facade";

const base = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const r = (id: string, a: P, b: P, facade?: Facade): DrawnRun => ({ id, a, b, attrs: facade ? { ...base, facade } : base });
const ft = (n: number, i = 0) => n * 12 + i;
const en = tFor("en"), ru = tFor("ru"), es = tFor("es");
const stamp = { company: "Test Gutters LLC", address: "12 Oak St", date: "12/16/2026", rough: false };
const texts = (items: DocPrim[]) => items.filter((p): p is Extract<DocPrim, { t: "x" }> => p.t === "x").map((p) => p.s);

/** a house of one contour (four walls) and a far small contour (a garage) — two panels */
const house = (f: (Facade | undefined)[]): Drawing => ({
  runs: [
    r("a", [0, 0], [ft(250, 4), 0], f[0]),
    r("b", [ft(300), 0], [ft(334, 5), 0], f[1]),
    r("c", [ft(334, 5), 0], [ft(334, 5), ft(25, 4)], f[2]),
    r("d", [ft(334, 5), ft(25, 4)], [ft(321), ft(25, 4)], f[3]),
  ],
  downspouts: [],
});

describe("sidesLabel", () => {
  it("every gutter named: the sides in the order Front, Back, Left, Right, each once", () => {
    expect(sidesLabel([r("a", [0, 0], [1, 0], "left"), r("b", [0, 0], [1, 0], "front"), r("c", [0, 0], [1, 0], "left")], en)).toBe("Front, Left");
  });
  it("one gutter not named, or none: no name — a part is not named by some of its gutters", () => {
    expect(sidesLabel([r("a", [0, 0], [1, 0], "front"), r("b", [0, 0], [1, 0])], en)).toBeNull();
    expect(sidesLabel([], en)).toBeNull();
    expect(sidesLabel([{ attrs: { facade: "garage" } }], en)).toBeNull();
  });
  it("the reader's language (rule 7)", () => {
    const g = [r("a", [0, 0], [1, 0], "front")];
    expect(sidesLabel(g, ru)).toBe("Передняя");
    expect(sidesLabel(g, es)).toBe("Frente");
  });
});

describe("panelTitles", () => {
  const runs = house(["back", "front", "front", "front"]).runs;
  it("named panels say their sides; others stay «Section N»", () => {
    expect(panelTitles(runs, [[0], [1, 2, 3]], en, true)).toEqual(["Back · gutters 1", "Front · gutters 2–4"]);
    const half = house(["back", "front", undefined, "front"]).runs;
    expect(panelTitles(half, [[0], [1, 2, 3]], en, true)).toEqual(["Back · gutters 1", "Section 2 · gutters 2–4"]);
  });
  it("two panels of the same sides keep their number", () => {
    const same = house(["front", "front", "front", "front"]).runs;
    expect(panelTitles(same, [[0], [1, 2, 3]], en, true)).toEqual(["Front · section 1 · gutters 1", "Front · section 2 · gutters 2–4"]);
  });
  it("one panel: no title unless named (the sheet as before)", () => {
    expect(panelTitles(house([]).runs, [[0, 1, 2, 3]], en, false)).toEqual([null]);
    expect(panelTitles(runs, [[0, 1, 2, 3]], en, false)).toEqual(["Front, Back · gutters 1–4"]);
  });
  it("a title wider than the sheet is shortened: the sides alone, or «Section N» for two parts of the same sides", () => {
    const all = house(["front", "back", "left", "right"]).runs.map((x, i) => (i ? x : { ...x, attrs: { ...x.attrs, facade: "front" as const } }));
    const four = [...all, ...house(["back", "left", "right", "front"]).runs.map((x) => ({ ...x, id: x.id + "2" }))];
    const narrow = (s: string) => s.length <= 20;
    expect(panelTitles(four, [[0, 1, 2, 3], [4, 5, 6, 7]], es, true, narrow)).toEqual(["Sección 1 · gutters 1–4", "Sección 2 · gutters 5–8"]);
    expect(panelTitles(all, [[0, 1, 2, 3]], es, false, narrow)).toEqual(["Frente, Atrás, Izquierda, Derecha"]);
  });
  it("runsText: a row — «1–4», else a list", () => {
    expect(runsText([1, 2, 3])).toBe("1–3");
    expect(runsText([1, 3])).toBe("1, 3");
    expect(runsText([5])).toBe("5");
  });
});

describe("the sheet", () => {
  it("named: «Back», «Front» instead of «Section N»; unnamed: as before", () => {
    const named = texts(blueprint(house(["back", "front", "front", "front"]), en, stamp).items);
    expect(named).toEqual(expect.arrayContaining(["Back · gutters 1", "Front · gutters 2–4"]));
    expect(named.filter((x) => /^Section/.test(x))).toHaveLength(0);
    const plain = texts(blueprint(house([]), en, stamp).items);
    expect(plain.filter((x) => /^Section \d/.test(x))).toHaveLength(2);
  });
  it("one contour named: its title shows, the drawing moves down under it (no text on the title row)", () => {
    const one: Drawing = { runs: house(["front", "front", "right", "back"]).runs.slice(1), downspouts: [] };
    const plain: Drawing = { runs: house([]).runs.slice(1), downspouts: [] };
    const s = blueprint(one, en, stamp), p = blueprint(plain, en, stamp);
    expect(texts(s.items)).toContain("Front, Back, Right · gutters 1–3");
    expect(texts(p.items).some((x) => x.includes("gutters"))).toBe(false);
    expect(s.h).toBeGreaterThan(p.h);
  });
});

describe("the sheet's width (code review #4419)", () => {
  it("es, a square house of four sides on the narrowest sheet: the title stays inside the frame", () => {
    const sq: Drawing = {
      runs: [r("a", [0, 0], [ft(40), 0], "front"), r("b", [ft(40), 0], [ft(40), ft(30)], "right"), r("c", [ft(40), ft(30)], [0, ft(30)], "back"), r("d", [0, ft(30)], [0, 0], "left")],
      downspouts: [],
    };
    const s = blueprint(sq, es, stamp, DP.sheetW / 3);
    const title = s.items.filter((p): p is Extract<DocPrim, { t: "x" }> => p.t === "x" && p.s.startsWith("Frente"));
    expect(title).toHaveLength(1);
    expect(title[0]!.x + title[0]!.s.length * title[0]!.fs * 0.6, title[0]!.s).toBeLessThanOrEqual(s.w - DP.margin / 2);
  });
});

describe("the side is the drawing's only", () => {
  it("«Не указана» takes it off: the row is saved without it and reads back without it", () => {
    const d = house(["front", "front", "front", "front"]);
    const off = setRunAttrs(d, "a", { facade: undefined });
    const before = toElements(d, "m1"), after = toElements(off, "m1");
    const diff = diffElements(before, after);
    expect(diff.save.map((x) => x.id)).toEqual(["a"]);
    const back = fromElements(after).runs.find((x) => x.id === "a")!;
    expect(back.attrs.facade).toBeUndefined();
    expect(fromElements(before).runs.find((x) => x.id === "a")!.attrs.facade).toBe("front");
  });
  it("never sent to the engine", () => {
    const m = toMeasurement(house(["front", "front", "front", "front"]));
    for (const run of m.runs) expect(run).not.toHaveProperty("facade");
  });
  it("«Новые — так же» does not pass it to the next gutters", () => {
    const nd = patchRun(MODULE_CHOICES, {}, { ...base, facade: "front" });
    expect(nd.run).not.toHaveProperty("facade");
  });
});
