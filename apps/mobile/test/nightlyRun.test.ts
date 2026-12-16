/**
 * #4506: the nightly full matrix starts at 10:17 UTC from the lead's scheduled task (a dispatch of Checks with nightly=true);
 * GitHub's cron queues scheduled runs 15–21 h late and stays only as a fallback. A nightly is known by its title
 * «Checks · nightly» (the API gives no inputs of a run); one that comes again on a commit whose nightly is done repeats its
 * colour instead of running the matrix again. scripts/nightlyRun.cjs decides; the wiring in checks.yml and release.yml below.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
type Run = { id: number | string; event: string; display_title?: string; head_sha: string; status: string; conclusion: string | null; created_at: string };
const N = require("../../../scripts/nightlyRun.cjs") as {
  NIGHTLY_TITLE: string;
  isNightly: (r: Partial<Run>) => boolean;
  repeatOf: (runs: Run[], me: { sha: string; ownId: number | string; now: number }) => { id: string; conclusion: string } | null;
};

const SHA = "a".repeat(40);
const NOW = Date.parse("2026-12-17T06:00:00Z");
const run = (o: Partial<Run>): Run => ({ id: 1, event: "workflow_dispatch", display_title: N.NIGHTLY_TITLE, head_sha: SHA, status: "completed", conclusion: "success", created_at: "2026-12-16T10:17:00Z", ...o });

describe("nightlyRun — which run is the nightly", () => {
  it("the cron, and a dispatch titled «Checks · nightly»; not a push, not a plain dispatch (a full run by hand)", () => {
    expect(N.NIGHTLY_TITLE).toBe("Checks · nightly");
    expect(N.isNightly({ event: "schedule", display_title: "Checks" })).toBe(true);
    expect(N.isNightly({ event: "workflow_dispatch", display_title: N.NIGHTLY_TITLE })).toBe(true);
    expect(N.isNightly({ event: "workflow_dispatch", display_title: "Checks" })).toBe(false);
    expect(N.isNightly({ event: "push", display_title: N.NIGHTLY_TITLE })).toBe(false);
  });
});

describe("nightlyRun — a nightly that comes again on the same commit", () => {
  const me = { sha: SHA, ownId: 99, now: NOW };
  it("the late cron after the 10:17 dispatch on the same commit repeats it (its colour, red too)", () => {
    expect(N.repeatOf([run({ id: 7 })], me)).toEqual({ id: "7", conclusion: "success" });
    expect(N.repeatOf([run({ id: 7, conclusion: "failure" })], me)).toEqual({ id: "7", conclusion: "failure" });
    expect(N.repeatOf([run({ id: 7, event: "schedule", display_title: "Checks · nightly" })], me)?.id).toBe("7");
  });
  it("two finished nightlies of the commit: a red one wins (red stays red); both green — the newest", () => {
    const r = N.repeatOf([run({ id: 5, conclusion: "failure", created_at: "2026-12-16T09:00:00Z" }), run({ id: 6, created_at: "2026-12-16T12:00:00Z" })], me);
    expect(r).toEqual({ id: "5", conclusion: "failure" });
    expect(N.repeatOf([run({ id: 5, created_at: "2026-12-16T09:00:00Z" }), run({ id: 6, created_at: "2026-12-16T12:00:00Z" })], me)).toEqual({ id: "6", conclusion: "success" });
  });
  it("the 24 h window: 23:59 ago repeats, 24:00 ago runs the matrix", () => {
    expect(N.repeatOf([run({ created_at: "2026-12-16T06:01:00Z" })], me)).not.toBeNull();
    expect(N.repeatOf([run({ created_at: "2026-12-16T06:00:00Z" })], me)).toBeNull();
  });
  it("runs the matrix: another commit, older than 24 h, still running, cancelled, not a nightly, or itself", () => {
    expect(N.repeatOf([run({ head_sha: "b".repeat(40) })], me)).toBeNull();
    expect(N.repeatOf([run({ created_at: "2026-12-16T05:59:00Z" })], me)).toBeNull();
    expect(N.repeatOf([run({ status: "in_progress", conclusion: null })], me)).toBeNull();
    expect(N.repeatOf([run({ conclusion: "cancelled" })], me)).toBeNull();
    expect(N.repeatOf([run({ event: "push", display_title: "Merge …" })], me)).toBeNull();
    expect(N.repeatOf([run({ event: "workflow_dispatch", display_title: "Checks" })], me)).toBeNull();
    expect(N.repeatOf([run({ id: 99 })], me)).toBeNull();
    expect(N.repeatOf([], me)).toBeNull();
  });
});

describe("nightlyRun — the wiring", () => {
  const yml = readFileSync(join(__dirname, "../../../.github/workflows/checks.yml"), "utf8");
  const rel = readFileSync(join(__dirname, "../../../.github/workflows/release.yml"), "utf8");
  it("checks.yml: the input nightly, the title, the cron kept as a fallback", () => {
    expect(yml).toMatch(/workflow_dispatch:\n\s+inputs:\n\s+nightly:\n[\s\S]*?type: boolean\n\s+default: false/);
    expect(yml).toContain("run-name: ${{ (github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.nightly)) && 'Checks · nightly' || '' }}");
    expect(yml).toContain("- cron: '17 10 * * *'");
  });
  it("checks.yml: the pause job finds a repeat (it may read the runs), the light run takes it, «checks» has its colour", () => {
    expect(yml).toContain("run: node scripts/nightlyRun.cjs dup");
    expect(yml).toMatch(/pause:[\s\S]*?actions: read[\s\S]*?light: \$\{\{ steps\.light\.outputs\.light == 'true' \|\| steps\.nightly\.outputs\.dup == 'true' \}\}/);
    expect(yml).toContain("if: needs.pause.outputs.light == 'true' && needs.pause.outputs.nightly_dup != 'true'");
    expect(yml).toMatch(/if: needs\.pause\.outputs\.nightly_dup == 'true'\n\s+env:\n\s+PREV: \$\{\{ needs\.pause\.outputs\.nightly_prev \}\}[\s\S]*?\[ "\$PREV" = "success" \]/);
  });
  it("checks.yml: a red nightly (cron or nightly=true) opens nightly-red, a repeated one does not", () => {
    expect(yml).toContain("if: failure() && (github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.nightly)) && needs.pause.outputs.nightly_dup != 'true'");
  });
  it("release.yml: the TestFlight batch after the nightly — the cron or the dispatch titled nightly; a plain dispatch releases nothing", () => {
    expect(rel).toContain("RUN_TITLE: ${{ github.event.workflow_run.display_title }}");
    expect(rel).toContain('[ "$ev" = "workflow_dispatch" ] && [ "$RUN_TITLE" = "Checks · nightly" ] && ev=schedule');
    expect(rel).toContain('[ "$ev" = "push" ] || [ "$ev" = "schedule" ] || no "checks event $ev"');
    // the title is matched exactly as checks.yml writes it
    expect(yml).toContain(`'${N.NIGHTLY_TITLE}'`);
  });
});
