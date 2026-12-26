import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
const { overlaps } = await import("../src/ui/toastOver");

const toast = { x: 16, y: 654, w: 358, h: 60 };
describe("the toast over a field that is drawn on (#5478)", () => {
  it("the pad under the toast: over; above it, beside it, or not on screen: not", () => {
    expect(overlaps(toast, { x: 32, y: 623, w: 326, h: 160 })).toBe(true);
    expect(overlaps(toast, { x: 32, y: 300, w: 326, h: 160 })).toBe(false);
    expect(overlaps(toast, { x: 500, y: 623, w: 326, h: 160 })).toBe(false);
    expect(overlaps(toast, { x: 0, y: 0, w: 0, h: 0 })).toBe(false);
  });
});
