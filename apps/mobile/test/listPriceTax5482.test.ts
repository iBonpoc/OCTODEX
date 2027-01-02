/**
 * #5482: the read-only query the leader runs before migration 20261226870000 says what the migration does — the same select, word for word. (What it
 * changes and the way back — supabase/tests/upgrade/20261226870000_*.)
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const plan = (path: string) => /-- plan: begin\n([\s\S]*?)\n\s*-- plan: end/.exec(readFileSync(new URL(`../../../supabase/${path}`, import.meta.url), "utf8"))?.[1]?.trim();

it("unit:listPriceTax5482 — the query before the migration is the migration's own select, and it only reads", () => {
  const file = "checks/20261226870000_count.sql";
  expect(plan("migrations/20261226870000_gutters_list_price_tax.sql")?.length).toBeGreaterThan(1000);
  expect(plan(file)).toBe(plan("migrations/20261226870000_gutters_list_price_tax.sql"));
  expect(readFileSync(new URL(`../../../supabase/${file}`, import.meta.url), "utf8")).toMatch(/begin transaction read only;[\s\S]*rollback;\s*$/);
});
