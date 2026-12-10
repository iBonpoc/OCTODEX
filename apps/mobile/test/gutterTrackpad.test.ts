/**
 * #4065 (spec 33 П42): an iPad with a trackpad or a mouse. iOS sends two fingers on a trackpad and the mouse wheel to the canvas's Pan as a
 * scroll — with NO touches (numberOfPointers 0; its pointerType even reads TOUCH: the event has no touch to ask). The canvas's Pan needs
 * two fingers (one draws), so such a frame closed the segment and nothing moved. `trackpadFrame` takes a frame with no touches, on iOS, as
 * «enough fingers»; a finger is as before; the web never (the wheel there is #4058's own, a second path would move the drawing twice).
 * Red before the fix: `trackpadFrame` did not exist and a 0-pointer frame closed the segment (the first test below).
 */
import { describe, expect, it } from "vitest";
import { endGesture, idleState, panFrame, pinchFrame, trackpadFrame } from "../src/modules/gutters/canvas/gestureState";

describe("an iPad trackpad and mouse on the canvas (#4065)", () => {
  it("С1: two fingers on a trackpad (a scroll, no touches) move the drawing where the fingers' Pan needs two", () => {
    const st = idleState();
    panFrame(st, trackpadFrame({ changeX: 12, changeY: -5, numberOfPointers: 0 }, 2, true), 2);
    panFrame(st, trackpadFrame({ changeX: 3, changeY: 1, numberOfPointers: 0 }, 2, true), 2);
    expect(st).toMatchObject({ Tx: 15, Ty: -4, S: 1, seg: true });
    expect(endGesture(st)).toEqual({ S: 1, Tx: 15, Ty: -4 });
  });
  it("without the fix a scroll frame closed the segment: nothing moved (the old path, kept as a witness)", () => {
    const st = idleState();
    panFrame(st, { changeX: 12, changeY: -5, numberOfPointers: 0 }, 2);
    expect(st).toMatchObject({ Tx: 0, Ty: 0, seg: false });
  });
  it("С2: a trackpad pinch (no touches) zooms like two fingers", () => {
    const st = idleState();
    pinchFrame(st, trackpadFrame({ scaleChange: 1.1, numberOfPointers: 0, focalX: 100, focalY: 50 }, 2, true));
    expect(st.S).toBeCloseTo(1.1);
    expect(st.S * 100 + st.Tx).toBeCloseTo(100);
  });
  it("a finger is as before: one finger never moves the canvas where two are needed (it draws)", () => {
    const st = idleState();
    panFrame(st, trackpadFrame({ changeX: 12, changeY: 0, numberOfPointers: 1 }, 2, true), 2);
    expect(st).toMatchObject({ Tx: 0, seg: false });
    expect(trackpadFrame({ changeX: 1, changeY: 1, numberOfPointers: 2 }, 2, true).numberOfPointers).toBe(2);
  });
  it("the web never takes it (the wheel there is #4058's: no second path, no double move)", () => {
    const e = { changeX: 12, changeY: 0, numberOfPointers: 0 };
    expect(trackpadFrame(e, 2, false)).toBe(e);
    const st = idleState();
    panFrame(st, trackpadFrame(e, 2, false), 2);
    expect(st).toMatchObject({ Tx: 0, seg: false });
  });
});
