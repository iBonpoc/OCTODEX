/**
 * #3405 (этап 0 «Лиды», 02.12.2026): a lead of another direction (Roofing) in a company with Gutters got «Замер gutter» on its
 * overview — the module did not know the lead's direction. A module with `trades` adds its places on a lead and a visit only for one of
 * its directions, or when the direction is unknown (none, or the company's own name). Spec 33 П15, spec 76 п.4, docs/specs/11-trade.md.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: { from: () => ({}), rpc: () => Promise.resolve({ data: null, error: null }) } }));

import { placeActions, registerModule } from "../src/modules/registry";
import gutters from "../src/modules/gutters/module";
import { placeTrade, servesTrade, tradeKeyOf } from "../src/modules/placeTrade";
import type { DB } from "../src/data/types";

registerModule(gutters);
const DAY = 86_400_000;
const on = { modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + DAY).toISOString(), settings: {}, rowVersion: 1 } } };
const data = { gutters: { measurements: [], elements: [] } };

const db = {
  serviceCategories: [
    { id: "c-roof", seedKey: "roofing", position: 0 },
    { id: "c-gut", seedKey: "gutters", position: 1 },
    { id: "c-own", name: "Водостоки и крыши", position: 2 },
  ],
  leads: [
    { id: "l-roof", serviceCategoryId: "c-roof" },
    { id: "l-gut", serviceCategoryId: "c-gut" },
    { id: "l-none" },
    { id: "l-own", serviceCategoryId: "c-own" },
  ],
  visits: [
    { id: "v-roof-lead", leadId: "l-roof" },
    { id: "v-job-roof", jobId: "j-roof" },
    { id: "v-job-gut", jobId: "j-gut" },
  ],
  jobs: [
    { id: "j-roof", serviceCategoryId: "c-roof" },
    { id: "j-gut", serviceCategoryId: "c-gut" },
  ],
} as unknown as Pick<DB, "leads" | "visits" | "jobs" | "serviceCategories">;

const measure = (place: "lead" | "visit", ctx: { leadId?: string; visitId?: string; propertyId?: string }) =>
  placeActions(place, on, { role: "director", ...ctx, trade: placeTrade(db, ctx) }, undefined, data).filter((a) => a.module === "gutters");

describe("#3405: a lead's direction decides the module's place", () => {
  it("a gutters lead — «Замер»", () => expect(measure("lead", { leadId: "l-gut" })).not.toHaveLength(0));
  it("a roofing lead — nothing from Gutters", () => expect(measure("lead", { leadId: "l-roof" })).toEqual([]));
  it("a lead without a direction — «Замер», as before", () => expect(measure("lead", { leadId: "l-none" })).not.toHaveLength(0));
  it("a direction of the company's own name — unknown, «Замер» (nobody can tell the work by a name)", () =>
    expect(measure("lead", { leadId: "l-own" })).not.toHaveLength(0));
  it("a visit of a roofing lead, a visit of a roofing job — nothing; of a gutters job — «Замер»", () => {
    expect(measure("visit", { visitId: "v-roof-lead", leadId: "l-roof" })).toEqual([]);
    expect(measure("visit", { visitId: "v-job-roof", propertyId: "p1" })).toEqual([]);
    expect(measure("visit", { visitId: "v-job-gut", propertyId: "p1" })).not.toHaveLength(0);
  });
  it("other places do not look at the direction (a client, an address)", () => {
    const a = placeActions("property", on, { role: "director", propertyId: "p1", trade: "roofing" }, undefined, data);
    expect(a.filter((x) => x.module === "gutters")).not.toHaveLength(0);
  });
});

describe("the rule, pure", () => {
  it("the preset key of a direction; its own name or none — unknown", () => {
    expect(tradeKeyOf(db, "c-roof")).toBe("roofing");
    expect(tradeKeyOf(db, "c-own")).toBeUndefined();
    expect(tradeKeyOf(db, undefined)).toBeUndefined();
  });
  it("a module without trades serves every direction; with — its own and the unknown", () => {
    expect(servesTrade(undefined, "roofing")).toBe(true);
    expect(servesTrade(["gutters"], "roofing")).toBe(false);
    expect(servesTrade(["gutters"], "gutters")).toBe(true);
    expect(servesTrade(["gutters"], undefined)).toBe(true);
  });
  it("the module declares its direction", () => expect(gutters.trades).toEqual(["gutters"]));
});
