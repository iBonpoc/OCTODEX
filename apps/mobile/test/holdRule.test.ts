/** #5693: which screens wait behind with what they had, and when they may not (e2e 5693 — the screen itself) */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { heldStore, holdsWhenBehind } from "../src/nav/holdRule";

const world = (over: Partial<{ mode: string; role: string; me: string; company: string; n: number }> = {}) => ({
  mode: over.mode ?? "demo",
  role: over.role ?? "director",
  db: { me: over.me ?? "m1", company: { id: over.company ?? "c1" } },
  n: over.n ?? 0,
});

describe("a screen behind keeps what it had", () => {
  it("behind — what it had; in front — what is now", () => {
    const held = world(), live = world({ n: 1 });
    expect(heldStore(held, live, true)).toBe(held);
    expect(heldStore(held, live, false)).toBe(live);
  });
  it("another person, role, company or mode — never the old world", () => {
    for (const over of [{ me: "m2" }, { role: "tech" }, { company: "c2" }, { mode: "cloud" }]) {
      const live = world(over);
      expect(heldStore(world(), live, true)).toBe(live);
    }
  });
  it("lists and cards, never an editor, a form or a module's screen", () => {
    for (const r of ["leads", "clients", "today", "lead/[id]", "client/[id]", "estimates", "invoice/index"]) expect(holdsWhenBehind(r)).toBe(true);
    for (const r of ["estimate/new", "estimate/[id]", "estimate/signature", "module/[key]/[screen]", "lead/new", "client/edit", "visit/[id]", "job/[id]", "(tabs)"]) expect(holdsWhenBehind(r)).toBe(false);
  });
  it("every held route is a screen of the app", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/nav/holdRule.ts"), "utf8");
    const names = [...src.slice(src.indexOf("new Set(["), src.indexOf("]);")).matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
    for (const n of names) {
      const at = ["", "(tabs)"].map((d) => path.join(__dirname, "../src/app", d, `${n}.tsx`));
      expect(at.some((f) => fs.existsSync(f)), n).toBe(true);
    }
  });
});
