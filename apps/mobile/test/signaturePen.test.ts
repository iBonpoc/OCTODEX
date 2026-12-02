/**
 * The spring pen (S15, #2215; rule 27 а): no jump, the end kept, a tap is a dot, the same strokes at 60 and 120 Hz,
 * corners rounded but never overshot far, deterministic; the stored format is what the ink parses.
 */
import { describe, expect, it } from "vitest";
import { PEN, penEnd, penMove, penStart, strokeController, strokePath, type Pt } from "../src/features/signaturePen";
import { parseStrokes, undoStroke } from "../src/features/signatureInk";

/** a finger along f(t), t ∈ [0, 1], over `ms`, reported at `hz` */
function draw(f: (t: number) => Pt, ms: number, hz: number): Pt[] {
  const n = Math.round((ms / 1000) * hz);
  const pen = penStart(f(0));
  for (let i = 1; i <= n; i++) penMove(pen, f(i / n), 1 / hz);
  penEnd(pen, f(1));
  return pen.points;
}
const line = (t: number): Pt => ({ x: 20 + 300 * t, y: 80 });
/** an L: right, then down — a sharp corner at (200, 40) */
const corner = (t: number): Pt => (t < 0.5 ? { x: 40 + 320 * t, y: 40 } : { x: 200, y: 40 + 200 * (t - 0.5) });
const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const maxStep = (pts: Pt[]) => pts.slice(1).reduce((m, p, i) => Math.max(m, d(p, pts[i]!)), 0);

describe("signaturePen", () => {
  it("starts under the finger and ends exactly where it left", () => {
    const pts = draw(line, 400, 60);
    expect(pts[0]).toEqual(line(0));
    expect(pts[pts.length - 1]).toEqual(line(1));
  });

  it("no jump: no step longer than the finger moves in one frame", () => {
    const pts = draw(line, 400, 60);
    const frame = 300 / ((400 / 1000) * 60);
    expect(maxStep(pts)).toBeLessThanOrEqual(frame * 1.6);
  });

  it("a stalled frame does not make a jump (dt is clamped)", () => {
    const pen = penStart({ x: 0, y: 0 });
    penMove(pen, { x: 300, y: 0 }, 5);
    // a 5 s hang counts as MAX_DT: the pen takes only that many steps and stays short of the finger
    expect(pen.n).toBe(Math.round(PEN.MAX_DT / PEN.STEP));
    expect(pen.x).toBeLessThan(300);
  });

  it("a tap is a dot (one point → a zero-length line)", () => {
    const pen = penStart({ x: 50, y: 60 });
    penEnd(pen, { x: 50, y: 60 });
    expect(pen.points).toHaveLength(1);
    expect(strokePath(pen.points)).toBe("M50.0 60.0 L50.0 60.0 ");
  });

  it("the same stroke at 60 and 120 Hz lands on the same line", () => {
    const a = draw(corner, 600, 60);
    const b = draw(corner, 600, 120);
    for (const p of a) expect(Math.min(...b.map((q) => d(p, q)))).toBeLessThan(4);
  });

  it("rounds the sharp corner, but does not overshoot it far", () => {
    const pts = draw(corner, 600, 60);
    // rounded: no point sits on the corner itself
    expect(Math.min(...pts.map((p) => d(p, { x: 200, y: 40 })))).toBeGreaterThan(0.5);
    // not far past the corner to the right
    expect(Math.max(...pts.map((p) => p.x))).toBeLessThan(200 + 12);
  });

  it("deterministic: the same events give the same points", () => {
    expect(draw(corner, 500, 60)).toEqual(draw(corner, 500, 60));
  });

  it("writes about as many points as a finger reports (not 240 a second)", () => {
    const pts = draw(line, 1000, 60);
    expect(pts.length).toBeLessThanOrEqual(60 + 8);
    expect(PEN.SAMPLE * PEN.STEP).toBeCloseTo(1 / 60);
  });

  it("the controller writes strokes the ink reads; undo takes the last stroke back", () => {
    let path = "";
    const c = strokeController(() => path, (v) => (path = v));
    c.down({ x: 10, y: 10 }, 0);
    for (let i = 1; i <= 10; i++) c.move({ x: 10 + i * 10, y: 10 }, i * 16);
    c.up();
    c.down({ x: 30, y: 90 }, 400);
    c.up();
    const strokes = parseStrokes(path);
    expect(strokes).toHaveLength(2);
    expect(strokes[0]![strokes[0]!.length - 1]).toEqual({ x: 110, y: 10 });
    expect(parseStrokes(undoStroke(path))).toHaveLength(1);
  });
});
