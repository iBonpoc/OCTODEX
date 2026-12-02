/** Spec 77 PR-1 (#3429): the corner's angle measured on site — the formulas, and the measure kept as it was taken (not rounded by the drawing). */
import { describe, expect, it } from "vitest";
import { setCornerAngle } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_RUN_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { angleFromMarks, cutDeg, CORNER_DEG_TOL } from "../src/modules/gutters/canvas/cornerAngle";
import { angleFromTriangle, cornerCut, findCorners, toMeasurement, type Drawing } from "../src/modules/gutters/geometry";

const corner = (len: number): Drawing => ({
  runs: [
    { id: "a", a: [0, 0], b: [240, 0], attrs: { ...DEFAULT_RUN_ATTRS } },
    { id: "b", a: [240, 0], b: [240, len], attrs: { ...DEFAULT_RUN_ATTRS } },
  ],
  downspouts: [],
});

describe("формулы замера на объекте (§4.1–4.2)", () => {
  it("отметки на стенах: L = 36″, между отметками c → угол 2·arcsin(c/2L), до 0,1°", () => {
    expect(angleFromMarks(36, 50.912)).toBe(90);
    expect(angleFromMarks(36, 49.6875)).toBe(87.3);
    expect(angleFromMarks(36, 66.519)).toBe(135);
  });
  it("наружный угол: отметки от продолжения стены — это поворот, угол = 180° − поворот", () => {
    expect(angleFromMarks(36, 50.912, true)).toBe(90);
    expect(angleFromMarks(36, 27.551, true)).toBe(135); // поворот 45°
  });
  it("С5: треугольник не сходится — null, угол не меняется", () => {
    expect(angleFromMarks(36, 80)).toBeNull();
    expect(angleFromMarks(0, 10)).toBeNull();
    expect(angleFromMarks(36, 0)).toBeNull();
    expect(angleFromTriangle(36, 36, 80)).toBeNull();
  });
  it("рез каждой детали — половина поворота, до 0,1°: 90° → 45°, 87,3° → 46,4°, 135° → 22,5°", () => {
    expect(cutDeg(90)).toBe(45);
    expect(cutDeg(87.3)).toBe(46.4);
    expect(cutDeg(135)).toBe(22.5);
    expect(cutDeg(120.4)).toBe(29.8);
  });
});

describe("замер не теряется рисунком (§4.3, С3)", () => {
  for (const len of [12, 24, 48, 120, 360]) {
    for (const want of [87.3, 92.6, 120.4]) {
      it(`второй желоб ${len}″, замер ${want}° → угол ${want}°, поворот ${(180 - want).toFixed(1)}°`, () => {
        const d = corner(len);
        const d2 = setCornerAngle(d, findCorners(d)[0]!, want);
        const f = findCorners(d2)[0]!;
        expect(cornerCut(d2, f).angleDeg).toBe(want); // exactly, no float tail (review PR-1 №2)
        expect(f.turnDeg).toBe(Math.round((180 - want) * 10) / 10);
      });
    }
  }
  it("замер записан на обоих желобах у их концов угла и не уходит в движок", () => {
    const d = corner(120);
    const d2 = setCornerAngle(d, findCorners(d)[0]!, 87.3);
    expect(d2.runs.find((r) => r.id === "a")!.attrs.cornerDeg).toEqual({ b: 87.3 });
    expect(d2.runs.find((r) => r.id === "b")!.attrs.cornerDeg).toEqual({ a: 87.3 });
    for (const r of toMeasurement(d2).runs) expect(r).not.toHaveProperty("cornerDeg");
  });
  it("ровно 90° по замеру (рисунок уже 90°) — тоже записан", () => {
    const d = corner(120);
    const d2 = setCornerAngle(d, findCorners(d)[0]!, 90);
    expect(d2.runs.find((r) => r.id === "a")!.attrs.cornerDeg).toEqual({ b: 90 });
  });
  it(`рисунок угла потом изменили руками больше чем на ${CORNER_DEG_TOL}° — замер устарел, верен рисунок`, () => {
    const d = corner(120);
    const d2 = setCornerAngle(d, findCorners(d)[0]!, 87.3);
    const moved: Drawing = { ...d2, runs: d2.runs.map((r) => (r.id === "b" ? { ...r, b: [300, 100] } : r)) };
    const f = findCorners(moved)[0]!;
    expect(f.turnDeg).toBe(Math.round(f.turnDeg)); // from the drawing, whole degrees as before
    expect(Math.abs(180 - f.turnDeg - 87.3)).toBeGreaterThan(CORNER_DEG_TOL);
  });
});

describe("ревью PR-1", () => {
  it("эркер 44,9° по замеру — угол ровно 44.9, без хвоста; вид угла — по замеру", () => {
    const d = corner(120);
    const d2 = setCornerAngle(d, findCorners(d)[0]!, 135.1);
    const f = findCorners(d2)[0]!;
    expect(cornerCut(d2, f).angleDeg).toBe(135.1);
    expect(f.kind).toBe("bay");
    const d3 = setCornerAngle(d, findCorners(d)[0]!, 44.9);
    expect(cornerCut(d3, findCorners(d3)[0]!).angleDeg).toBe(44.9);
  });
  it("замер только на одном желобе (новый желоб дорисован к старому концу) — не применяется, угол по рисунку", () => {
    const d = corner(120);
    const d2 = setCornerAngle(d, findCorners(d)[0]!, 88.5);
    const one: Drawing = { ...d2, runs: d2.runs.map((r) => (r.id === "b" ? { ...r, attrs: { ...DEFAULT_RUN_ATTRS } } : r)) };
    const f = findCorners(one)[0]!;
    expect(f.turnDeg).toBe(Math.round(f.turnDeg));
  });
  it("ранний выход: тот же замер на обоих — тот же рисунок; на втором другой — дописывается", () => {
    const d = corner(120);
    const d2 = setCornerAngle(d, findCorners(d)[0]!, 90);
    expect(setCornerAngle(d2, findCorners(d2)[0]!, 90)).toBe(d2);
    const odd: Drawing = { ...d2, runs: d2.runs.map((r) => (r.id === "b" ? { ...r, attrs: { ...r.attrs, cornerDeg: { a: 91 } } } : r)) };
    expect(setCornerAngle(odd, findCorners(odd)[0]!, 90).runs.find((r) => r.id === "b")!.attrs.cornerDeg).toEqual({ a: 90 });
  });
  it("замкнутый контур (квадрат): замер одного угла, соседние остаются 90°", () => {
    const sq: Drawing = { runs: [
      { id: "a", a: [0, 0], b: [240, 0], attrs: { ...DEFAULT_RUN_ATTRS } },
      { id: "b", a: [240, 0], b: [240, 240], attrs: { ...DEFAULT_RUN_ATTRS } },
      { id: "c", a: [240, 240], b: [0, 240], attrs: { ...DEFAULT_RUN_ATTRS } },
      { id: "e", a: [0, 240], b: [0, 0], attrs: { ...DEFAULT_RUN_ATTRS } },
    ], downspouts: [] };
    const f = findCorners(sq).find((k) => k.runs.some((x) => x.id === "a") && k.runs.some((x) => x.id === "b"))!;
    const t = setCornerAngle(sq, f, 92.6);
    const g = findCorners(t);
    const ab = g.find((k) => k.runs.some((x) => x.id === "a") && k.runs.some((x) => x.id === "b"))!;
    expect(cornerCut(t, ab).angleDeg).toBe(92.6);
    const ae = g.find((k) => k.runs.some((x) => x.id === "a") && k.runs.some((x) => x.id === "e"))!;
    expect(ae.turnDeg).toBe(90);
  });
});

describe("сохранение рисунка (правило 16)", () => {
  it("замер угла переживает запись и чтение рисунка, угол тот же", () => {
    const d = corner(24);
    const d2 = setCornerAngle(d, findCorners(d)[0]!, 87.3);
    const back = fromElements(JSON.parse(JSON.stringify(toElements(d2, "m"))));
    expect(back.runs.find((r) => r.id === "a")!.attrs.cornerDeg).toEqual({ b: 87.3 });
    expect(cornerCut(back, findCorners(back)[0]!).angleDeg).toBe(87.3);
  });
});

describe("С4: старый рисунок без замера — как раньше (правило 16)", () => {
  it("угол и поворот из рисунка, целые градусы", () => {
    const d = corner(120);
    const f = findCorners(d)[0]!;
    expect(f.turnDeg).toBe(90);
    expect(cornerCut(d, f).angleDeg).toBe(90);
  });
});
