/** #4503 г (founder 16.12, #4440: «Мастер может добавить и адрес и клиента и в истории видно кто это сделал»): what the tech
 *  sees of what he added, and the «добавлен · кто» lines of the client's and the address's history. */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import { clientHistory, isAddedItem, visibleClients } from "../src/features/clients";
import { canSeeProperty, propertyTimeline } from "../src/features/properties";
import type { Customer, DB, Property } from "../src/data/types";

const AT = "2030-03-01T17:00:00.000Z";
const later = (ms: number) => new Date(Date.parse(AT) + ms).toISOString();
const cust = (p: Partial<Customer> = {}): Customer => ({ id: "cN", name: "Nora New", phone: "", sourceId: "", balanceCents: 0, status: "active", ...p });
const place = (p: Partial<Property> = {}): Property => ({ id: "pN", customerId: "cN", address: "9 Oak St", city: "Pasadena, CA 91103", stories: 1, ...p });
/** the seed as the tech «m-tech» sees it, with a client and an address added */
function withAdded(by: string, extra: Partial<DB> = {}): DB {
  const d = makeSeed();
  return { ...d, me: "m-tech", customers: [...d.customers, cust({ createdBy: by, createdAt: AT })], properties: [...d.properties, place({ createdBy: by, createdAt: AT })], ...extra };
}

describe("the tech sees what he added (server: app.tech_additions)", () => {
  it("С1: a client the tech added is in his list; one another member added — not", () => {
    expect(visibleClients(withAdded("m-tech"), "tech").some((c) => c.id === "cN")).toBe(true);
    expect(visibleClients(withAdded("m-ivan"), "tech").some((c) => c.id === "cN")).toBe(false);
    // the office sees every client, whoever added it
    expect(visibleClients(withAdded("m-tech"), "director").some((c) => c.id === "cN")).toBe(true);
  });
  it("С2: an address the tech added opens for him even on a client he no longer sees; another's — not", () => {
    const d = withAdded("m-ivan");
    const mine = place({ id: "pM", createdBy: "m-tech", createdAt: AT });
    expect(canSeeProperty({ ...d, properties: [...d.properties, mine] }, "tech", mine, visibleClients)).toBe(true);
    expect(canSeeProperty(d, "tech", d.properties.find((p) => p.id === "pN")!, visibleClients)).toBe(false);
  });
  it("С3: no `me` (signed out) is never «his»", () => {
    const d = { ...withAdded("m-tech"), me: "" };
    expect(visibleClients({ ...d, customers: d.customers.map((c) => (c.id === "cN" ? { ...c, createdBy: "" } : c)) }, "tech").some((c) => c.id === "cN")).toBe(false);
  });
});

describe("history: «Клиент добавлен · кто», «Адрес добавлен · кто»", () => {
  it("С4: the client added — one line with its author; the address made with it is not a line of its own", () => {
    const h = clientHistory(withAdded("m-tech"), "cN", "tech");
    const added = h.filter(isAddedItem);
    expect(added).toEqual([expect.objectContaining({ title: "client.h.added", by: "m-tech", at: AT })]);
  });
  it("С4а: a second address added within the same minute is still its own line (only the earliest goes with the client)", () => {
    const d = withAdded("m-tech");
    const soon = place({ id: "pQ", address: "3 Quick St", createdBy: "m-tech", createdAt: later(20_000) });
    const h = clientHistory({ ...d, properties: [...d.properties, soon] }, "cN", "tech").filter(isAddedItem);
    expect(h.map((x) => x.href ?? x.title)).toEqual(["/property/pQ", "client.h.added"]);
  });
  it("С5: an address added later (or by someone else) — its own line with the address, the author and a link", () => {
    const d = withAdded("m-ivan");
    const second = place({ id: "pS", address: "1 Pine Ave", createdBy: "m-tech", createdAt: later(3 * 86_400_000) });
    const byOther = place({ id: "pO", address: "2 Pine Ave", createdBy: "m-ivan", createdAt: later(30_000) });
    const h = clientHistory({ ...d, properties: [...d.properties, second, byOther] }, "cN", "director").filter(isAddedItem);
    expect(h.map((x) => x.title)).toEqual(["client.h.placeAdded", "client.h.placeAdded", "client.h.added"]);
    expect(h[0]).toMatchObject({ by: "m-tech", href: "/property/pS", detail: "1 Pine Ave, Pasadena, CA 91103" });
    // within a minute of the client, but not the first address: its own line
    expect(h[1]).toMatchObject({ href: "/property/pO" });
  });
  it("С6: old clients and addresses (no createdAt) have no «добавлен» line; the list's «last event» skips it", () => {
    const seed = makeSeed();
    expect(clientHistory(seed, "c1", "director").some(isAddedItem)).toBe(false);
    const h = clientHistory(withAdded("m-tech"), "cN", "director");
    expect(h.find((x) => !isAddedItem(x))).toBeUndefined();
  });
  it("С7: the address's own history starts with «Адрес добавлен» and its author", () => {
    const h = propertyTimeline(withAdded("m-tech"), "pN");
    expect(h).toEqual([{ kind: "added", at: AT, by: "m-tech" }]);
    expect(propertyTimeline(makeSeed(), "p1").some((x) => x.kind === "added")).toBe(false);
  });
});
