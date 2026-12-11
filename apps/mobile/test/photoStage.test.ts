/**
 * #4185 (spec 08 §11.13): every writer of a visit photo's stage asks one rule, photoStageOf — at work a shot is «во время» and
 * never closes the «после» minimum. The «+» menu (FAB) had its own rule (working|signed → after, paid → before) — the plan's review
 * found it. «Перенести в „После“» is one op that changes files.stage only.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const rows: { table: string; patch: Record<string, unknown>; id: unknown }[] = [];
const thenable = (v: unknown) => ({ then: (r: (x: unknown) => unknown, j?: (e: unknown) => unknown) => Promise.resolve(v).then(r, j) });
vi.mock("@/cloud/client", () => ({
  supabase: {
    from: (table: string) => ({
      update: (patch: Record<string, unknown>) => ({ eq: (_k: string, id: unknown) => (rows.push({ table, patch, id }), thenable({ error: null, status: 200 })) }),
      upsert: () => thenable({ error: null, status: 201 }),
    }),
  },
}));
const { applyOp } = await import("../src/cloud/ops");

const SRC = join(__dirname, "..", "src");
const read = (f: string) => readFileSync(join(SRC, f), "utf8");

describe("one rule for the stage (#4185)", () => {
  it("the FAB asks photoStageOf, no rule of its own", () => {
    const fab = read("nav/Fab.tsx");
    expect(fab).toMatch(/const kind = photoStageOf\(v\)/);
    expect(fab).not.toMatch(/=== "working"[^\n]*\? "after"/);
  });
  it("the visit screen's row button and camera open in photoStageOf's stage", () => {
    const s = read("app/visit/[id].tsx");
    expect(s.match(/setCamera\(photoStageOf\(v\)\)/g)?.length).toBe(2);
  });
});

describe("«Перенести в „После“» — photo.stage (#4185)", () => {
  it("updates files.stage of that row only", async () => {
    await applyOp({ k: "photo.stage", id: "p1", stage: "after" }, "c1", "u1");
    expect(rows).toEqual([{ table: "files", patch: { stage: "after" }, id: "p1" }]);
  });
});
