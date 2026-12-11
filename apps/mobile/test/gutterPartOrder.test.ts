/**
 * #4230 А: «Сохранить» of a part's window keeps the parts' numbers (#4159: Gutter № N, D1, O1 follow the drawing's order). The store's
 * `putElement` keeps an element saved again in its place; a new one goes to the end.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { putElement } from "../src/modules/gutters/data";
import { fromElements, toElements, type ElementRow } from "../src/modules/gutters/canvas/model";
import { partNos } from "../src/modules/gutters/canvas/partNo";
import { DEFAULT_DS_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing, DrawnDownspout, DrawnRun, P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P): DrawnRun => ({ id, a, b, attrs: { ...attrs } });
const ds = (id: string, runId: string, atIn: number, extra: Partial<DrawnDownspout> = {}): DrawnDownspout => ({ ...DEFAULT_DS_ATTRS, id, runId, atIn, ...extra }) as DrawnDownspout;
const d: Drawing = {
  runs: [run("r1", [0, 0], [360, 0]), run("r2", [0, 200], [360, 200])],
  downspouts: [ds("p1", "r1", 0), ds("o1", "r1", 240, { outletOnly: true }), ds("p2", "r2", 0), ds("o2", "r2", 240, { outletOnly: true })],
};
const nosOf = (els: ElementRow[]) => partNos(fromElements(els));

describe("unit:gutterPartOrder — «Сохранить» keeps the numbers (#4230 А)", () => {
  it("an outlet saved again keeps «O1»; the downspouts and gutters keep theirs", () => {
    const rows = toElements(d, "m");
    const before = nosOf(rows);
    const o1 = rows.find((r) => r.id === "o1")!;
    const after = putElement({ ...o1, attrs: { ...o1.attrs, outletScreen: true } })({ measurements: [], elements: rows }).elements;
    expect(after.map((e) => e.id)).toEqual(rows.map((e) => e.id));
    const now = nosOf(after);
    expect([...now.outlet]).toEqual([...before.outlet]);
    expect(now.outlet.get("o1")).toBe(1);
    expect([...now.ds]).toEqual([...before.ds]);
    expect([...now.run]).toEqual([...before.run]);
  });
  it("a gutter saved again keeps «Gutter № 1»; a new element goes to the end (a new number after the others)", () => {
    const rows = toElements(d, "m");
    const r1 = rows.find((r) => r.id === "r1")!;
    const kept = putElement({ ...r1, attrs: { ...r1.attrs, size: "6" } })({ measurements: [], elements: rows }).elements;
    expect(nosOf(kept).run.get("r1")).toBe(1);
    const added = putElement({ ...rows.find((r) => r.id === "o2")!, id: "o3" })({ measurements: [], elements: rows }).elements;
    expect(added[added.length - 1]!.id).toBe("o3");
    expect(nosOf(added).outlet.get("o3")).toBe(3);
  });
});
