/** #5132: how a sheet comes in (DS Б1, §14.2) — its own height on `easeOut`; reduced motion — a dissolve that really runs. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { enterOpacity, enterScale, enterShift, sheetEntrance } from "../src/ui/sheetEnter";

const src = (f: string) => fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");

describe("unit:sheetEnter — the sheet's way in", () => {
  it("durSlow on easeOut; reduced motion — durFast, and the system setting must not skip it", () => {
    expect(sheetEntrance(false, false)).toEqual({ duration: motion.durSlow, curve: motion.easeOut, always: false });
    expect(sheetEntrance(true, false)).toEqual({ duration: motion.durFast, curve: motion.easeOut, always: true });
  });
  it("the phone sheet comes from its own height, not from the window's", () => {
    expect(enterShift(1, 146, 844, false, false)).toBe(146);
    expect(enterShift(0.5, 146, 844, false, false)).toBe(73);
    expect(enterShift(0, 146, 844, false, false)).toBe(0);
  });
  it("from 820 the centred window does not ride in from below: it dissolves in at its place and shrinks from `alertScale`", () => {
    for (const e of [1, 0.5, 0]) {
      expect(enterShift(e, 300, 900, true, false)).toBe(0);
      expect(enterOpacity(e, false, true)).toBe(1 - e);
    }
    expect(enterScale(1, true, false)).toBe(motion.alertScale);
    expect(enterScale(0, true, false)).toBe(1);
    expect(sheetEntrance(false, true)).toEqual({ duration: motion.durBase, curve: motion.easeOut, always: false });
  });
  it("the phone sheet never scales; reduced motion — no scale on any width", () => {
    expect(enterScale(1, false, false)).toBe(1);
    expect(enterScale(1, true, true)).toBe(1);
    expect(sheetEntrance(true, true)).toEqual({ duration: motion.durFast, curve: motion.easeOut, always: true });
  });
  it("not measured yet: nothing is drawn (no flash at its place); on the way — whole", () => {
    expect(enterOpacity(1, false)).toBe(0);
    expect(enterShift(1, 0, 844, false, false)).toBe(844);
    expect(enterOpacity(0.99, false)).toBe(1);
    expect(enterOpacity(0, false)).toBe(1);
  });
  it("reduced motion: only opacity, never a shift", () => {
    for (const e of [1, 0.5, 0]) {
      expect(enterShift(e, 146, 844, false, true)).toBe(0);
      expect(enterOpacity(e, true)).toBe(1 - e);
    }
  });
  it("the Sheet uses it: no window-high SlideInDown", () => {
    const s = src("ui/overlays.tsx");
    expect(s).not.toMatch(/SlideInDown/);
    expect(s).toMatch(/enterShift\(enter\.value, sheetH\.value, winH, wide, reduce\)/);
    expect(s).toMatch(/scale: enterScale\(enter\.value, wide, reduce\)/);
  });
});

describe("reduced motion: the dissolves really run (Reanimated skips them by default, DS §14.5)", () => {
  // each place animates opacity alone in its reduced branch; without `Never` the system setting jumps it to its end
  it.each([
    ["ui/overlays.tsx", /p\.value = withTiming\(1, \{[^}]*reduceMotion: reduce \? ReduceMotion\.Never/, "the toast"],
    ["ui/overlays.tsx", /enter\.value = withTiming\(0, \{[^}]*reduceMotion: way\.always \? ReduceMotion\.Never/, "the sheet"],
    ["ui/confirmDialog.tsx", /reduce \? FadeIn\.duration\(motion\.durFast\)\.reduceMotion\(ReduceMotion\.Never\)/, "the dialog"],
    ["ui/templates/screenHeader.tsx", /if \(reduce\) fade\.value = withTiming\([^;]*reduceMotion: ReduceMotion\.Never/, "the header's fold"],
    ["features/boot.tsx", /if \(!exit\.grow\) o\.value = withTiming\(0, \{[^;]*reduceMotion: ReduceMotion\.Never/, "the launch layer"],
  ])("%s %s (%s)", (f, re) => expect(src(f)).toMatch(re));
});
