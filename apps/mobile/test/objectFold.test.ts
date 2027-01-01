/**
 * #4259 (DS §12.13.0 «Что в «⌄»»): the one «⌄» panel of every object screen — the people as rows, the groups in one order, an empty
 * group not drawn; the margin of the estimate's summary only for who sees costs (the technician never).
 */
import { describe, expect, it } from "vitest";
import { estimateScreenSource } from "./support/estimateScreen";
import { foldGroups, foldPeople } from "../src/features/objectFold/rule";
import { seeCosts } from "../src/features/access";
import { firstNoCostLine } from "../src/features/estimateDoc";
import type { Person } from "../src/data/types";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const me: Person = { id: "c1-main", name: "Sarah Mitchell", role: "main", phones: [{ number: "(626) 555-0142", label: "mobile", primary: true }, { number: "(626) 555-0143", label: "work" }, { number: " ", label: "home" }], emails: [{ address: "sarah@example.com", primary: true }] };
const tom: Person = { id: "p2", name: "Tom Mitchell", role: "spouse", phones: [{ number: "(626) 555-0144", label: "mobile" }, { number: "(626) 555-0145", label: "home" }], emails: [] };

describe("«⌄» panel (#4259)", () => {
  it("the main person's phones each a row, SMS only to a mobile, empty numbers left out; the mail; the others one row with the first phone", () => {
    const p = foldPeople([me, tom], "Sarah");
    expect(p.phones.map((x) => [x.number, x.sms])).toEqual([["(626) 555-0142", true], ["(626) 555-0143", false]]);
    expect(p.email).toBe("sarah@example.com");
    expect(p.others.map((o) => [o.name, o.phones.map((x) => x.number)])).toEqual([["Tom Mitchell", ["(626) 555-0144"]]]);
    // crm review PR2: a row calls its own person — the job writes the call on whom it called
    expect(p.phones.map((x) => x.personId)).toEqual(["c1-main", "c1-main"]);
    expect(p.others[0]!.phones[0]!.personId).toBe("p2");
  });
  it("no people — nothing; a nameless person takes the object's name", () => {
    expect(foldPeople([], "X")).toEqual({ phones: [], email: undefined, others: [] });
    expect(foldPeople([{ ...me, name: "" }], "Linda").phones[0]!.who).toBe("Linda");
  });
  it("groups in one order — Контакты · Адреса · Связано · Сведения; empty ones not drawn; none — no «⌄»", () => {
    expect(foldGroups({ facts: true, people: true, links: true, places: true })).toEqual(["people", "places", "links", "facts"]);
    expect(foldGroups({ facts: true, people: false, links: false, places: true })).toEqual(["places", "facts"]);
    expect(foldGroups({ facts: false, people: false, links: false, places: false })).toEqual([]);
  });
  it("the estimate's profit line — only for who sees costs: never the technician; the line is built from the gated `margin` only", () => {
    expect(seeCosts({ costsVisible: true }, "tech", "demo")).toBe(false);
    expect(seeCosts({ costsVisible: true }, "director", "demo")).toBe(true);
    const src = estimateScreenSource();
    expect(src).toMatch(/const margin = (!foreign && )?seeCosts\(db, store\.role, store\.mode\) \? profitView\(e\) : null;/);
    // #5105, #5516: the profit is a line under the title, from the gated `margin` only — said nowhere else on the card's screen
    expect(src).toMatch(/const marginLine = margin && margin\.kind !== "missing" && !noSum && \(margin\.kind === "spend" \|\| shown\?\.kind !== "noPrice"\) \? profitWords\(margin, t, moneyWhole\) : undefined;/);
  });
  it("«Себестоимость не вписана ›» opens the first counted line with no cost (crm review PR1)", () => {
    const l = (id: string, x: Record<string, unknown> = {}) => ({ id, name: id, quantity: 1, unitPriceCents: 100, ...x }) as never;
    expect(firstNoCostLine({ id: "o", name: "", lines: [l("a", { unitCostCents: 50 }), l("b", { quantity: 0 }), l("c", { optional: true }), l("d")] })).toBe("d");
    expect(firstNoCostLine({ id: "o", name: "", lines: [l("a", { unitCostCents: 50 })] })).toBeNull();
  });
});
