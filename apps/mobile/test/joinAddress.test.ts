/**
 * #4879 (from #4867): the address is one line, each piece once — everywhere it is joined (the lead, the lists, the cloud column, the client
 * portal), not only in Gutters. Red before: the joins were `[address, city, state, zip].join(", ")` and said «CA 91367» twice.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { addressRest, joinAddress } from "../src/features/addressLine";
import { joinAddress as fromProperties } from "../src/features/properties";
import { joinAddress as fromGutters } from "../src/modules/gutters/docWho";
import { leadCols } from "../src/cloud/leadCols";
import { makeSeed } from "../src/data/seed";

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

import { leadPlace, propertySub } from "../src/features/addressLine";
import { companyForPortal, fromRaw } from "../src/cloud/portal";
import { valueWords } from "../src/features/client/clientResaveLines";

describe("each kind of address the screens show (#4879)", () => {
  it("a lead: full line / title / sub — a plain record, a street that carries the town, a record with only a town", () => {
    expect(leadPlace({ address: "5 Elm Ave", city: "Clovis", state: "CA", zip: "93611" })).toEqual({ full: "5 Elm Ave, Clovis, CA 93611", title: "5 Elm Ave", sub: "Clovis, CA 93611" });
    expect(leadPlace({ address: "5 Elm Ave, Clovis, CA 93611", city: "Clovis", state: "CA", zip: "93611" })).toEqual({ full: "5 Elm Ave, Clovis, CA 93611", title: "5 Elm Ave, Clovis, CA 93611", sub: undefined });
    expect(leadPlace({ city: "Clovis", state: "CA", zip: "93611" })).toEqual({ full: "Clovis, CA 93611", title: "Clovis", sub: "CA 93611" });
    expect(leadPlace({})).toEqual({ full: "", title: undefined, sub: undefined });
  });
  it("a property: the town and «ST zip» it has, minus the street's own", () => {
    expect(propertySub({ address: "5 Elm Ave", city: "Clovis, CA 93611", place: { city: "Clovis", state: "CA", zip: "93611" } })).toBe("Clovis, CA 93611");
    expect(propertySub({ address: "5 Elm Ave, Clovis, CA 93611", city: "Clovis, CA 93611", place: { city: "Clovis", state: "CA", zip: "93611" } })).toBeUndefined();
    expect(propertySub({ address: "5 Elm Ave", city: "Clovis, CA" })).toBe("Clovis, CA");
    expect(propertySub({ address: "5 Elm Ave, Clovis", city: "Clovis" })).toBeUndefined();
  });
  it("the client portal's two fields: an old record whose street already says the town shows it once", () => {
    const old = fromRaw({ status: "sent", property: { address: "5 Elm Ave, Clovis, CA 93611", city: "Clovis", state: "CA", zip: "93611" } } as never);
    expect(old.property).toEqual({ address: "5 Elm Ave, Clovis, CA 93611", city: "" });
    const plain = fromRaw({ status: "sent", property: { address: "5 Elm Ave", city: "Clovis", state: "CA", zip: "93611" } } as never);
    expect(plain.property).toEqual({ address: "5 Elm Ave", city: "Clovis, CA 93611" });
  });
  it("a billing address in the conflict words: each piece once, empty — «пусто»", () => {
    const t = ((k: string) => (k === "client.rej.empty" ? "пусто" : k)) as never;
    const db = { sources: [] } as never;
    expect(valueWords("billing" as never, { line1: "5 Elm Ave, Clovis", city: "Clovis", state: "CA", zip: "93611" }, db, t)).toBe("5 Elm Ave, Clovis, CA 93611");
    expect(valueWords("billing" as never, {}, db, t)).toBe("пусто");
  });
  it("leadCols: nothing to say is null; a partial patch with no full record still works", () => {
    expect(leadCols({ city: "" }, { address: "", city: "", state: "", zip: "" }).address_text).toBeNull();
    expect(leadCols({ address: "5 Elm Ave", city: "Clovis" }).address_text).toBe("5 Elm Ave, Clovis");
  });
  it("the company's address on the documents: a line1 that carries the town is not repeated; an empty town leaves no empty piece", () => {
    const co = (a: object) => {
      const db = makeSeed();
      db.company = { ...db.company!, address: a as never };
      return companyForPortal(db, "Acme").address;
    };
    expect(co({ line1: "1 Main St, Fresno, CA 93721", city: "Fresno", state: "CA", zip: "93721" })).toBe("1 Main St, Fresno, CA 93721");
    expect(co({ line1: "1 Main St", city: "Fresno", state: "CA", zip: "93721" })).toBe("1 Main St, Fresno, CA 93721");
    expect(co({ line1: "1 Main St", city: "", state: "CA", zip: "" })).toBe("1 Main St, CA");
    expect(co({ line1: "" })).toBeUndefined();
  });
});

describe("#5381: an address typed in one line, without the comma before the state", () => {
  const street = "12 Demo St, Woodland Hills CA 91367";
  it("the «ST ZIP» and the town the street ends with are not said again", () => {
    expect(joinAddress(street, "CA 91367")).toBe(street);
    expect(joinAddress(street, "Woodland Hills, CA 91367")).toBe(street);
    expect(joinAddress("12 Demo St Woodland Hills CA 91367", "Woodland Hills", "CA 91367")).toBe("12 Demo St Woodland Hills CA 91367");
  });
  it("what the street does not end with stays", () => {
    expect(joinAddress("12 Demo St", "CA 91367")).toBe("12 Demo St, CA 91367");
    expect(joinAddress("5 Santa Monica", "CA")).toBe("5 Santa Monica, CA");
    expect(joinAddress("9 Oak Ave CA 91367", "Oak", "CA 91367")).toBe("9 Oak Ave CA 91367, Oak");
    expect(joinAddress("12 Demo St CA 91367", "Reseda, CA 91335")).toBe("12 Demo St CA 91367, Reseda, CA 91335");
  });
});
