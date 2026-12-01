/** Pipeline pause (#1087, rule 26): a PR is stopped while a «остановка» task is open, unless it carries «починка». */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const repo = join(__dirname, "../../..");
const { decide, stopsFrom, prLabelsFrom } = require("../../../scripts/pipelinePause.cjs") as {
  prLabelsFrom: (csv: string | undefined, current: unknown) => string[];
  decide: (a: { event: string; prLabels: string[]; stops: { number: number }[] }) => { pause: boolean; message: string };
  stopsFrom: (l: unknown) => { number: number }[];
};
const { pickRuns, waitFor, withRetry } = require("../../../scripts/pipelineResume.cjs") as {
  withRetry: <T>(fn: () => T, o?: { tries?: number; pause?: (s: number) => void }) => T;
  waitFor: (runs: { id: number; status: string }[]) => boolean;
  pickRuns: (a: { prs: { number: number; runs: { id: number; conclusion: string; headSha: string; pauseFailed: boolean }[] }[]; prHeads: Record<number, string> }) => number[];
};
const wf = (n: string) => readFileSync(join(repo, ".github/workflows", n), "utf8");

describe("decide: who is paused", () => {
  it("no open stop → the PR runs", () => expect(decide({ event: "pull_request", prLabels: [], stops: [] }).pause).toBe(false));
  it("an open stop and a plain PR → paused, with the number and the plain text", () => {
    const r = decide({ event: "pull_request", prLabels: ["ошибка"], stops: [{ number: 1075 }] });
    expect(r.pause).toBe(true);
    expect(r.message).toContain("пауза: остановка #1075");
    expect(r.message).toContain("починка");
  });
  it("two stops are both named", () => expect(decide({ event: "pull_request", prLabels: [], stops: [{ number: 1 }, { number: 2 }] }).message).toContain("#1, #2"));
  it("the label «починка» lets the PR run through an open stop", () => expect(decide({ event: "pull_request", prLabels: ["починка"], stops: [{ number: 1 }] }).pause).toBe(false));
  it("push to main, the nightly run and a manual run are never paused", () => {
    for (const event of ["push", "schedule", "workflow_dispatch"]) expect(decide({ event, prLabels: [], stops: [{ number: 1 }] }).pause).toBe(false);
  });
  it("pull requests in the issues list are not stops", () => {
    expect(stopsFrom([{ number: 5, pull_request: {} }, { number: 6 }])).toEqual([{ number: 6, title: undefined }]);
    expect(stopsFrom(null)).toEqual([]);
  });
});

describe("waitFor: the resume waits for a run that is still going", () => {
  it("queued / in progress → wait; completed → the answer is known", () => {
    expect(waitFor([{ id: 2, status: "queued" }])).toBe(true);
    expect(waitFor([{ id: 3, status: "in_progress" }, { id: 2, status: "completed" }])).toBe(true);
    expect(waitFor([{ id: 3, status: "completed" }, { id: 2, status: "in_progress" }])).toBe(false);
    expect(waitFor([])).toBe(false);
  });
});

describe("pickRuns: what the resume re-runs", () => {
  const head = { 7: "aaa", 8: "bbb" };
  it("only the newest run of the current head that failed ON the pause, oldest PR first", () => {
    const ids = pickRuns({
      prHeads: head,
      prs: [
        { number: 8, runs: [{ id: 80, conclusion: "failure", headSha: "bbb", pauseFailed: true }] },
        { number: 7, runs: [{ id: 70, conclusion: "failure", headSha: "aaa", pauseFailed: true }, { id: 71, conclusion: "failure", headSha: "old", pauseFailed: true }] },
      ],
    });
    expect(ids).toEqual([70, 80]);
  });
  it("a run that failed on a real test is never re-run", () => {
    expect(pickRuns({ prHeads: head, prs: [{ number: 7, runs: [{ id: 70, conclusion: "failure", headSha: "aaa", pauseFailed: false }] }] })).toEqual([]);
  });
  it("a green or running run is left alone", () => {
    expect(pickRuns({ prHeads: head, prs: [{ number: 7, runs: [{ id: 70, conclusion: "success", headSha: "aaa", pauseFailed: false }] }] })).toEqual([]);
  });
});

describe("the workflows", () => {
  const checks = wf("checks.yml");
  it("every heavy job waits for the pause; the final «checks» is RED when the pause failed (skipped must not read as green)", () => {
    expect(checks).toMatch(/\n  pause:\n[\s\S]*node scripts\/pipelinePause\.cjs/);
    for (const job of ["changes", "fast", "rule22"]) {
      const body = checks.slice(checks.indexOf(`\n  ${job}:\n`)).split(/\n  [a-z0-9-]+:\n/)[1];
      expect(body, job).toMatch(/needs: pause/);
    }
    const final = checks.slice(checks.indexOf("\n  checks:\n"));
    expect(final).toMatch(/needs: \[pause,/);
    expect(final).toMatch(/if: always\(\)/);
    expect(final).toMatch(/needs\.pause\.result \}\}" = "success" \] \|\| \{[^\n]*exit 1/);
  });
  it("the stop and fix labels come from the script and the workflow's if filters on them", () => {
    const resume = wf("pipeline-resume.yml");
    expect(resume).toContain("'остановка'");
    expect(resume).toContain("'починка'");
    expect(resume).toMatch(/cancel-in-progress: false/);
  });
  it("minimal rights: nothing is merged or pushed", () => {
    const resume = wf("pipeline-resume.yml");
    expect(resume).toMatch(/permissions:\n  actions: write\n  issues: read\n  pull-requests: read\n  contents: read\n/);
    expect(resume).not.toMatch(/contents: write|pull-requests: write|issues: write/);
    expect(resume).not.toMatch(/gh pr merge|git push/);
  });
  it("the pause job reads the PR's labels live: it has the number and the right to read it", () => {
    const job = checks.slice(checks.indexOf("\n  pause:\n"), checks.indexOf("\n  changes:\n"));
    expect(job).toContain("PR_NUMBER: ${{ github.event.pull_request.number }}");
    expect(job).toMatch(/pull-requests: read/);
  });
  it("label names and numbers reach the shell through env, never pasted into the command", () => {
    expect(checks).toMatch(/PR_LABELS: \$\{\{ join\(github\.event\.pull_request\.labels\.\*\.name/);
    expect(checks).not.toMatch(/run: [^\n]*\$\{\{ github\.event\.pull_request\.labels/);
  });
});

describe("#1253: «починка» put on after the push still counts (a re-run keeps the old payload)", () => {
  it("label only in the current labels → the fix PR runs", () => {
    const prLabels = prLabelsFrom("", [{ name: "починка" }]);
    expect(decide({ event: "pull_request", prLabels, stops: [{ number: 1253 }] }).pause).toBe(false);
  });
  it("payload and current are merged, junk ignored", () => {
    expect(prLabelsFrom("a, b", [{ name: "b" }, { name: "c" }, null, { x: 1 }]).sort()).toEqual(["a", "b", "c"]);
    expect(prLabelsFrom(undefined, undefined)).toEqual([]);
  });
  it("the pause step passes the PR number so the script can read the labels now", () => {
    expect(wf("checks.yml")).toMatch(/PR_NUMBER: \$\{\{ github\.event\.pull_request\.number \}\}/);
  });
});

describe("pipelineResume: a GitHub server error is tried again (#3298)", () => {
  const fail = (stderr: string) => Object.assign(new Error("Command failed: gh api"), { stderr });
  it("two 502s, then the answer: the answer, after two pauses of 5 and 10 s", () => {
    let n = 0;
    const pauses: number[] = [];
    const r = withRetry(() => { if (++n < 3) throw fail("gh: Server Error (HTTP 502)\n"); return "ok"; }, { pause: (s) => pauses.push(s) });
    expect([r, n, pauses]).toEqual(["ok", 3, [5, 10]]);
  });
  it("a client error (404) is thrown at once, no pause", () => {
    let n = 0;
    const pauses: number[] = [];
    expect(() => withRetry(() => { n++; throw fail("gh: Not Found (HTTP 404)\n"); }, { pause: (s) => pauses.push(s) })).toThrow();
    expect([n, pauses]).toEqual([1, []]);
  });
  it("still 5xx after 3 calls: thrown, so the run is red and the director sees it", () => {
    let n = 0;
    expect(() => withRetry(() => { n++; throw fail("gh: Server Error (HTTP 503)\n"); })).toThrow();
    expect(n).toBe(3);
  });
  it("every gh call of the script goes through the retry", () => {
    const src = readFileSync(join(repo, "scripts/pipelineResume.cjs"), "utf8");
    expect(src).toMatch(/const gh = \(args\) => withRetry\(\(\) => execFileSync\("gh"/);
  });
});
