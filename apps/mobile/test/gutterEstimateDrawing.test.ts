/**
 * #4435 (DS §12.2а, rule 34): an estimate made of a drawing gets «Чертёж» in its row of actions — the module's place `estimate`.
 * One drawing — it opens the measurement's card (not the canvas); two — a choice, the newest first; none or deleted — no cell.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: {} }));
import type { DB, Estimate, EstimateDoc } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { pickLine, pickTitle, placeActions, registerModule } from "../src/modules/registry";
import gutters from "../src/modules/gutters/module";
import { measurementsOfEstimate } from "../src/modules/gutters/estimateLink";
import type { MeasurementRow } from "../src/modules/gutters/canvas/model";
import { newDoc } from "../src/features/estimateDoc";

registerModule(gutters);
const FUTURE = new Date(Date.now() + 5 * 86_400_000).toISOString();
const line = (id: string, measurementId?: string) => ({ id, name: id, quantity: "1", unitPriceCents: 0, group: "material", ...(measurementId ? { source: { module: "gutters", measurementId, at: "2026-12-01T10:00:00Z" } } : {}) });
const est = (lines: ReturnType<typeof line>[]): Estimate =>
  ({ id: "e1", customerId: "c1", propertyId: "p1", title: "T", totalCents: 0, status: "draft", doc: { ...newDoc(), options: [{ id: "o1", name: "Option", lines }] } as unknown as EstimateDoc }) as Estimate;
const M = (id: string, updatedAt: string, label: string | null = null): MeasurementRow => ({ id, label, status: "ready", propertyId: "p1", leadId: null, updatedAt }) as MeasurementRow;

function dbWith(measurements: MeasurementRow[], on = true): DB {
  const seed = makeSeed();
  return {
    ...seed,
    company: { ...seed.company!, modules: on ? { gutters: { enabled: true, trialEndsAt: FUTURE, settings: {}, rowVersion: 1 } } : {} },
    moduleData: { gutters: { measurements, elements: [] } },
  } as DB;
}
const acts = (db: DB, e: Estimate) => placeActions("estimate", db.company, { role: "director", estimateId: e.id, estimate: e }, undefined, db.moduleData);

describe("#4435: «Чертёж» of an estimate made of a drawing", () => {
  it("С1: one drawing → one action «Чертёж» (ruler) to the measurement's card, not the canvas", () => {
    const db = dbWith([M("m1", "2026-12-01T10:00:00Z")]);
    const a = acts(db, est([line("a", "m1"), line("b", "m1"), line("own")]));
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ module: "gutters", id: "drawing", labelKey: "mod.gutters.drawing", icon: "ruler", href: "/module/gutters/view?m=m1" });
    expect(a[0]!.pick).toBeUndefined();
  });
  it("С2: an estimate without lines of a drawing → nothing (no cell, п.3)", () => {
    const db = dbWith([M("m1", "2026-12-01T10:00:00Z")]);
    expect(acts(db, est([line("own")]))).toEqual([]);
  });
  it("С3: the drawing was deleted (lines stay) → nothing, never a dead link", () => {
    const db = dbWith([]);
    expect(acts(db, est([line("a", "m1")]))).toEqual([]);
  });
  it("С4: two drawings → one action with a choice, the newest first (п.4)", () => {
    const db = dbWith([M("old", "2026-11-01T10:00:00Z", "Front"), M("new", "2026-12-05T10:00:00Z")]);
    const a = acts(db, est([line("a", "old"), line("b", "new")]));
    expect(a).toHaveLength(1);
    expect(a[0]!.pick?.items.map((x) => [x.id, pickTitle(x, (k) => k), x.href])).toEqual([
      ["new", "mod.gutters.list.what2", "/module/gutters/view?m=new"], // #5509: no name — what is measured, not «#1»
      ["old", "Front", "/module/gutters/view?m=old"],
    ]);
  });
  it("С5: only the drawings of THIS estimate — another measurement of the same address is not offered", () => {
    const db = dbWith([M("m1", "2026-12-01T10:00:00Z"), M("other", "2026-12-09T10:00:00Z")]);
    expect(measurementsOfEstimate(db.moduleData?.gutters, est([line("a", "m1")])).map((m) => m.id)).toEqual(["m1"]);
  });
  it("С7: the module switched off → nothing (activeModules; what a switched-off module shows — #4442)", () => {
    const db = dbWith([M("m1", "2026-12-01T10:00:00Z")], false);
    expect(acts(db, est([line("a", "m1")]))).toEqual([]);
  });
  it("С6: no estimate in the place's context (an older core) → nothing", () => {
    const db = dbWith([M("m1", "2026-12-01T10:00:00Z")]);
    expect(placeActions("estimate", db.company, { role: "director", estimateId: "e1" }, undefined, db.moduleData)).toEqual([]);
  });
});

describe("#4451: the choice of two drawings says which is which — the day it was changed under the name", () => {
  it("С8: each row carries its moment (the core writes the day, DS §4.5) and the line «Изменён {day}»; the newest first, the name stays", () => {
    const db = dbWith([M("old", "2026-11-03T20:00:00Z", "Front"), M("new", "2026-12-14T20:00:00Z")]);
    const pick = acts(db, est([line("a", "old"), line("b", "new")]))[0]!.pick!;
    expect(pick.atKey).toBe("mod.gutters.pick.changed");
    expect(pick.items.map((x) => [x.id, x.title, x.at])).toEqual([
      ["new", "", "2026-12-14T20:00:00Z"],
      ["old", "Front", "2026-11-03T20:00:00Z"],
    ]);
  });
  it("С9: a drawing without a time (an old phone draft) or with a broken one — no moment, the name alone (never «Invalid Date»)", () => {
    const db = dbWith([M("new", "2026-12-14T20:00:00Z"), { ...M("old", ""), updatedAt: undefined }, M("bad", "not a date")]);
    const items = acts(db, est([line("a", "old"), line("b", "new"), line("c", "bad")]))[0]!.pick!.items;
    expect(items.find((x) => x.id === "old")).toEqual({ id: "old", title: expect.any(String), what: expect.any(Object), href: "/module/gutters/view?m=old" });
    expect(items.find((x) => x.id === "bad")?.at).toBeUndefined();
  });
});

describe("#4451: the core's line under a row of a choice (registry.pickLine, ModulePlaces' sheet)", () => {
  const t = (k: string, p?: Record<string, string>) => `${k}:${p?.day ?? ""}`;
  const day = (iso: string, mid?: boolean) => `${mid ? "mid" : "head"} ${iso}`;
  it("С10: no `at` → the line as before (the module's subtitle, or none) — the client's addresses are untouched", () => {
    expect(pickLine({ subtitle: "Austin" }, undefined, t as never, day)).toBe("Austin");
    expect(pickLine({}, undefined, t as never, day)).toBeUndefined();
    expect(pickLine({}, "mod.gutters.pick.changed", t as never, day)).toBeUndefined();
  });
  it("#5509: what is measured goes before the day under a name; with no name it is the title and is not said twice", () => {
    const what = { key: "mod.gutters.list.what2" as const, params: { ft: 145, ds: 6 } };
    const tt = ((k: string, p?: Record<string, unknown>) => (k === "mod.gutters.list.what2" ? `${p!.ft} ft · ${p!.ds} downspouts` : `Changed ${p!.day}`)) as never;
    const at = "2026-12-14T20:00:00Z";
    expect([pickTitle({ title: "Front", what }, tt), pickLine({ title: "Front", what, at }, "mod.gutters.pick.changed", tt, () => "today")]).toEqual(["Front", "145 ft · 6 downspouts · Changed today"]);
    expect([pickTitle({ title: "", what }, tt), pickLine({ title: "", what, at }, "mod.gutters.pick.changed", tt, () => "today")]).toEqual(["145 ft · 6 downspouts", "Changed today"]);
  });
  it("С11: `at` with the module's key → its words around the core's day in the middle of a line", () => {
    expect(pickLine({ at: "2026-12-14T20:00:00Z" }, "mod.gutters.pick.changed", t as never, day)).toBe("mod.gutters.pick.changed:mid 2026-12-14T20:00:00Z");
    expect(pickLine({ at: "2026-12-14T20:00:00Z" }, undefined, t as never, day)).toBeUndefined();
  });
});
