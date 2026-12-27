/**
 * #5511: the address of a new measurement. Н1 an address typed as new that the client has is the one he has; Н2 whom the measurement is for by the
 * way in; Н3 another address of the same client keeps the measurement's lead, one unknown to the phone too — another client's does not.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import type { DB, Property } from "../src/data/types";
import { addressHeAlreadyHas } from "../src/features/clientDuplicates";
import { propertyLine, townOf } from "../src/features/properties";
import type { MeasurementRow } from "../src/modules/gutters/canvas/model";
import { gutterData, putMeasurement, relink, withGutterData } from "../src/modules/gutters/data";
import { newMeasurementOf } from "../src/modules/gutters/newMeasurement";

const at = (id: string, customerId: string, address: string, x: Partial<Property> = {}): Property => ({ id, customerId, address, city: "Pasadena, CA 91101", place: { city: "Pasadena", state: "CA", zip: "91101" }, stories: 1, ...x });

describe("Н1: a second record of one house is never made", () => {
  const his = [at("p1", "gc", "1 Oak St"), at("p2", "gc", "1 Oak St", { unit: "2B" }), at("p3", "gc", "9 Elm Ave"), at("p4", "other", "5 Pine St")];
  const typed = (address: string, place: NonNullable<Property["place"]> = { city: "", state: "CA", zip: "" }, x: Partial<Property> = {}) => addressHeAlreadyHas(his, at("new", "gc", address, { city: "", place, ...x }))?.id;
  const P = { city: "pasadena ", state: "CA", zip: "" };
  it("case and spaces do not count; the city or the ZIP is enough", () => {
    expect(typed(" 1  oak ST ", P)).toBe("p1");
    expect(typed("1 Oak Street", { city: "", state: "CA", zip: "91101" })).toBe("p1");
  });
  it("the unit counts: with one and without one are two places; in the street's line it is the same", () => {
    expect(typed("1 Oak St", P, { unit: "#2b" })).toBe("p2");
    expect(typed("1 Oak St Apt 2B", P)).toBe("p2");
    expect(typed("1 Oak St", P, { unit: "7" })).toBeUndefined();
  });
  it("another town, ZIP, state or client — a new one", () => {
    expect(typed("1 Oak St", { city: "Glendale", state: "CA", zip: "" })).toBeUndefined();
    expect(typed("1 Oak St", { city: "Pasadena", state: "CA", zip: "91107" })).toBeUndefined();
    expect(typed("1 Oak St", { city: "Pasadena", state: "TX", zip: "" })).toBeUndefined();
    expect(typed("5 Pine St", P)).toBeUndefined();
  });
  it("no town typed: the street alone, when only one of his is it", () => {
    expect(typed("9 elm ave")).toBe("p3");
    expect(addressHeAlreadyHas([...his, at("p5", "gc", "9 Elm Ave", { city: "Glendale, CA", place: { city: "Glendale", state: "CA" } })], at("new", "gc", "9 Elm Ave", { city: "", place: { city: "", state: "CA", zip: "" } }))).toBeUndefined();
  });
  it("without a house number or in another alphabet — only as typed", () => {
    const x = [at("r1", "gc", "1 Лесная"), at("r2", "gc", "Oak Ranch")];
    expect(addressHeAlreadyHas(x, at("new", "gc", "1 Садовая"))).toBeUndefined();
    expect(addressHeAlreadyHas(x, at("new", "gc", "oak ranch"))?.id).toBe("r2");
  });
});

it("Н2: a lead of a client brings the client; not on the phone yet — nothing is asked", () => {
  const db = { customers: [{ id: "gc" }], leads: [{ id: "l1", customerId: "gc" }, { id: "l2" }] } as unknown as DB;
  expect(newMeasurementOf(db, { customer: "gc" })).toEqual({ customerId: "gc" });
  expect(newMeasurementOf(db, { lead: "l1" })).toEqual({ customerId: "gc", leadId: "l1" });
  expect(newMeasurementOf(db, { lead: "l2" })).toEqual({ leadId: "l2" });
  expect(newMeasurementOf(db, { customer: "x" })).toBeNull();
  expect(newMeasurementOf(db, { customer: "gc", lead: "x" })).toBeNull();
});

describe("Н3: relink inside one client keeps the lead", () => {
  const M: MeasurementRow = { id: "m1", label: null, status: "ready", propertyId: "pA", leadId: "l1" };
  const go = (to: { propertyId: string; customerId?: string }, m: Partial<MeasurementRow> = {}, leads: unknown[] = [{ id: "l1", customerId: "gc" }]) => {
    const st = { db: withGutterData({ leads, properties: [at("pA", "gc", "1 Oak St"), at("pB", "gc", "2 Elm St"), at("pX", "other", "3 Fir St")] } as unknown as DB, putMeasurement({ ...M, ...m })) };
    relink({ get db() { return st.db; }, moduleOp: (_k: string, o: { apply: (d: DB) => DB }) => { st.db = o.apply(st.db); return () => {}; } } as never, "m1", to);
    const r = gutterData(st.db).measurements[0]!;
    return [r.propertyId, r.leadId];
  };
  it("the same client: the lead stays, also with an address made a moment ago", () => {
    expect(go({ propertyId: "pB" })).toEqual(["pB", "l1"]);
    expect(go({ propertyId: "pNew", customerId: "gc" })).toEqual(["pNew", "l1"]);
    expect(go({ propertyId: "pB" }, { propertyId: null })).toEqual(["pB", "l1"]);
  });
  it("a lead the phone does not know: by the client of the address it was at", () => {
    expect(go({ propertyId: "pB" }, {}, [])).toEqual(["pB", "l1"]);
    expect(go({ propertyId: "pX" }, {}, [])).toEqual(["pX", null]);
    expect(go({ propertyId: "pB" }, { propertyId: null }, [])).toEqual(["pB", null]);
  });
  it("another client, a lead without a client: the address only", () => {
    expect(go({ propertyId: "pX" })).toEqual(["pX", null]);
    expect(go({ propertyId: "pB" }, {}, [{ id: "l1" }])).toEqual(["pB", null]);
  });
});

it("Н4: the town under the street — never a lone «CA»", () => {
  expect(townOf(at("a", "gc", "1 Oak St", { city: "CA", place: { city: "", state: "CA", zip: "" } }))).toBeUndefined();
  expect(propertyLine(at("a", "gc", "1 Oak St", { unit: "2B" }))).toBe("1 Oak St, #2B, Pasadena, CA 91101"); // the toast «уже есть у клиента»
  expect(townOf(at("a", "gc", "1 Oak St"))).toBe("Pasadena, CA 91101");
  expect(townOf(at("a", "gc", "1 Oak St", { city: "Pasadena, CA", place: undefined }))).toBe("Pasadena, CA");
});
