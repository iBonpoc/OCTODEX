/** #4741 мера 2: a «до-1.0» task gets the milestone «Запуск 1.0» by itself; Rule 22 prints the ready fix command. */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { needsMilestone, fixCommand } = require("../../../scripts/milestoneAuto.cjs") as {
  needsMilestone: (i: { labels: string[]; milestone?: string | null; pull_request?: boolean } | null) => boolean;
  fixCommand: (n: number, repo?: string) => string;
};
const { decide } = require("../../../scripts/rule22.cjs") as {
  decide: (a: { body: string; prLabels: string[]; files: string[]; getIssue: (n: number) => Promise<{ labels: string[]; milestone: string | null } | null>; getParent: (n: number) => Promise<number | null> }) => Promise<{ ok: boolean; message?: string }>;
};

describe("milestone auto (#4741)", () => {
  it("a «до-1.0» task without a milestone gets one", () => expect(needsMilestone({ labels: ["до-1.0"] })).toBe(true));
  it("not a pull request, not another milestone, not «после-1.0», not an unlabelled task", () => {
    expect(needsMilestone({ labels: ["до-1.0"], pull_request: true })).toBe(false);
    expect(needsMilestone({ labels: ["до-1.0"], milestone: "После запуска" })).toBe(false);
    expect(needsMilestone({ labels: ["до-1.0", "после-1.0"] })).toBe(false);
    expect(needsMilestone({ labels: ["вопрос"] })).toBe(false);
    expect(needsMilestone(null)).toBe(false);
  });
  it("Rule 22 prints the ready command for a task without the milestone", async () => {
    const r = await decide({ body: "Closes #4692", prLabels: [], files: ["apps/mobile/src/a.ts"], getIssue: async () => ({ labels: ["до-1.0"], milestone: null }), getParent: async () => null });
    expect(r.ok).toBe(false);
    expect(r.message).toContain(`gh issue edit 4692`);
    expect(r.message).toContain(`--milestone "Запуск 1.0"`);
    expect(fixCommand(7, "o/r")).toBe(`gh issue edit 7 --repo o/r --milestone "Запуск 1.0"`);
  });
  it("the workflow runs the script on issues opened/labeled, never on pull requests", () => {
    const y = readFileSync(new URL("../../../.github/workflows/milestone-auto.yml", import.meta.url), "utf8");
    expect(y).toMatch(/types: \[opened, labeled\]/);
    expect(y).toMatch(/issues: write/);
    expect(y).toMatch(/!github\.event\.issue\.pull_request/);
    expect(y).toMatch(/node scripts\/milestoneAuto\.cjs/);
  });
});
