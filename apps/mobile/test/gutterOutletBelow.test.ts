/**
 * #4225: «под outlet» is a gutter a storey lower, at most 15 ft out (MAX_BELOW_IN) and, when the contractor set the house side by hand,
 * not on the house's side. С31–С35 — spec 79 §PR-2a «#4225».
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined } }));
import { outletNowhere, runBelow } from "@/modules/gutters/canvas/water";
import { flipFace } from "@/modules/gutters/canvas/edit";
import { MAX_BELOW_IN, houseSides, toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import { over } from "./gutterBelowGoldenInputs";

const o1 = (d: Drawing) => d.downspouts.find((x) => x.id === "o1")!;
const below = (d: Drawing) => runBelow(d, o1(d))?.id;

describe("unit:gutterOutletBelow — the gutter under an outlet (#4225)", () => {
  it("С31 (red before): the back porch on the far side of the house, 30 ft away, is not under a front outlet — «воде некуда уйти»", () => {
    const d = over(-360);
    expect(below(d)).toBeUndefined();
    expect(outletNowhere(d, o1(d))).toBe(true);
    // no splash guard goes to the estimate for a gutter the water never reaches
    expect(toMeasurement(d).downspouts.find((x) => x.id === "o1")).not.toHaveProperty("splashGuardOn");
  });

  it("С32: a porch roof 8 ft out takes the water — no finding, the splash guard on it", () => {
    const d = over(96);
    expect(below(d)).toBe("low");
    expect(outletNowhere(d, o1(d))).toBe(false);
    expect(toMeasurement(d).downspouts.find((x) => x.id === "o1")).toMatchObject({ splashGuardOn: "low" });
  });

  it("С33: the limit is 15 ft, on either side while the side of the house is the program's guess", () => {
    expect(MAX_BELOW_IN).toBe(180);
    expect(below(over(180))).toBe("low");
    expect(below(over(181))).toBeUndefined();
    expect(below(over(-180))).toBe("low");
  });

  it("С34: the house side set by the contractor — a lower gutter on the house's side takes nothing, one outward does", () => {
    const flipToOutward = (d: Drawing, outward: "front" | "back") => {
      // the house of «up» (a→b along +x) is on its left (+y) or right (−y): + left is cross > 0 → the front (y > 0) is the left
      const want = outward === "front" ? "R" : "L";
      return houseSides(d)(d.runs[0]!) === want ? flipFace(flipFace(d, "up"), "up") : flipFace(d, "up");
    };
    const front = flipToOutward(over(96), "front");
    expect(front.runs[0]!.houseSide).toBe("R");
    expect(below(front)).toBe("low");
    const inside = flipToOutward(over(-96), "front"); // 8 ft on the house's side — under the roof of the house, not a porch
    expect(below(inside)).toBeUndefined();
  });

  it("С35: a lower gutter right under the upper one (on its line) is under it whatever the side", () => {
    const d = flipFace(over(0), "up");
    expect(d.runs[0]!.houseSide).toBeDefined();
    expect(below(d)).toBe("low");
  });
});
