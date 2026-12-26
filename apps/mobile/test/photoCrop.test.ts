/** unit:photoCrop — the frame of the crop and the slider's steps (DS А12а, А6.4, #3557): the photo whole at first; no pull takes the frame off the photo or shuts it */
import { describe, expect, it } from "vitest";
import { CROP_PARTS, cropPx, dragCrop, isWhole, photoIn, WHOLE } from "../src/ui/cropRule";
import { keyValue, knobAt, onStep, valueAt } from "../src/ui/sliderRule";

const box = { w: 300, h: 600 };
describe("the frame", () => {
  it("a corner moves two sides, a side — itself, the inside — the frame", () => {
    expect(dragCrop(WHOLE, "tl", 30, 60, box, 88)).toEqual({ x: 0.1, y: 0.1, w: 0.9, h: 0.9 });
    expect(dragCrop(WHOLE, "b", 30, -60, box, 88)).toEqual({ x: 0, y: 0, w: 1, h: 0.9 });
    const r = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };
    expect(dragCrop(r, "move", 999, -999, box, 88)).toEqual({ ...r, x: 0.5, y: 0 });
  });
  it("any pull leaves it on the photo and wide enough to be taken again", () => {
    for (const part of CROP_PARTS) for (const d of [-9999, -40, 0, 40, 9999]) for (const e of [-9999, 0, 9999]) {
      const r = dragCrop({ x: 0.1, y: 0.1, w: 0.7, h: 0.7 }, part, d, e, box, 88);
      expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 + 1e-9 && r.y + r.h <= 1 + 1e-9).toBe(true);
      expect(r.w * box.w >= 88 - 1e-6 && r.h * box.h >= 88 - 1e-6).toBe(true);
    }
  });
  it("nothing pulled — nothing cut; the pixels are inside the picture", () => {
    expect(isWhole(dragCrop(WHOLE, "l", 0, 0, box, 88))).toBe(true);
    expect(cropPx(WHOLE, 1110, 1989)).toEqual({ originX: 0, originY: 0, width: 1110, height: 1989 });
    expect(cropPx({ x: 0.5, y: 0.25, w: 0.5, h: 0.75 }, 333, 777)).toEqual({ originX: 167, originY: 194, width: 166, height: 583 });
    expect(photoIn(0.5, { w: 300, h: 400 })).toEqual({ w: 200, h: 400 });
  });
});
describe("the slider", () => {
  const r = { min: 0, max: 100, step: 5 };
  it("the ends are reached, the steps kept, the knob under the finger", () => {
    expect([valueAt(-50, 324, 24, r), valueAt(162, 324, 24, r), valueAt(999, 324, 24, r)]).toEqual([0, 50, 100]);
    expect(onStep(42, r)).toBe(40);
    for (let v = 0; v <= 100; v += 5) expect(valueAt(knobAt(v, 324, 24, r) + 12, 324, 24, r)).toBe(v);
  });
  it("the keys of the web", () => {
    expect(["ArrowLeft", "ArrowRight", "PageUp", "Home", "End", "a"].map((k) => keyValue(k, 40, r))).toEqual([35, 45, 90, 0, 100, null]);
  });
});
