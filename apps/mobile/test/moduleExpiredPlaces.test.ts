/**
 * #4442 (founder 18.11 «не пропадать молча», О2): a module's trial is over — its actions that open what is already there
 * (`opens`: «Чертёж») stay in their places, the drawing opens for reading; what makes or changes («Смета из замера», a new
 * «Замер gutter», «＋ Новый замер») goes. Switched off by the director — nothing, as before.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: {} }));
import type { DB, Estimate, EstimateDoc } from "../src/data/types";
import { moduleLeadStep, placeActions, registerModule, type CompanyModule } from "../src/modules/registry";
import gutters from "../src/modules/gutters/module";
import { newDoc } from "../src/features/estimateDoc";

registerModule(gutters);
const DAY = 86_400_000;
const company = (m: Partial<CompanyModule>): { modules: Record<string, CompanyModule> } => ({ modules: { gutters: { enabled: true, settings: {}, rowVersion: 1, ...m } as CompanyModule } });
const TRIAL = company({ trialEndsAt: new Date(Date.now() + 5 * DAY).toISOString() });
const EXPIRED = company({ trialEndsAt: new Date(Date.now() - DAY).toISOString() });
const OFF = company({ enabled: false, trialEndsAt: new Date(Date.now() - DAY).toISOString() });
const data = {
  gutters: {
    measurements: [{ id: "m1", label: null, status: "ready", propertyId: "p1", leadId: "l1", updatedAt: "2026-12-01T10:00:00Z" }],
    elements: [{ id: "r1", measurementId: "m1", kind: "run", geom: {}, attrs: {}, confidence: "drawn" }],
  },
};
const est = { id: "e1", doc: { ...newDoc(), options: [{ id: "o1", name: "O", lines: [{ id: "a", source: { module: "gutters", measurementId: "m1" } }] }] } as unknown as EstimateDoc } as Pick<Estimate, "id" | "doc">;
const ids = (c: ReturnType<typeof company>, place: Parameters<typeof placeActions>[0], ctx: object) =>
  placeActions(place, c, { role: "director", ...ctx }, undefined, data).map((a) => a.id);

describe("#4442: the trial over — what opens stays, what makes goes", () => {
  it("С1: a lead — «Чертёж» in the trial and after it (#5509: «Новый замер» beside it goes with the trial; #4472: no «＋ Смета из замера»; the step is `leadStep`, С6)", () => {
    expect(ids(TRIAL, "lead", { leadId: "l1" })).toEqual(["measure", "measure-new"]);
    expect(ids(EXPIRED, "lead", { leadId: "l1" })).toEqual(["measure"]);
  });
  it("С6: the lead's step «Сделать смету» (#4472) — in the trial; after it none (it would make an estimate)", () => {
    const db = (c: ReturnType<typeof company>) => ({ company: c, leads: [{ id: "l1" }], estimates: [], moduleData: data }) as unknown as DB;
    expect(moduleLeadStep(db(TRIAL), "l1")).toMatchObject({ module: "gutters", kind: "make", labelKey: "mod.gutters.est.make", href: "/module/gutters/view?m=m1&estimate=1" });
    expect(moduleLeadStep(db(EXPIRED), "l1")).toBeNull();
    expect(moduleLeadStep(db(OFF), "l1")).toBeNull();
  });
  it("С2: the estimate's «Чертёж» stays after the trial", () => {
    expect(ids(EXPIRED, "estimate", { estimateId: "e1", estimate: est })).toEqual(["drawing"]);
  });
  it("С3: a lead with no drawing — a new «Замер gutter» goes with the trial (it would make one)", () => {
    expect(ids(TRIAL, "lead", { leadId: "l9" })).toEqual(["measure"]);
    expect(ids(EXPIRED, "lead", { leadId: "l9" })).toEqual([]);
  });
  it("С4: «＋ Новый замер» (home) goes with the trial", () => {
    expect(ids(EXPIRED, "home", {})).toEqual([]);
  });
  it("С5: switched off by the director — nothing, even what opens", () => {
    expect(ids(OFF, "lead", { leadId: "l1" })).toEqual([]);
    expect(ids(OFF, "estimate", { estimateId: "e1", estimate: est })).toEqual([]);
  });
  it("С6: a job's drawing for the crew stays; an address's too", () => {
    expect(ids(EXPIRED, "job", { jobId: "j1", propertyId: "p1" })).toEqual(["measure"]);
    expect(ids(EXPIRED, "property", { propertyId: "p1" })).toEqual(["measure"]);
  });
});
