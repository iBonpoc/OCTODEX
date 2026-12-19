/** #4741 мера Д: a red guard says how to fix it (scripts/failureHint.cjs + the `if: failure()` steps of checks.yml). */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { hintFor, format, KINDS, TABLE } = require("../../../scripts/failureHint.cjs") as {
  hintFor: (t: string) => { id: string; why: string; fix: string } | null;
  format: (h: { id: string; why: string; fix: string }) => string;
  KINDS: Record<string, string>;
  TABLE: unknown[];
};
const yml = readFileSync(new URL("../../../.github/workflows/checks.yml", import.meta.url), "utf8");

describe("failure hints (#4741, measure Д)", () => {
  it("every guard job kind has a hint; the guards' own messages are recognised", () => {
    for (const k of Object.keys(KINDS)) expect(hintFor(KINDS[k]), k).not.toBeNull();
    expect(hintFor("PR не ссылается на задачу до-1.0 в контейнере этапа или эпике (правило 22)")?.fix).toContain("milestone=1");
    expect(hintFor("FAIL test/docsLibrary.test.ts > docs library: header")?.fix).toContain("README.md");
    expect(hintFor("FAIL test/nestedRadius.test.ts")?.id).toContain("4698");
    expect(hintFor("FAIL test/leaveGuardForms.test.ts")?.fix).toContain("useLeaveGuard");
    expect(hintFor("FAIL test/serverCatalog.test.ts")?.fix).toContain("revoke all");
    expect(hintFor("milestone-auto.yml: checkout: expected to match /persist-credentials: false/")?.fix).toContain("persist-credentials: false");
  });
  it("an unknown error has no hint (no wrong advice)", () => {
    expect(hintFor("Timeout 30000ms exceeded")).toBeNull();
    expect(hintFor("")).toBeNull();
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
    expect((yml.match(/How to fix/g) ?? []).length).toBe(4);
    expect((yml.match(/if: failure\(\)\n\s+run: node scripts\/failureHint\.cjs/g) ?? []).length).toBe(4);
  });
  it("the unit step keeps the failing exit code through tee (pipefail)", () => {
    expect(yml).toMatch(/set -o pipefail\n\s+\(npm run typecheck && npm test\) 2>&1 \| tee "\$RUNNER_TEMP\/unit\.log"/);
  });
  it("the hint never fails the job: the CLI exits 0 on an unknown log", () => {
    expect(readFileSync(new URL("../../../scripts/failureHint.cjs", import.meta.url), "utf8")).toMatch(/process\.exit\(0\)/);
  });
});
