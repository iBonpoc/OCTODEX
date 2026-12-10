/**
 * #1290 п.4–5 (second review of #1278): a broken frame of a gesture never spoils the view, a broken view comes back whole, and the
 * commit never zooms out on its own (the fitted view of a tiny drawing is nearer than kMax — a pan must leave its scale).
 */
import { describe, expect, it } from "vitest";
import { idleState, OVERSHOOT, panFrame, pinchFrame } from "../src/modules/gutters/canvas/gestureState";
import { clampView, type View } from "../src/modules/gutters/canvas/scene";

const vp = { w: 390, h: 844 };
const lim = { kMin: 0.2, kMax: 44 };
const finite = (o: Record<string, number>) => Object.values(o).every(Number.isFinite);

describe("#1290 п.4: a broken frame is skipped", () => {
  it("pinchFrame: NaN, Infinity, 0, a negative scaleChange or a NaN focal point leave S, Tx, Ty as they were", () => {
    for (const bad of [{ k: NaN }, { k: Infinity }, { k: 0 }, { k: -1 }, { k: 1.2, fx: NaN }, { k: 1.2, fy: Infinity }]) {
      const st = idleState();
      pinchFrame(st, { scaleChange: 1.1, numberOfPointers: 2, focalX: 100, focalY: 100 });
      const before = { S: st.S, Tx: st.Tx, Ty: st.Ty };
      pinchFrame(st, { scaleChange: bad.k, numberOfPointers: 2, focalX: bad.fx ?? 100, focalY: bad.fy ?? 100 });
      expect({ S: st.S, Tx: st.Tx, Ty: st.Ty }).toEqual(before);
      expect(finite(before)).toBe(true);
    }
  });
  it("panFrame: a NaN or Infinity change is skipped; the next good frame still moves", () => {
    const st = idleState();
    panFrame(st, { changeX: 5, changeY: 5, numberOfPointers: 2 }, 2);
    panFrame(st, { changeX: NaN, changeY: 3, numberOfPointers: 2 }, 2);
    panFrame(st, { changeX: 1, changeY: Infinity, numberOfPointers: 2 }, 2);
    expect([st.Tx, st.Ty]).toEqual([5, 5]);
    panFrame(st, { changeX: 1, changeY: 1, numberOfPointers: 2 }, 2);
    expect([st.Tx, st.Ty]).toEqual([6, 6]);
  });
});

describe("#1290 п.4: clampView repairs a broken view whole", () => {
  it("a NaN or Infinity shift comes back at the centre of the viewport; a good shift is kept; the scale is inside the limits", () => {
    for (const v of [{ k: 1, ox: NaN, oy: 5 }, { k: 1, ox: 3, oy: Infinity }, { k: NaN, ox: NaN, oy: NaN }, { k: 0, ox: 7, oy: NaN }, { k: -2, ox: 1, oy: 2 }]) {
      const c = clampView(v, lim, vp);
      expect(finite(c as unknown as Record<string, number>)).toBe(true);
      expect(c.k).toBeGreaterThanOrEqual(lim.kMin);
      expect(c.k).toBeLessThanOrEqual(lim.kMax);
      expect(c.ox).toBe(Number.isFinite(v.ox) ? v.ox : vp.w / 2);
      expect(c.oy).toBe(Number.isFinite(v.oy) ? v.oy : vp.h / 2);
    }
  });
});

describe("#1290 п.5: the commit never zooms out on its own", () => {
  const near: View = { k: 60, ox: 10, oy: 20 }; // the fitted view of a tiny drawing: nearer than kMax 44
  it("a pan of a view already past kMax keeps its scale and its shift", () => {
    expect(clampView(near, lim, vp, near.k)).toBe(near);
  });
  it("a pinch further in from there stops at the scale it had; a pinch out goes freely down to kMax and on", () => {
    expect(clampView({ ...near, k: 90 }, lim, vp, near.k).k).toBe(60);
    expect(clampView({ ...near, k: 50 }, lim, vp, near.k).k).toBe(50);
    expect(clampView({ ...near, k: 30 }, lim, vp, near.k).k).toBe(30);
  });
  it("without the scale before (an old caller) — the limits as before", () => {
    expect(clampView(near, lim, vp).k).toBe(lim.kMax);
  });
});

describe("#1290 п.3: the soft stop gives OVERSHOOT, not ~1 % (the squeeze is of the fingers' scale, not of the squeezed one)", () => {
  const lim = { lo: 0.5, hi: 2 };
  const pinch = (st: ReturnType<typeof idleState>, k: number) => pinchFrame(st, { scaleChange: k, numberOfPointers: 2, focalX: 100, focalY: 100 }, lim);
  it("fingers far past the nearest limit: the live scale reaches the limit + OVERSHOOT (5 %), not ~1 %", () => {
    const st = idleState();
    pinch(st, 1.01);
    for (let i = 0; i < 60; i++) pinch(st, 1.05); // the fingers ask for ~19×
    expect(st.S).toBeCloseTo(lim.hi * (1 + OVERSHOOT), 6);
  });
  it("a little past: the give is 0.3 of the way past (the further, the less), not compounded frame by frame", () => {
    const st = idleState();
    pinch(st, 1.01);
    for (let i = 0; i < 10; i++) pinch(st, 2.04 ** (1 / 10) / 1.01 ** (1 / 10)); // the fingers end at 2.04 = 2 % past hi
    expect(st.S).toBeCloseTo(lim.hi * (1 + 0.02 * 0.3), 4);
  });
  it("back from past the limit: the scale follows the fingers from where they are — no jump, no lag", () => {
    const st = idleState();
    pinch(st, 1.01);
    for (let i = 0; i < 40; i++) pinch(st, 1.05);
    const far = st.R!;
    // fingers come back to exactly the limit: the live scale is the limit
    pinch(st, lim.hi / far);
    expect(st.S).toBeCloseTo(lim.hi, 6);
    pinch(st, 0.9);
    expect(st.S).toBeCloseTo(lim.hi * 0.9, 6);
  });
  it("the farthest limit the same way: down to lo / (1 + OVERSHOOT)", () => {
    const st = idleState();
    pinch(st, 0.99);
    for (let i = 0; i < 60; i++) pinch(st, 0.95);
    expect(st.S).toBeCloseTo(lim.lo / (1 + OVERSHOOT), 6);
  });
});
