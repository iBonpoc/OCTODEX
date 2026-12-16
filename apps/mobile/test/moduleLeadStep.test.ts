/**
 * #4471 (#4461 А, решение руководителя смены 41): a module gives the lead's step («Сделать смету» / «Обновить смету» from its thing)
 * through `ModuleDef.leadStep`; the core asks `moduleLeadStep` and never knows what the thing is. Only an active module; a module that
 * fails gives none; a lead the db does not have — none.
 */
import { describe, expect, it } from "vitest";
import type { DB } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { moduleLeadStep, registerModule, type ModuleDef } from "../src/modules/registry";

const FUTURE = new Date(Date.now() + 5 * 86_400_000).toISOString();
const base = { titleKey: "mod.gutters.title", hintKey: "mod.gutters.hint", trialDays: 7, priceCentsMonthly: 0 } as const;
let seen: { id: string; propertyId?: string } | null = null;
registerModule({
  ...base,
  key: "steptest",
  leadStep: (lead, _db, data) => {
    seen = lead;
    const d = data as { made?: string[] } | undefined;
    if (!d) return null;
    return d.made?.includes(lead.id)
      ? { kind: "update", labelKey: "mod.gutters.drawing", icon: "ruler", href: `/x/${lead.id}?update=1` }
      : { kind: "make", labelKey: "mod.gutters.drawing", icon: "ruler", href: `/x/${lead.id}` };
  },
} as ModuleDef);
registerModule({ ...base, key: "stepboom", leadStep: () => { throw new Error("boom"); } } as ModuleDef);

function dbWith(on: string[], data: Record<string, unknown> = {}): DB {
  const seed = makeSeed();
  return {
    ...seed,
    company: { ...seed.company!, modules: Object.fromEntries(on.map((k) => [k, { enabled: true, trialEndsAt: FUTURE, settings: {}, rowVersion: 1 }])) },
    moduleData: data,
  } as DB;
}

describe("#4471: a module's step of a lead (ModuleDef.leadStep → moduleLeadStep)", () => {
  it("С1: an active module with a thing for the lead — its step, «make» first, «update» once made; the lead's id and address go in", () => {
    const db = dbWith(["steptest"], { steptest: {} });
    const lead = db.leads.find((l) => l.propertyId) ?? db.leads[0]!;
    expect(moduleLeadStep(db, lead.id)).toEqual({ module: "steptest", kind: "make", labelKey: "mod.gutters.drawing", icon: "ruler", href: `/x/${lead.id}` });
    expect(seen).toEqual({ id: lead.id, ...(lead.propertyId ? { propertyId: lead.propertyId } : {}) });
    expect(moduleLeadStep({ ...db, moduleData: { steptest: { made: [lead.id] } } }, lead.id)?.kind).toBe("update");
  });
  it("С2: the module off (or its trial over) — no step: the lead keeps the core's own", () => {
    const db = dbWith([], { steptest: {} });
    expect(moduleLeadStep(db, db.leads[0]!.id)).toBeNull();
  });
  it("С3: nothing for this lead (the module says null), a lead the db does not have — no step", () => {
    const db = dbWith(["steptest"]);
    expect(moduleLeadStep(db, db.leads[0]!.id)).toBeNull();
    expect(moduleLeadStep(dbWith(["steptest"], { steptest: {} }), "no-such-lead")).toBeNull();
  });
  it("С4: a module that fails gives none, and does not hide the next module's step", () => {
    const db = dbWith(["stepboom", "steptest"], { steptest: {} });
    expect(moduleLeadStep(db, db.leads[0]!.id)?.module).toBe("steptest");
    expect(moduleLeadStep(dbWith(["stepboom"]), db.leads[0]!.id)).toBeNull();
  });
});
