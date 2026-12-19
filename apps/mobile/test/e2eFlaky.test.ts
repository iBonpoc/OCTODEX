/** #4741 мера Г: one retry of a red e2e run on a pull request only; a green retry is named FLAKY, never hidden. */
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { retryEnabled, shouldRetry, flakyLines, report } = require("../e2e/flaky.cjs") as {
  retryEnabled: (e: Record<string, string | undefined>) => boolean;
  shouldRetry: (a: { enabled: boolean; attempt: number; red: boolean }) => boolean;
  flakyLines: (l: { tag: string; firstError: string }[]) => string[];
  report: (l: { tag: string; firstError: string }[], o: { out: string; summaryFile?: string; log?: (s: string) => void }) => string[];
};
const text = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const run = text("../e2e/run.cjs");
const yml = text("../../../.github/workflows/checks.yml");

describe("e2e retry and FLAKY marks (#4741, measure Г)", () => {
  it("retries are on only with E2E_RETRY=1: nightly, main and a manual run are strict", () => {
    expect(retryEnabled({ E2E_RETRY: "1" })).toBe(true);
    expect(retryEnabled({})).toBe(false);
    expect(retryEnabled({ E2E_RETRY: "" })).toBe(false);
    expect(retryEnabled({ E2E_RETRY: "0" })).toBe(false);
  });
  it("checks.yml sets E2E_RETRY for pull_request ONLY (the expression, not the nightly/main/dispatch)", () => {
    expect(yml).toContain("E2E_RETRY: ${{ github.event_name == 'pull_request' && '1' || '' }}");
    expect((yml.match(/E2E_RETRY/g) ?? []).length).toBe(1); // no other place sets it
  });
  it("a retry is made once, only after a red first attempt", () => {
    expect(shouldRetry({ enabled: true, attempt: 1, red: true })).toBe(true);
    expect(shouldRetry({ enabled: true, attempt: 1, red: false })).toBe(false);
    expect(shouldRetry({ enabled: true, attempt: 2, red: true })).toBe(false);
    expect(shouldRetry({ enabled: false, attempt: 1, red: true })).toBe(false);
  });
  it("a green retry is NAMED: the line, flaky.json, the summary file and the ::warning annotation", () => {
    const dir = mkdtempSync(join(tmpdir(), "flaky-"));
    const summary = join(dir, "summary.md");
    const logged: string[] = [];
    const lines = report([{ tag: "304-estimate-editor-drag.cjs @390 light", firstError: "Timeout 30000ms exceeded\nat …" }], { out: dir, summaryFile: summary, log: (s) => logged.push(s) });
    expect(lines[0]).toContain("⚠ FLAKY: 304-estimate-editor-drag.cjs @390 light");
    expect(lines[0]).toContain("Timeout 30000ms exceeded");
    expect(lines[0]).not.toContain("at …"); // the first line of the error only
    expect(JSON.parse(readFileSync(join(dir, "flaky.json"), "utf8")).runs).toHaveLength(1);
    expect(readFileSync(summary, "utf8")).toContain("Мигалки e2e: 1");
    expect(logged.some((l) => l.startsWith("::warning title=FLAKY e2e (1)::304-estimate-editor-drag.cjs @390 light"))).toBe(true);
  });
  it("no flaky run — nothing is written", () => {
    const dir = mkdtempSync(join(tmpdir(), "flaky-"));
    expect(report([], { out: dir })).toEqual([]);
    expect(existsSync(join(dir, "flaky.json"))).toBe(false);
    expect(flakyLines([])).toEqual([]);
  });
  it("run.cjs: the retry goes through shouldRetry once; a red retry stays red; nothing is skipped", () => {
    expect(run).toContain("flaky.shouldRetry({ enabled: flaky.retryEnabled(process.env), attempt: 1, red: problem !== null })");
    expect(run).toMatch(/const again = await runOne\(file, layout\);\s+if \(again === null\) flakyRuns\.push/);
    expect(run).toMatch(/problem = again;\s+\}\s+if \(problem !== null\) failed\+\+;/);
    expect(run).toContain("flaky.report(flakyRuns, { out: OUT, summaryFile: process.env.GITHUB_STEP_SUMMARY })");
    expect(run).not.toMatch(/\.skip\(|test\.fixme|slow\(\)/);
  });
  it("the final line of the run names the FLAKY runs, so a green log still shows them", () => {
    expect(run).toContain("FLAKY (green only on the retry)");
  });
});
