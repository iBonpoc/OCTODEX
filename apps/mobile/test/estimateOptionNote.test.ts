import { describe, expect, it } from "vitest";
import { priceGap } from "../src/features/estimate/optionNote";

describe("#5146: the difference of a variant from the first one", () => {
  it("dearer, cheaper, the same", () => {
    expect(priceGap(86236, 77236)).toEqual({ dearer: true, cents: 9000 });
    expect(priceGap(70000, 77236)).toEqual({ dearer: false, cents: 7236 });
    expect(priceGap(77236, 77236)).toBeNull();
  });
});
