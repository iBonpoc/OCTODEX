/** #5521 PR B: what one finger does on the canvas — only the picked or the held moves, the rest moves the drawing; the toast of a move and its «Вернуть». */
import { describe, expect, it } from "vitest";
import { hitTest, moveBack, moveDs } from "../src/modules/gutters/canvas/edit";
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
  it("only the picked or the held moves, with every tool", () => {
    for (const tool of ["view", "line", "ds"] as Tool[]) {
      expect(grabRule({ ...base, tool, hit: "ds" })).toBe("pan");
      expect(grabRule({ ...base, tool, hit: "ds", picked: true })).toBe("take");
      for (const hit of ["ds", "end", "run"] as const) expect(grabRule({ ...base, tool, hit, held: true })).toBe("take");
    }
    for (const tool of ["view", "ds"] as Tool[]) {
      expect(grabRule({ ...base, tool, hit: "end" })).toBe("pan");
      expect(grabRule({ ...base, tool, hit: "end", picked: true })).toBe("take");
      expect(grabRule({ ...base, tool, hit: "run", picked: true })).toBe("pan");
      expect(grabRule({ ...base, tool, hit: null })).toBe("pan");
    }
  });
  it("«Gutter» draws — on from the end of the picked one too; only «Gutter» does", () => {
    for (const hit of [null, "run", "end"] as const) expect(grabRule({ ...base, tool: "line", hit, picked: hit === "end" })).toBe("draw");
    expect(grabRule({ ...base, tool: "line", hit: null, held: true })).toBe("draw");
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
  it("«Вернуть» puts back the move and keeps what was done after it", () => {
    expect(moveBack(slid, d, slid)).toBe(d);
    const later = { ...slid, runs: [...slid.runs, run("w2", [240, 120], [0, 120])], downspouts: slid.downspouts.map((s) => ({ ...s, size: "3x4" })) } as Drawing;
    const back = moveBack(later, d, slid);
    expect(back.runs.map((r) => r.id)).toEqual(["w0", "w1", "w2"]);
    expect(back.downspouts[0]).toMatchObject({ atIn: 60, size: "3x4" });
    // moved again since: the newer place stays
    expect(moveBack(moveDs(slid, "d0", [120, 0]), d, slid).downspouts[0]!.atIn).toBe(120);
  });
  it("what the program put with the move goes, what it took comes back", () => {
    const after = { ...slid, downspouts: [{ ...slid.downspouts[0]!, id: "auto" }] } as Drawing, now = { ...after, runs: [...after.runs, run("w2", [240, 120], [0, 120])] } as Drawing;
    expect(moveBack(now, d, after).downspouts.map((s) => s.id)).toEqual(["d0"]);
  });
});
