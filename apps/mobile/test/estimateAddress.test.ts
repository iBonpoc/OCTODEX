import { describe, expect, it } from "vitest";
import { estimateAddress } from "../src/features/estimate/estimateAddress";

/** #4684: the estimate's contact and «Маршрут» lead to the estimate's own property, not the client's billing address. */
describe("the address of an estimate's contact and route", () => {
  const more = (n: number) => `+${n}`;
  const billing = { line1: "4512 Ventura Canyon Ave", city: "Sherman Oaks" };
  const home = { address: "4512 Ventura Canyon Ave", city: "Sherman Oaks" };
  const rental = { address: "1420 Oak Grove Ave", city: "Pasadena" };
  it("the estimate on the client's second house: that house (the drawing was made there)", () => {
    expect(estimateAddress(rental, billing, [home, rental], more)).toBe("1420 Oak Grove Ave, Pasadena");
  });
  it("no property on the estimate: the client's address as before (billing first)", () => {
    expect(estimateAddress(undefined, billing, [home, rental], more)).toBe("4512 Ventura Canyon Ave, Sherman Oaks");
  });
  it("no property and no billing: the client's first property", () => {
    expect(estimateAddress(undefined, undefined, [rental], more)).toBe("1420 Oak Grove Ave, Pasadena");
  });
  it("a property with only its town: that town, not the client's", () => {
    expect(estimateAddress({ address: "", city: "Pasadena" }, billing, [home], more)).toBe("Pasadena");
  });
  it("#5331: its property has no address yet: none — never the way to another house of the client", () => {
    expect(estimateAddress({ address: "", city: "" }, billing, [home], more)).toBeUndefined();
  });
});
