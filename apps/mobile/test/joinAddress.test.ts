/**
 * #4879 (from #4867): the address is one line, each piece once — everywhere it is joined (the lead, the lists, the cloud column, the client
 * portal), not only in Gutters. Red before: the joins were `[address, city, state, zip].join(", ")` and said «CA 91367» twice.
 */
import { describe, expect, it } from "vitest";
import { addressRest, joinAddress } from "../src/features/addressLine";
import { joinAddress as fromProperties } from "../src/features/properties";
import { joinAddress as fromGutters } from "../src/modules/gutters/docWho";
import { leadCols } from "../src/cloud/leadCols";

describe("joinAddress / addressRest", () => {
  it("one function for all: properties and Gutters re-export the same", () => {
    expect(fromProperties).toBe(joinAddress);
    expect(fromGutters).toBe(joinAddress);
  });
  it("a street that carries the town / state / ZIP is not repeated by them", () => {
    expect(joinAddress("5 Elm Ave, Clovis, CA 93611", "Clovis", "CA 93611")).toBe("5 Elm Ave, Clovis, CA 93611");
    expect(joinAddress("5 Elm Ave", "Clovis", "CA 93611")).toBe("5 Elm Ave, Clovis, CA 93611");
  });
  it("addressRest: only what the first part does not say (two fields shown apart)", () => {
    expect(addressRest("5 Elm Ave, Clovis, CA 93611", "Clovis", "CA 93611")).toBe("");
    expect(addressRest("5 Elm Ave", "Clovis", "CA 93611")).toBe("Clovis, CA 93611");
    expect(addressRest(undefined, "Clovis", "CA 93611")).toBe("Clovis, CA 93611");
  });
});

describe("the cloud: address_text is joined without a repeat", () => {
  it("a lead whose street already carries the town and ZIP", () => {
    const cols = leadCols({ city: "Clovis" }, { address: "5 Elm Ave, Clovis, CA 93611", city: "Clovis", state: "CA", zip: "93611" });
    expect(cols.address_text).toBe("5 Elm Ave, Clovis, CA 93611");
  });
  it("a plain lead stays as it was", () => {
    const cols = leadCols({ zip: "93611" }, { address: "5 Elm Ave", city: "Clovis", state: "CA", zip: "93611" });
    expect(cols.address_text).toBe("5 Elm Ave, Clovis, CA 93611");
  });
});
