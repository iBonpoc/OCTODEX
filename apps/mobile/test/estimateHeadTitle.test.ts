import { describe, expect, it } from "vitest";
import { estimateHeadTitle } from "@/features/estimateHeadTitle";

describe("estimateHeadTitle (#4822 п.5)", () => {
  const place = { address: "6121 Glade Ave", city: "Woodland Hills, CA 91367" };
  it("cuts the city, the state and the ZIP after the street", () => {
    expect(estimateHeadTitle("Gutters · 6121 Glade Ave, Woodland Hills, CA 91367", place)).toBe("Gutters · 6121 Glade Ave");
  });
  it("cuts the doubled tail too («CA 91367, CA 91367»)", () => {
    expect(estimateHeadTitle("Gutters — 6121 Glade Ave, Woodland Hills, CA 91367, CA 91367", place)).toBe("Gutters — 6121 Glade Ave");
  });
  it("takes the street out of an address that carries the whole line", () => {
    expect(estimateHeadTitle("Gutters · 6121 Glade Ave, Woodland Hills, CA 91367", { address: "6121 Glade Ave, Woodland Hills, CA 91367", city: "" })).toBe("Gutters · 6121 Glade Ave");
  });
  it("leaves a title without the street as it is", () => {
    expect(estimateHeadTitle("Carpet, railing, bulb, haul-away", place)).toBe("Carpet, railing, bulb, haul-away");
    expect(estimateHeadTitle("Gutters", null)).toBe("Gutters");
  });
});
