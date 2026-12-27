import { describe, expect, it, vi } from "vitest";
import { makeSeed } from "../src/data/seed";
import { pickRows } from "../src/features/clientPick";
import { pickMatches } from "../src/ui/pickerMatch";

/** #3247 (founder 01.12): the one client picker — the estimate's and «Новый замер»'s */
const words = { client: "Клиент", lead: "Лид", recent: "недавний" };

describe("unit:clientPick — the rows (#3247)", () => {
  it("a client's row per address with the mark «Клиент»; leads without a client only when asked, marked «Лид»", () => {
    const db = makeSeed();
    const now = Date.now();
    const off = pickRows(db, { leads: false, now, words });
    expect(off.every((r) => r.kind === "client" && r.subtitle.startsWith("Клиент"))).toBe(true);
    expect(off.map((r) => r.key).sort()).toEqual(db.properties.filter((p) => db.customers.some((c) => c.id === p.customerId)).map((p) => p.id).sort());
    const on = pickRows(db, { leads: true, now, words });
    const leads = on.filter((r) => r.kind === "lead");
    expect(leads.map((r) => r.leadId).sort()).toEqual(db.leads.filter((l) => !l.customerId).map((l) => l.id).sort());
    expect(leads.every((r) => r.key === `lead:${r.leadId}` && r.subtitle.startsWith("Лид"))).toBe(true);
  });
  it("the recent go first and say «недавний»; today's visit's client is the first of them", () => {
    // noon in Los Angeles: the demo has visits at its own hours (one at 3 pm) — run then, «a minute ago» is not the newest
    const now = Date.parse("2026-11-06T20:00:00Z");
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const db = makeSeed();
    const p = db.properties[0]!;
    db.visits = [{ ...db.visits[0]!, id: "v-now", propertyId: p.id, start: new Date(now - 60_000).toISOString() }, ...db.visits];
    const rows = pickRows(db, { leads: true, now, words });
    expect(rows[0]!.customerId).toBe(p.customerId);
    expect(rows[0]!.recent).toBe(true);
    expect(rows[0]!.subtitle).toMatch(/^Клиент · недавний · /);
    const firstOld = rows.findIndex((r) => !r.recent);
    expect(rows.slice(firstOld).every((r) => !r.recent)).toBe(true);
    expect(rows.filter((r) => r.recent && r.kind === "client").length + rows.filter((r) => r.recent && r.kind === "lead").length).toBeLessThanOrEqual(rows.length);
    vi.useRealTimers();
  });
  it("#5331: a client without a property is listed only where the caller asks for the address, and says there is none", () => {
    const db = makeSeed();
    const c = { ...db.customers[0]!, id: "c-bare", name: "Zoe Quill (test)", people: undefined };
    db.customers = [...db.customers, c, { ...c, id: "c-merged", mergedIntoId: c.id }, { ...c, id: "c-no", status: "do_not_service" as const }];
    const now = Date.now();
    expect(pickRows(db, { leads: false, now, words }).some((r) => r.customerId === "c-bare")).toBe(false);
    const rows = pickRows(db, { leads: false, now, words: { ...words, noAddress: "Адрес не указан" } }).filter((r) => !r.propertyId);
    expect(rows.map((r) => [r.key, r.subtitle])).toEqual([["client:c-bare", "Клиент · Адрес не указан"]]);
  });
  it("#5511: where the address is a step of its own — one row per client: his only address, «N адресов», or none; found by any of them", () => {
    const db = makeSeed();
    const c = { ...db.customers[0]!, id: "c-gc", name: "Gus Contractor (test)", people: undefined, status: undefined };
    db.customers = [...db.customers, c, { ...c, id: "c-bare", name: "Zoe Bare (test)" }, { ...c, id: "c-one", name: "Ona House (test)" }];
    const at = (id: string, customerId: string, address: string) => ({ ...db.properties[0]!, id, customerId, address, city: "Pasadena" });
    db.properties = [...db.properties, at("g1", "c-gc", "1 Oak St"), at("g2", "c-gc", "2 Elm St"), at("o1", "c-one", "5 Pine St")];
    const rows = pickRows(db, { leads: true, now: Date.now(), words: { ...words, noAddress: "Адрес не указан", addresses: (n) => `${n} адреса` } });
    const clients = rows.filter((r) => r.kind === "client");
    expect(new Set(clients.map((r) => r.customerId)).size).toBe(clients.length);
    expect(clients.every((r) => r.key === `client:${r.customerId}` && !r.propertyId)).toBe(true);
    const of = (id: string) => clients.find((r) => r.customerId === id)!;
    expect(of("c-gc").subtitle).toBe("Клиент · 2 адреса");
    expect(of("c-one").subtitle).toBe("Клиент · 5 Pine St, Pasadena");
    expect(of("c-bare").subtitle).toBe("Клиент · Адрес не указан");
    expect(pickMatches(`${of("c-gc").label} ${of("c-gc").subtitle} ${of("c-gc").match}`, "elm")).toBe(true);
    expect([of("c-gc").foundBy!("elm"), of("c-gc").foundBy!("gus"), of("c-one").foundBy]).toEqual(["Клиент · 2 Elm St, Pasadena", undefined, undefined]);
    expect(rows.filter((r) => r.kind === "lead").length).toBe(db.leads.filter((l) => !l.customerId).length);
  });
  it("a future visit is not «recent»: only work that has begun counts", () => {
    const db = makeSeed();
    const now = Date.now();
    db.estimates = [];
    db.leads = [];
    db.visits = [{ ...db.visits[0]!, id: "v-later", propertyId: db.properties[0]!.id, start: new Date(now + 86_400_000).toISOString() }];
    expect(pickRows(db, { leads: true, now, words }).some((r) => r.recent)).toBe(false);
  });
});

describe("unit:pickerMatch — the search (#3247, DS А3)", () => {
  it("the shown and the hidden words, case-free", () => {
    expect(pickMatches("Linda Alvarez Клиент · 2207 Ocean Park Blvd", "ocean")).toBe(true);
    expect(pickMatches("Robert Chen Chen Roofing LLC", "roofing")).toBe(true);
    expect(pickMatches("Robert Chen", "smith")).toBe(false);
  });
  it("from 3 digits the phone's digits, any part, whatever the punctuation", () => {
    const hay = "Linda Alvarez (310) 555-0110";
    expect(pickMatches(hay, "310")).toBe(true);
    expect(pickMatches(hay, "5550110")).toBe(true);
    expect(pickMatches(hay, "555-01")).toBe(true);
    // across the punctuation only the digits match — and only from 3 of them
    expect(pickMatches(hay, "5501")).toBe(true);
    expect(pickMatches(hay, "05")).toBe(false); // two digits: too few to be a phone
    expect(pickMatches(hay, "999")).toBe(false);
  });
});
