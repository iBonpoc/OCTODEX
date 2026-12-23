/** #4741 мера Д: a red guard says how to fix it (scripts/failureHint.cjs + the `if: failure()` steps of checks.yml). */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { hintFor, format, KINDS, TABLE } = require("../../../scripts/failureHint.cjs") as {
  hintFor: (t: string, o?: { log?: boolean }) => { id: string; why: string; fix: string } | null;
  format: (h: { id: string; why: string; fix: string }) => string;
  KINDS: Record<string, string>;
  TABLE: unknown[];
};
const yml = readFileSync(new URL("../../../.github/workflows/checks.yml", import.meta.url), "utf8");

describe("failure hints (#4741, measure Д)", () => {
  it("every guard job kind has a hint; the guards' own messages are recognised", () => {
    for (const k of Object.keys(KINDS)) expect(hintFor(KINDS[k]), k).not.toBeNull();
    expect(hintFor("PR не ссылается на задачу до-1.0 в контейнере этапа или эпике (правило 22)")?.fix).toContain("milestone=1");
    expect(hintFor("FAIL test/docsLibrary.test.ts > docs library: header", { log: true })?.fix).toContain("README.md");
    expect(hintFor("FAIL test/nestedRadius.test.ts", { log: true })?.id).toContain("4698");
    expect(hintFor("FAIL test/leaveGuardForms.test.ts", { log: true })?.fix).toContain("useLeaveGuard");
    expect(hintFor("FAIL test/serverCatalog.test.ts", { log: true })?.fix).toContain("revoke all");
    expect(hintFor("AssertionError: milestone-auto.yml: checkout: expected to match /persist-credentials: false/", { log: true })?.fix).toContain("persist-credentials: false");
  });
  it("a PASSED guard file in the log gives no hint: nestedRadius fails, rule22/scenario/numbers tests pass -> the nestedRadius hint", () => {
    const log = [
      " ✓ test/rule22.test.ts (17 tests) 8ms",
      " ✓ test/scenarioGuard.test.ts (30 tests) 5ms",
      " ✓ test/numbersGuard.test.ts (12 tests) 5ms",
      " ✓ test/docsLibrary.test.ts (23 tests) 1525ms",
      " FAIL  test/nestedRadius.test.ts > outer − padding − frame",
      "AssertionError: expected 4 to be 8",
    ].join("\n");
    expect(hintFor(log, { log: true })?.id).toContain("4698");
    // only passed files: nothing failed -> no hint at all
    expect(hintFor(" ✓ test/rule22.test.ts (17 tests) 8ms\n ✓ test/docsLibrary.test.ts (23 tests)", { log: true })).toBeNull();
    // ANSI colours of vitest do not hide the FAIL
    expect(hintFor("\u001b[31m FAIL \u001b[39m test/docsLibrary.test.ts > x", { log: true })?.id).toContain("72");
  });
  it("numbers: each cause has its own hint; the job kind never claims «номер занят»", () => {
    expect(hintFor("::error::x.sql: версия 20261219 не позже последней миграции main (2026) — db push её не примет", { log: true })?.id).toBe("9");
    expect(hintFor("::error::e2e/specs/537-x.cjs: номер 537 уже у 537-y.cjs — номер e2e даёт руководитель", { log: true })?.id).toBe("37");
    expect(hintFor("::error::x: номер зарезервирован за #2067 (supabase/migrations/RESERVED.md)", { log: true })?.why).toContain("зарезервирован");
    const kind = hintFor(KINDS.numbers)!;
    expect(kind.why).not.toContain("занят");
    expect(kind.fix).toContain("::error::");
  });
  it("an unknown error has no hint (no wrong advice)", () => {
    expect(hintFor("Timeout 30000ms exceeded")).toBeNull();
    expect(hintFor("")).toBeNull();
    expect(hintFor("rule22 scenarioGuard уникальн numbersGuard")).toBeNull(); // bare guard names are no longer patterns
  });
  it("the text names the §9 entry, the fix and the local command", () => {
    const f = format(hintFor("FAIL test/docsLibrary.test.ts")!);
    expect(f).toContain("CHECKS.md §9");
    expect(f).toContain("Исправление:");
    expect(f).toContain("npm run check:pr");
    expect(TABLE.length).toBeGreaterThanOrEqual(8);
  });
  it("checks.yml: the hint steps run on failure in the unit job and in the numbers, rule22, scenarios jobs", () => {
    for (const kind of ["numbers", "rule22", "scenarios"]) expect(yml).toContain(`node scripts/failureHint.cjs --kind ${kind}`);
    expect(yml).toContain('node scripts/failureHint.cjs --log "$RUNNER_TEMP/unit.log"');
    expect((yml.match(/How to fix/g) ?? []).length).toBe(5); // packages, unit parts, numbers, rule22, scenarios
    expect((yml.match(/if: failure\(\)\n\s+run: node scripts\/failureHint\.cjs/g) ?? []).length).toBe(5);
  });
  it("the unit step keeps the failing exit code through tee (pipefail)", () => {
    expect((yml.match(/set -o pipefail\n\s+.*2>&1 \| tee "\$RUNNER_TEMP\/unit\.log"/g) ?? []).length).toBe(2); // the packages and the app's parts
  });
  it("the hint never fails the job: the CLI exits 0 on an unknown log", () => {
    expect(readFileSync(new URL("../../../scripts/failureHint.cjs", import.meta.url), "utf8")).toMatch(/process\.exit\(0\)/);
  });
});
