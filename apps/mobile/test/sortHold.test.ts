/**
 * #5381 (founder 25.12, instead of the 0.5 s hold of #2375): a list row is dragged ONLY by its «≡», at once by a move — a finger and
 * a mouse alike. Nothing else of the row drags, so a finger on it (held or not) scrolls the page. The dispatch board (dnd.tsx) has
 * cards without a handle and keeps its hold.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
import { gesture } from "@octo/design-tokens";
import { holdConfig, sortHandleConfig } from "../src/ui/pointer";

describe("unit:sortHold (#5381)", () => {
  it("the «≡» is taken at once by a move — no hold", () => {
    expect(sortHandleConfig()).toEqual({ minDistance: gesture.dragStart });
  });
  it("the list has one drag gesture, the handle's: none on a row's body, none that waits for a hold", () => {
    const src = readFileSync(join(__dirname, "../src/features/SortableList.tsx"), "utf8");
    expect(src.match(/usePanGesture\(/g)).toHaveLength(1);
    expect(src).not.toMatch(/activateAfterLongPress/);
  });
  it("the board keeps its own", () => {
    expect(gesture.dragHoldMs).toBe(230);
    expect(holdConfig(false)).toEqual({ activateAfterLongPress: gesture.dragHoldMs });
  });
});
