/**
 * #1290 п.4–5 (second review of #1278): a broken frame of a gesture never spoils the view, a broken view comes back whole, and the
 * commit never zooms out on its own (the fitted view of a tiny drawing is nearer than kMax — a pan must leave its scale).
 */
import { describe, expect, it } from "vitest";
import { idleState, panFrame, pinchFrame } from "../src/modules/gutters/canvas/gestureState";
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
