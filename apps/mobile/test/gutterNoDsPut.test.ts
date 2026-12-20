/**
 * #4874 (rule 33; code-review): «Поставить downspout» under the gutter of «Нет downspout» puts the chain's downspouts by the rule — a gutter
 * drawn by hand, and an automatic chain whose downspouts were taken off by hand (`dsAutoOff`: the rule wanted none — it put nothing).
 */
import { describe, expect, it } from "vitest";
import { drawingChecks } from "../src/modules/gutters/canvas/checks";
import { putForHint, type AutoDsOptions } from "../src/modules/gutters/canvas/autoDs";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, over: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...over } });
const ds = (id: string, runId: string, atIn: number): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn }) as DrawnDownspout;
let n = 0;
const opts: AutoDsOptions = { spacingIn: 480, edgeIn: 36, attrs: DEFAULT_DS_ATTRS as AutoDsOptions["attrs"], newId: () => `n${++n}` };
const noDs = (d: Drawing) => drawingChecks(d).filter((h) => h.code === "no_ds");
const on = (d: Drawing, runId: string) => d.downspouts.filter((x) => x.runId === runId).length;

describe("unit:gutterNoDsPut — «Нет downspout» → «Поставить downspout» (#4874)", () => {
  it("a gutter drawn by hand with no downspout: one is put, the finding is gone", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [360, 0]), run("b", [0, 240], [480, 240])], downspouts: [ds("d1", "a", 0)] };
    const h = noDs(d).find((x) => x.runIds.includes("b"))!;
    expect(h).toBeDefined();
    const next = putForHint(d, h, opts);
    expect(on(next, "b")).toBeGreaterThanOrEqual(1);
    expect(noDs(next).some((x) => x.runIds.includes("b"))).toBe(false);
    expect(on(next, "a")).toBe(1); // the other chain as it was
  });
  it("an automatic chain whose downspout was taken off by hand (dsAutoOff): the press puts it back (it put nothing before)", () => {
    const d: Drawing = { runs: [run("a", [0, 0], [360, 0]), run("b", [0, 240], [360, 240], { dsAuto: true, dsAutoOff: 1 })], downspouts: [ds("d1", "a", 0)] };
    const h = noDs(d).find((x) => x.runIds.includes("b"))!;
    expect(h).toBeDefined();
    const next = putForHint(d, h, opts);
    expect(on(next, "b")).toBeGreaterThanOrEqual(1);
    expect(noDs(next).some((x) => x.runIds.includes("b"))).toBe(false);
  });
});
