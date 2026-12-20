/**
 * #2159 (founder 18.11: «нет адреса, кому принадлежит»; «если это черновик, то тоже нужно обозначить»): the head of every
 * Gutters document says whose and where — the lead's or the client's name and the job's address (the client's property,
 * else the lead's own) — and a measurement tied to nobody says «Черновик · без адреса».
 */
import { describe, expect, it } from "vitest";
import { docWho, joinAddress } from "../src/modules/gutters/docWho";
import type { DB } from "../src/data/types";

const db = {
  leads: [
    { id: "l1", name: "Linda Alvarez", address: "12 Oak St", city: "Fresno" },
    { id: "l2", name: "No Address Lead", city: "" },
  ],
  customers: [{ id: "c1", name: "Mark Cole" }],
  properties: [{ id: "p1", customerId: "c1", address: "5 Elm Ave", city: "Clovis" }],
} as unknown as Pick<DB, "leads" | "properties" | "customers">;
const DRAFT = "Черновик · без адреса";

describe("unit:gutterDocWho — whose and where on a Gutters document", () => {
  it("a lead's measurement: the lead's name and the lead's own address (it was missing)", () => {
    expect(docWho(db, { leadId: "l1", propertyId: null }, DRAFT)).toEqual({ who: "Linda Alvarez", address: "12 Oak St, Fresno", draft: false });
  });
  it("a client's property: the client's name and the property's address", () => {
    expect(docWho(db, { leadId: null, propertyId: "p1" }, DRAFT)).toEqual({ who: "Mark Cole", address: "5 Elm Ave, Clovis", draft: false });
  });
  it("a lead without an address: the name, no address line", () => {
    expect(docWho(db, { leadId: "l2", propertyId: null }, DRAFT)).toEqual({ who: "No Address Lead", draft: false });
  });
  it("a lead's measurement on the client's object: the lead's name, the object's address (the job's place)", () => {
    expect(docWho(db, { leadId: "l1", propertyId: "p1" }, DRAFT)).toEqual({ who: "Linda Alvarez", address: "5 Elm Ave, Clovis", draft: false });
  });
  it("the lead gone, the object there: the client's name and the object's address", () => {
    expect(docWho(db, { leadId: "gone", propertyId: "p1" }, DRAFT)).toEqual({ who: "Mark Cole", address: "5 Elm Ave, Clovis", draft: false });
  });
  it("tied to nobody: «Черновик · без адреса», never an empty head", () => {
    expect(docWho(db, { leadId: null, propertyId: null }, DRAFT)).toEqual({ who: DRAFT, draft: true });
    expect(docWho(db, { leadId: "gone", propertyId: null }, DRAFT)).toEqual({ who: DRAFT, draft: true });
  });

  // #4867: «…, CA 91367, CA 91367» — a street that already carries the town / state / ZIP, and a town line that says it again
  it("#4867: an address with the town and ZIP in it, and a town line that repeats them, is said once (red before the fix)", () => {
    const d = {
      leads: [{ id: "l9", name: "Dana", address: "9 Vine St, Northridge, CA 91367", city: "CA 91367" }],
      customers: [{ id: "c9", name: "Eli" }],
      properties: [{ id: "p9", customerId: "c9", address: "1420 Oak Grove Ave, Pasadena, CA 91103", city: "Pasadena, CA 91103" }],
    } as unknown as Pick<DB, "leads" | "properties" | "customers">;
    expect(docWho(d, { leadId: "l9", propertyId: null }, DRAFT).address).toBe("9 Vine St, Northridge, CA 91367");
    expect(docWho(d, { leadId: null, propertyId: "p9" }, DRAFT).address).toBe("1420 Oak Grove Ave, Pasadena, CA 91103");
  });
  it("#4867: joinAddress keeps order, drops a repeated piece (any case / spacing) and keeps distinct ones (a unit, a town)", () => {
    expect(joinAddress("5 Elm Ave", "Clovis, CA  93611", "clovis")).toBe("5 Elm Ave, Clovis, CA 93611");
    expect(joinAddress("2207 Ocean Park Blvd, Apt 4", "Santa Monica, CA 90405")).toBe("2207 Ocean Park Blvd, Apt 4, Santa Monica, CA 90405");
    expect(joinAddress(undefined, " ")).toBeUndefined();
  });
  it("#4867: real places stay whole — «Washington, DC», «New York, NY», «Mexico St» in «Mexico, MO»; stray commas and an empty street are cleaned", () => {
    expect(joinAddress("1 Main St", "Washington, DC")).toBe("1 Main St, Washington, DC");
    expect(joinAddress("5 Fifth Ave", "New York, NY")).toBe("5 Fifth Ave, New York, NY");
    expect(joinAddress("12 Mexico St", "Mexico, MO")).toBe("12 Mexico St, Mexico, MO");
    expect(joinAddress("a,, b", "c")).toBe("a, b, c");
    expect(joinAddress("", "Fresno, CA 93722")).toBe("Fresno, CA 93722");
  });
});
