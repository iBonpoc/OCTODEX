/**
 * #4095 (founder, #4092: «там должен быть… или адрес, или имя клиента. Если нет ни адреса, ни имени… кнопка привязать к лиду или к
 * клиенту»; spec 33 П45): the drawing's header never shows an empty pin.
 */
import { describe, expect, it } from "vitest";
import { headTitle } from "../src/modules/gutters/draw/headTitle";
import type { Property } from "../src/data/types";

const place = (p: Partial<Property>) => ({ id: "p1", customerId: "c1", address: "", city: "", ...p }) as Property;
const client = { id: "c1", name: "Maria Lopez" };

describe("#4095: the name in the drawing's header", () => {
  it("С1 a client's address: the street", () => {
    expect(headTitle({ place: place({ address: "12 Oak St", city: "Pasadena, CA" }), client })).toEqual({ kind: "place", label: "12 Oak St", icon: "pin", href: "/property/p1", say: "address" });
  });
  it("С2 no street: the city (#4083)", () => {
    expect(headTitle({ place: place({ city: "Pasadena, CA" }), client })).toMatchObject({ kind: "place", label: "Pasadena, CA", icon: "pin" });
  });
  it("С3 no street, no city: the client's name — never an empty pin (it was «» before #4095)", () => {
    expect(headTitle({ place: place({ address: " ", city: "" }), client })).toEqual({ kind: "place", label: "Maria Lopez", icon: "user", href: "/property/p1", say: "client" });
  });
  it("С4 a lead: its name (as before); no name — its address, else the address it is linked to", () => {
    expect(headTitle({ lead: { id: "l1", name: "John Doe", address: "5 Elm", city: "LA" } })).toEqual({ kind: "lead", label: "John Doe", icon: "user", href: "/lead/l1", say: "lead" });
    expect(headTitle({ lead: { id: "l1", name: "", address: "", city: "LA" } })).toMatchObject({ kind: "lead", label: "LA", icon: "pin", say: "lead" });
    expect(headTitle({ lead: { id: "l1", name: "", address: "", city: "" }, place: place({ address: "12 Oak St" }) })).toMatchObject({ kind: "lead", label: "12 Oak St", href: "/lead/l1" });
  });
  it("С5 nothing to show — the button that links it: not linked, an empty address without a client, a link that is gone", () => {
    expect(headTitle({})).toEqual({ kind: "link" });
    // #4112: a lead and a client without an address show the same person icon — the words read aloud tell them apart
    const lead = headTitle({ lead: { id: "l1", name: "Maria Lopez", address: "", city: "" } });
    const cl = headTitle({ place: place({ address: "", city: "" }), client });
    expect(lead.kind !== "link" && cl.kind !== "link" && lead.icon === cl.icon && lead.say !== cl.say).toBe(true);
    expect(headTitle({ place: place({}), client: null })).toEqual({ kind: "link" });
    expect(headTitle({ place: place({}), client: { id: "c1", name: "  " } })).toEqual({ kind: "link" });
    expect(headTitle({ lead: { id: "l1", name: "", address: "", city: "" } })).toEqual({ kind: "link" });
  });
});
