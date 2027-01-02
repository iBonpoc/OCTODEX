/** #5521 PR B: what one finger does on the canvas — only the picked or the held moves, the rest moves the drawing; the toast of a move and its «Вернуть». */
import { describe, expect, it } from "vitest";
import { hitTest, moveDs } from "../src/modules/gutters/canvas/edit";
import { grabRule, openingTool, type Tool } from "../src/modules/gutters/canvas/grab";
import { movedText } from "../src/modules/gutters/draw/movedText";
import { ru } from "../src/i18n/ru";
import type { Drawing } from "../src/modules/gutters/geometry";

const run = (id: string, a: [number, number], b: [number, number]) => ({ id, a, b, attrs: { story: 1 } });
const d = {
  runs: [run("w0", [0, 0], [240, 0]), run("w1", [240, 0], [240, 120])],
  downspouts: [{ id: "d0", runId: "w0", atIn: 60, shape: "rect", size: "2x3", dsStyle: "plain" }],
} as unknown as Drawing;
const t = ((k: string, p: Record<string, string | number> = {}) => (ru as Record<string, string>)[k]!.replace(/\{(\w+)\}/g, (_, x: string) => String(p[x]))) as Parameters<typeof movedText>[0];
const base = { held: false, picked: false, canSave: true };

describe("unit:gutterGrab — what a finger takes", () => {
  it("only the picked or the held moves — a gutter too (#5546, red before: the picked gutter did not go)", () => {
    for (const tool of ["line", "ds"] as Tool[]) {
      for (const hit of ["ds", "end", "run"] as const) {
        expect(grabRule({ ...base, tool, hit, held: true })).toBe("take");
        expect(grabRule({ ...base, tool, hit, picked: true })).toBe("take");
      }
      for (const hit of ["ds", "run"] as const) expect(grabRule({ ...base, tool, hit })).toBe("pan");
    }
    expect(grabRule({ ...base, tool: "ds", hit: "end" })).toBe("pan");
    expect(grabRule({ ...base, tool: "ds", hit: "end", ofPicked: true })).toBe("take");
    expect(grabRule({ ...base, tool: "ds", hit: null })).toBe("pan");
  });
  it("«Смотреть»: nothing is taken, held or picked (#5546, founder 30.12: «отключить все функции», red before)", () => {
    for (const hit of ["ds", "end", "run", null] as const) for (const held of [true, false]) for (const picked of [true, false]) expect(grabRule({ tool: "view", hit, held, picked, ofPicked: picked, canSave: true })).toBe("pan");
  });
  it("«Gutter» draws: over the empty place, on from an end nobody picked — of the picked gutter too", () => {
    expect(grabRule({ ...base, tool: "line", hit: null })).toBe("draw");
    expect(grabRule({ ...base, tool: "line", hit: null, held: true })).toBe("draw");
    expect(grabRule({ ...base, tool: "line", hit: "end" })).toBe("draw");
    expect(grabRule({ ...base, tool: "line", hit: "end", ofPicked: true })).toBe("draw");
  });
  it("an end that cannot be pulled — a straight joint — held: «Gutter» draws on from it, else the drawing goes (#5546, red before)", () => {
    expect(grabRule({ ...base, tool: "line", hit: "end", held: true, movable: false })).toBe("draw");
    expect(grabRule({ ...base, tool: "ds", hit: "end", held: true, movable: false })).toBe("pan");
  });
  it("С21–С23: a finger draws only after it stood still (#5707, founder 02.01.2027: «быстро, то Gutters не рисуется… остановился, а потом начал, то оно рисует», red before)", () => {
    const f = { ...base, tool: "line" as Tool, finger: true };
    for (const o of [{ hit: null }, { hit: "end" as const }, { hit: "end" as const, ofPicked: true }]) {
      expect(grabRule({ ...f, ...o, ready: false })).toBe("pan");
      expect(grabRule({ ...f, ...o, ready: true })).toBe("draw");
      expect(grabRule({ ...f, ...o, ready: true, held: true }), "however long it stood: an end nobody picked is drawn on from, never moved").toBe("draw");
      expect(grabRule({ ...f, ...o, finger: false }), "a mouse draws at once").toBe("draw");
    }
    expect(grabRule({ ...f, hit: "end", picked: true, ready: false }), "the picked end itself goes at once").toBe("take");
    for (const hit of ["run", "ds"] as const) { expect(grabRule({ ...f, hit, ready: true })).toBe("pan"); expect(grabRule({ ...f, hit, ready: true, held: true })).toBe("take"); expect(grabRule({ ...f, hit, picked: true, ready: false })).toBe("take"); }
    expect(grabRule({ ...f, tool: "ds", hit: "end", ready: true, held: true }), "«Downspout»: a held end goes, as before").toBe("take");
    expect(grabRule({ ...f, finger: false, hit: "end", held: true })).toBe("take");
    expect(grabRule({ ...f, hit: null, ready: false, canSave: false })).toBe("pan");
    expect(grabRule({ ...f, hit: null, ready: true, canSave: false })).toBe("draw");
  });
  it("without the right to save: a try — a gutter may be drawn, nothing that is there moves", () => {
    for (const tool of ["view", "line", "ds"] as Tool[]) for (const hit of [null, "ds", "end", "run"] as const) expect(grabRule({ tool, hit, held: true, picked: true, canSave: false })).toBe(tool === "line" && hit !== "ds" ? "draw" : "pan");
  });
  it("a ready drawing opens for looking, an empty one for drawing", () => {
    expect(openingTool(d)).toBe("view");
    expect(openingTool({ runs: [] })).toBe("line");
  });
  it("a corner does not take the gutter: the middle third is always the gutter itself (red before)", () => {
    // 10 ft at 3 px to a foot: 30 px long, a finger reaches 22 px
    const tol = 22 / (3 / 12);
    expect(hitTest({ ...d, downspouts: [] }, [240, 60], tol)).toEqual({ kind: "run", id: "w1" });
    expect(hitTest({ ...d, downspouts: [] }, [240, 20], tol)?.kind).toBe("end");
    expect(hitTest({ ...d, downspouts: [] }, [250, -10], tol)?.kind).toBe("end");
  });
});

describe("unit:gutterMoved — «… · Вернуть»", () => {
  const slid = moveDs(d, "d0", [84, 0]);
  it("says what moved and by how much", () => {
    expect(movedText(t, { kind: "ds", id: "d0", before: d }, d, slid, "ftin")).toBe("D1 сдвинут на 2′");
    const longer = { ...d, runs: [d.runs[0]!, { ...d.runs[1]!, b: [240, 144] }] } as Drawing;
    expect(movedText(t, { kind: "end", id: "w1", end: 1, before: d }, d, longer, "ftin")).toBe("Gutter №2: 10′ → 12′");
    expect(movedText(t, { kind: "ds", id: "d0", before: d }, d, d, "ftin")).toBe("");
    const aside = { ...d, runs: [{ ...d.runs[0]!, a: [0, 12], b: [240, 12] }, d.runs[1]!] } as Drawing;
    expect(movedText(t, { kind: "run", id: "w0", before: d, from: [0, 0], held: false, tol: 1 }, d, aside, "ftin")).toBe("Gutter №1 сдвинут");
  });
});
