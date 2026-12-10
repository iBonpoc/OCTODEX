/**
 * #4058 — the canvas with a mouse and a trackpad on the web (lead 10.12.2026, variant «б»): the wheel moves the drawing, Ctrl / ⌘ + the
 * wheel (and a trackpad pinch, which the browser sends as it) zooms about the cursor; the middle button, or Space + the left one, drags.
 * The steps (canvas/wheel.ts) go into the fingers' live transform (gestureState): here — the math and the whole run of a wheel gesture.
 */
import { describe, expect, it } from "vitest";
import { endGesture, idleState, panFrame, pinchFrame, OVERSHOOT } from "../src/modules/gutters/canvas/gestureState";
import { dragsCanvas, typingTarget, wheelPx, wheelStep, WHEEL_LINE_PX, WHEEL_ZOOM_MAX_PX, WHEEL_ZOOM_RATE, type WheelIn } from "../src/modules/gutters/canvas/wheel";

const ev = (o: Partial<WheelIn>): WheelIn => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, ...o });
const page = { w: 800, h: 600 };

describe("wheelStep (#4058)", () => {
  it("the wheel without Ctrl moves the drawing the way a scroll takes a page", () => {
    expect(wheelStep(ev({ deltaY: 40 }), page)).toEqual({ kind: "pan", dx: -0, dy: -40 });
    expect(wheelStep(ev({ deltaX: -25, deltaY: 10 }), page)).toEqual({ kind: "pan", dx: 25, dy: -10 });
  });
  it("Ctrl or ⌘ + the wheel zooms: down — out, up — in", () => {
    const out = wheelStep(ev({ deltaY: 100, ctrlKey: true }), page);
    const inn = wheelStep(ev({ deltaY: -100, metaKey: true }), page);
    expect(out?.kind).toBe("zoom");
    expect(out && out.kind === "zoom" && out.s).toBeCloseTo(Math.exp(-100 * WHEEL_ZOOM_RATE));
    expect(inn && inn.kind === "zoom" && inn.s).toBeGreaterThan(1);
  });
  it("a trackpad pinch (small Ctrl deltas) zooms by a little; a big jump is capped", () => {
    const small = wheelStep(ev({ deltaY: 2, ctrlKey: true }), page);
    expect(small && small.kind === "zoom" && small.s).toBeGreaterThan(0.98);
    const big = wheelStep(ev({ deltaY: 5000, ctrlKey: true }), page);
    expect(big && big.kind === "zoom" && big.s).toBeCloseTo(Math.exp(-WHEEL_ZOOM_MAX_PX * WHEEL_ZOOM_RATE));
  });
  it("lines and pages are px (Firefox with a mouse gives lines)", () => {
    expect(wheelPx(3, 1, 600)).toBe(3 * WHEEL_LINE_PX);
    expect(wheelPx(1, 2, 600)).toBe(600);
    expect(wheelStep(ev({ deltaY: 3, deltaMode: 1 }), page)).toEqual({ kind: "pan", dx: -0, dy: -48 });
  });
  it("an empty or a broken event does nothing (one NaN would leave the view NaN, #1290 п.4)", () => {
    expect(wheelStep(ev({}), page)).toBeNull();
    expect(wheelStep(ev({ deltaX: 5, ctrlKey: true }), page)).toBeNull();
    expect(wheelStep(ev({ deltaY: Number.NaN }), page)).toBeNull();
    expect(wheelStep(ev({ deltaY: Infinity, ctrlKey: true }), page)).toBeNull();
  });
});

describe("a wheel gesture in the live transform (#4058)", () => {
  it("zoom about the cursor: the point under it stays; the wheel's quiet moment commits once", () => {
    const st = idleState();
    const f = { x: 300, y: 200 };
    for (const dy of [-60, -60, -60]) {
      const s = wheelStep(ev({ deltaY: dy, ctrlKey: true }), page);
      if (s?.kind !== "zoom") throw new Error("zoom");
      expect(pinchFrame(st, { scaleChange: s.s, numberOfPointers: 2, focalX: f.x, focalY: f.y })).toBeNull();
    }
    expect(st.S).toBeCloseTo(Math.exp(180 * WHEEL_ZOOM_RATE));
    expect(st.S * f.x + st.Tx).toBeCloseTo(f.x);
    expect(st.S * f.y + st.Ty).toBeCloseTo(f.y);
    const c = endGesture(st);
    expect(c).not.toBeNull();
    expect(endGesture(st)).toBeNull(); // once
  });
  it("the wheel zoom stops softly at a limit, as the pinch (the commit goes back to the limit)", () => {
    const st = idleState();
    const lim = { lo: 0.5, hi: 2 };
    for (let i = 0; i < 40; i++) pinchFrame(st, { scaleChange: Math.exp(100 * WHEEL_ZOOM_RATE), numberOfPointers: 2, focalX: 0, focalY: 0 }, lim);
    expect(st.S).toBeLessThanOrEqual(lim.hi * (1 + OVERSHOOT) + 1e-9);
    expect(st.edge).toBe(1);
  });
  it("a wheel pan and a drag move the drawing by the steps, the size stays", () => {
    const st = idleState();
    const s = wheelStep(ev({ deltaX: 40, deltaY: 30 }), page);
    if (s?.kind !== "pan") throw new Error("pan");
    panFrame(st, { changeX: s.dx, changeY: s.dy, numberOfPointers: 2 }, 2);
    panFrame(st, { changeX: 50, changeY: -30, numberOfPointers: 2 }, 2); // the middle button
    expect(st).toMatchObject({ S: 1, Tx: 10, Ty: -60, seg: true });
    expect(endGesture(st)).toEqual({ S: 1, Tx: 10, Ty: -60 });
  });
});

describe("the mouse drags the canvas or draws (#4058)", () => {
  it("the middle button drags; the left one only with Space; a finger never", () => {
    expect(dragsCanvas({ button: 1, pointerType: "mouse" }, false)).toBe(true);
    expect(dragsCanvas({ button: 0, pointerType: "mouse" }, false)).toBe(false);
    expect(dragsCanvas({ button: 0, pointerType: "mouse" }, true)).toBe(true);
    expect(dragsCanvas({ button: 2, pointerType: "mouse" }, true)).toBe(false);
    expect(dragsCanvas({ button: 0, pointerType: "touch" }, true)).toBe(false);
  });
  it("Space in a field is a space, not «drag the canvas»", () => {
    expect(typingTarget({ tagName: "input" })).toBe(true);
    expect(typingTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(typingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(typingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(typingTarget(null)).toBe(false);
  });
});
