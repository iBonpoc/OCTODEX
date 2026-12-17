/**
 * #4592 (founder 17.12.2026, #4588 п.4 Б; DS §12.2а п.10): «＋» on an open object only where something new is made for it — the client,
 * the job, the visit, the lead (and «Главная»). An estimate, an invoice, a measurement, a change order, a credit note — no «＋».
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { FAB_SETS } from "../src/nav/sections";

const SRC = join(__dirname, "..", "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(n) ? [p] : [];
  });

/** the object screens that may give «＋» its menu (DS §12.2а п.10 «Есть») */
const HAS_PLUS = ["app/job/[id].tsx", "app/visit/[id].tsx", "features/lead/LeadCard.tsx", "features/client/ClientCard.tsx"];

describe("#4592: «＋» on an open object — by name", () => {
  it("an ObjectScreen gets `create` only on the client, the job, the visit and the lead", () => {
    const found = files(SRC)
      .filter((f) => !f.includes(`${join("features", "showcase")}`) && !f.includes(join("ui", "templates")))
      .filter((f) => {
        const s = readFileSync(f, "utf8");
        return /\bObjectScreen\b/.test(s) && /\bcreate=\{/.test(s);
      })
      .map((f) => relative(SRC, f).split("\\").join("/"))
      .sort();
    expect(found).toEqual([...HAS_PLUS].sort());
  });
  it("«Главная» keeps its menu of five; the lead's menu makes things (estimate, task, visit), it opens nothing", () => {
    expect(FAB_SETS.home.length).toBe(5);
    const lead = readFileSync(join(SRC, "features/lead/LeadCard.tsx"), "utf8");
    const menu = lead.slice(lead.indexOf("const create = open"), lead.indexOf("const onCreate"));
    expect(menu).toMatch(/lead-create-estimate/);
    expect(menu).toMatch(/lead-create-task/);
    expect(menu).toMatch(/lead-create-book/);
    expect(menu).not.toMatch(/router\.push|open\(/);
  });
});
