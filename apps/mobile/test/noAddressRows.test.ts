/** unit:noAddressRows — #5331: a place without an address yet is passed over in the client's row. Test data. */
import { describe, expect, it } from "vitest";
import { clientListAddress } from "../src/features/clientListAddress";

const bare = { address: "", city: "" };
const home = { address: "5 Pine St", city: "Pasadena, CA 91101" };
const more = (n: number) => `+${n}`;
describe("unit:noAddressRows", () => {
  it("the client's row: the first place that has an address", () => {
    expect(clientListAddress(undefined, [bare, home], more)).toBe("5 Pine St, Pasadena");
    expect(clientListAddress(undefined, [bare], more)).toBeUndefined();
  });
});
