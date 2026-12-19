/** #4741 мера Г2: a flaky spec becomes ONE task «мигалка e2e: <спека>»; a repeat is a counter comment, never a second task. */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
type Entry = { spec: string; tags: string[]; firstError: string };
const { collect, decide, titleOf, code, LABELS, MILESTONE, MARK } = require("../../../scripts/flakyIssue.cjs") as {
  collect: (f: { runs: { tag: string; firstError?: string }[] }[]) => Entry[];
  decide: (a: { entry: Entry; existing: { number: number } | null; comments?: string[]; pr: string; runId: string; runUrl: string }) => { action: string; title?: string; labels?: string[]; milestone?: string; body?: string; number?: number; why?: string };
  titleOf: (s: string) => string;
  code: (s: string) => string;
  LABELS: string[]; MILESTONE: string; MARK: string;
};
const yml = readFileSync(new URL("../../../.github/workflows/checks.yml", import.meta.url), "utf8");
const entry: Entry = { spec: "304-estimate-editor-drag.cjs", tags: ["304-estimate-editor-drag.cjs @390 light"], firstError: "Timeout 30000ms exceeded" };
const base = { pr: "4770", runId: "555", runUrl: "https://github.com/o/r/actions/runs/555" };

describe("flaky issue (#4741, measure Г2)", () => {
  it("collect: one entry per spec, its views merged, first error line only, sorted", () => {
    const r = collect([
      { runs: [{ tag: "304-x.cjs @390 light", firstError: "Timeout\nstack" }, { tag: "10-a.cjs @820 dark", firstError: "boom" }] },
      { runs: [{ tag: "304-x.cjs @1280 dark", firstError: "other" }, { tag: "304-x.cjs @390 light" }] },
    ]);
    expect(r.map((e) => e.spec)).toEqual(["10-a.cjs", "304-x.cjs"]);
    expect(r[1].tags).toEqual(["304-x.cjs @390 light", "304-x.cjs @1280 dark"]);
    expect(r[1].firstError).toBe("Timeout");
    expect(collect([])).toEqual([]);
    expect(collect([{ runs: [] }, {} as never])).toEqual([]);
  });
  it("no open task with that title: create one — exact title, nightly-red + до-1.0, milestone, the run marker", () => {
    const d = decide({ entry, existing: null, ...base });
    expect(d.action).toBe("create");
    expect(d.title).toBe("мигалка e2e: 304-estimate-editor-drag.cjs");
    expect(d.title).toBe(titleOf(entry.spec));
    expect(d.labels).toEqual(["nightly-red", "до-1.0"]);
    expect(LABELS).toEqual(d.labels);
    expect(d.milestone).toBe(MILESTONE);
    expect(MILESTONE).toBe("Запуск 1.0");
    expect(d.body).toContain("<!-- flaky-run:555 -->");
    expect(d.body).toContain("PR #4770");
  });
  it("an open task exists: a counter COMMENT, no second task; the counter counts the first occurrence", () => {
    const first = decide({ entry, existing: { number: 4800 }, comments: [], ...base });
    expect(first).toMatchObject({ action: "comment", number: 4800 });
    expect(first.body).toContain(`${MARK} (№2)`);
    const third = decide({ entry, existing: { number: 4800 }, comments: [`${MARK} (№2): x\n<!-- flaky-run:1 -->`, "обычный комментарий человека"], ...base });
    expect(third.body).toContain("(№3)");
  });
  it("the same workflow run twice (a re-run, parallel parts) is a no-op: no duplicate comment", () => {
    const d = decide({ entry, existing: { number: 4800 }, comments: [`${MARK} (№2): x\n<!-- flaky-run:555 -->`], ...base });
    expect(d.action).toBe("none");
  });
  it("no BARE @ in a public task or comment: views and the error go in code spans (a bare @name notifies other accounts)", () => {
    const evil: Entry = { spec: "9-a.cjs", tags: ["9-a.cjs @390 light", "9-a.cjs @octocat dark"], firstError: "expected `x` @someone-else to be 1\nline" };
    const bare = (s: string) => s.replace(/`[^`]*`/g, "").match(/@[\w-]+/g);
    const created = decide({ entry: evil, existing: null, ...base });
    const commented = decide({ entry: evil, existing: { number: 1 }, comments: [], ...base });
    expect(bare(created.body!)).toBeNull();
    expect(bare(commented.body!)).toBeNull();
    expect(created.body).toContain("`9-a.cjs @390 light`");
    expect(code("a`b @x\nc")).toBe("`a b @x c`"); // backticks and newlines cannot break out of the span
  });
  it("checks.yml: the job runs for a PR of THIS repository only, with minimal job permissions, and never reddens `checks`", () => {
    const job = yml.slice(yml.indexOf("  flaky-report:"), yml.indexOf("\n  checks:\n"));
    expect(job).toContain("github.event.pull_request.head.repo.full_name == github.repository");
    expect(job).toContain("github.event_name == 'pull_request'");
    expect(job).toMatch(/permissions:\n\s+contents: read\n\s+issues: write\n/);
    expect(job).toContain("continue-on-error: true");
    expect(job).toContain("persist-credentials: false");
    expect(job).toContain("node scripts/flakyIssue.cjs flaky-in");
    const checksNeeds = /\n  checks:\n[\s\S]*?needs: \[([^\]]*)\]/.exec(yml)![1];
    expect(checksNeeds).not.toContain("flaky-report");
    expect(yml).not.toMatch(/issues: write[\s\S]{0,400}\n  checks:\n[\s\S]*issues: write/); // the write right lives on this one job only
  });
  it("the e2e job uploads the small flaky.json artifact for every part (also on a red run)", () => {
    expect(yml).toMatch(/name: flaky-\$\{\{ matrix\.view \}\}-\$\{\{ matrix\.part \}\}\n\s+path: apps\/mobile\/e2e\/out\/flaky\.json\n\s+if-no-files-found: ignore/);
  });
});
