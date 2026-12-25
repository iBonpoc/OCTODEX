import { describe, expect, it } from "vitest";
import { gesture, motion } from "@octo/design-tokens";
import { createDragEnd, holdStill } from "../src/features/estimate/rowGesture";

describe("rowGesture — a folded line of the estimate (DS §12.12 №5)", () => {
  const base = { canceled: false, ms: motion.longPressMs, dx: 0, dy: 0 };
  it("a finger held and let go in place — the menu (on release, #5381)", () => {
    expect(holdStill(base)).toBe(true);
    expect(holdStill({ ...base, ms: 2000, dx: gesture.slop - 1 })).toBe(true);
  });
  it("a tap, a finger that moved, or one the page's scroll took — no menu", () => {
    expect(holdStill({ ...base, ms: motion.longPressMs - 1 })).toBe(false);
    expect(holdStill({ ...base, dy: -gesture.slop })).toBe(false);
    expect(holdStill({ ...base, dx: 40 })).toBe(false);
    expect(holdStill({ ...base, canceled: true })).toBe(false);
  });
  it("a drop is not a tap: the row's tap right after a drag ended does not open it (#2350, the web's click after a mouse drag)", () => {
    let t = 1000;
    const d = createDragEnd(() => t);
    expect(d.justDragged(motion.durSlow)).toBe(false);
    d.ended();
    t += motion.durSlow - 1;
    expect(d.justDragged(motion.durSlow)).toBe(true);
    t += 1;
    expect(d.justDragged(motion.durSlow)).toBe(false);
  });
});
