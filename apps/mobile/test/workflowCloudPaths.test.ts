/** Which runs of «Checks» run the cloud scenarios (cloud.yml, a real Supabase), and that «checks» — the one required check — needs them
 *  green there (CHECKS §9 №222, №226). #802: not only src/cloud; #4881: not src/data/** and src/features/** as a whole (the nightly does). */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { cloudNeeded } = require("../../../scripts/e2eScope.cjs") as { cloudNeeded: (p: unknown) => boolean };
const wf = (f: string) => readFileSync(join(__dirname, "../../../.github/workflows", f), "utf8");
const cloudYml = wf("cloud.yml");
const checks = wf("checks.yml");
const job = (name: string) => checks.match(new RegExp(`^ {2}${name}:\\n([\\s\\S]*?)(?=^ {2}[a-z][\\w-]*:\\n|(?![\\s\\S]))`, "m"))?.[1] ?? "";

describe("which PRs need the cloud scenarios (cloudNeeded)", () => {
  it.each([
    "supabase/migrations/20261225000000_x.sql",
    "supabase/functions/delete-account/index.ts",
    "scripts/cloud-seed.mjs",
    "apps/mobile/e2e/cloud/specs/103-cloud-lead-to-payment.cjs",
    "apps/mobile/e2e/serve.cjs",
    "apps/mobile/e2e/h.cjs",
    "apps/mobile/src/cloud/ops.ts",
    "apps/mobile/src/app/p/[token].tsx",
    "apps/mobile/src/data/store.tsx",
    ".github/workflows/cloud.yml",
  ])("%s → needed", (p) => expect(cloudNeeded(["docs/a.md", p])).toBe(true));
  it("other app code, tests, look and documents → not needed", () => {
    expect(cloudNeeded(["apps/mobile/src/data/types.ts", "apps/mobile/src/features/x/Y.tsx", "apps/mobile/src/app/payments.tsx", "apps/mobile/e2e/specs/01-a.cjs",
      "apps/mobile/test/a.test.ts", "apps/mobile/src/ui/Button.tsx", "docs/supabase/a.md", ".github/workflows/checks.yml"])).toBe(false);
  });
  it("an unreadable or empty file list → needed (never less by accident)", () => {
    for (const p of [null, undefined, [], [""]]) expect(cloudNeeded(p)).toBe(true);
  });
  it("the «changes» job passes the answer on", () => {
    expect(job("changes")).toContain("cloud: ${{ steps.views.outputs.cloud }}");
    expect(readFileSync(join(__dirname, "../../../scripts/e2eScope.cjs"), "utf8")).toContain("`cloud=${cloudNeeded(paths)}`");
  });
});

describe("cloud.yml starts only from checks.yml (and by hand)", () => {
  const on = cloudYml.match(/^on:\n([\s\S]*?)(?=^\S)/m)?.[1] ?? "";
  it("no pull_request or push trigger of its own: a PR would run the scenarios twice", () => {
    expect(on).toMatch(/^ {2}workflow_call:/m);
    expect(on).toMatch(/^ {2}workflow_dispatch:/m);
    expect(on).not.toMatch(/pull_request|push|schedule/);
  });
  it("called on a PR, it holds no key and no concurrency group of its own (checks.yml cancels and queues the runs)", () => {
    expect(cloudYml).not.toMatch(/secrets\./);
    expect(cloudYml).not.toMatch(/^concurrency:/m);
    expect(job("cloud")).toContain("uses: ./.github/workflows/cloud.yml");
    expect(job("cloud")).not.toContain("secrets:");
  });
});

/** The `if` of the job «cloud» and the gate script of «checks», as written in checks.yml, run with given values */
type Ctx = { event: string; light?: string; cloud?: string; result?: string };
const values = ({ event, light = "false", cloud = "", result = "skipped" }: Ctx): Record<string, string> => ({
  "github.event_name": event,
  "needs.pause.outputs.light": light,
  "needs.pause.result": "success",
  "needs.changes.result": "success",
  "needs.changes.outputs.app": "true",
  "needs.changes.outputs.cloud": cloud,
  "needs.changes.outputs.e2e": "none",
  "needs.changes.outputs.draft": "false",
  "needs.cloud.result": result,
  "needs.fast.result": "success",
  "needs.unit.result": "success",
  "needs.bundle.result": event === "schedule" || event === "workflow_dispatch" ? "success" : "skipped",
  "needs.build-web.result": "skipped",
  "needs.e2e.result": "skipped",
  "needs.rule22.result": "success",
  "needs.scenarios.result": "success",
  "needs.numbers.result": "success",
  "contains(github.event.pull_request.labels.*.name, 'натив')": "false",
});
/** a GitHub expression of this file: names → their values, then ==, !=, &&, || and brackets are the same in JS */
function evaluate(expr: string, v: Record<string, string>): string {
  let e = expr;
  for (const k of Object.keys(v).sort((a, b) => b.length - a.length)) e = e.split(k).join(JSON.stringify(v[k]));
  return String(new Function(`return (${e});`)());
}
const cloudRuns = (c: Ctx) => evaluate(job("cloud").match(/^ {4}if: (.+)$/m)![1], values(c)) === "true";
const gate = job("checks").split("- name: All checks green")[1].split("run: |\n")[1];
function checksColour(c: Ctx): "green" | "red" {
  const v = values(c);
  const script = gate.replace(/\$\{\{ (.+?) \}\}/g, (_, x: string) => evaluate(x, v));
  try {
    execFileSync("bash", ["-e", "-c", script], { stdio: "pipe" });
    return "green";
  } catch {
    return "red";
  }
}

describe("«checks» and the cloud scenarios", () => {
  it("«cloud» waits for «changes», and «checks» waits for «cloud»", () => {
    expect(job("cloud")).toContain("needs: [pause, changes]");
    expect(job("checks")).toMatch(/needs: \[[^\]]*\bcloud\b[^\]]*\]/);
  });
  it("a PR on a touched path: they run, and only their success is green", () => {
    const pr = { event: "pull_request", cloud: "true" };
    expect(cloudRuns(pr)).toBe(true);
    expect(checksColour({ ...pr, result: "success" })).toBe("green");
    for (const result of ["failure", "cancelled", "skipped"]) expect(checksColour({ ...pr, result }), result).toBe("red");
  });
  it("no answer from «changes» is not «not needed»", () => {
    expect(checksColour({ event: "pull_request", cloud: "" })).toBe("red");
  });
  it("a PR off these paths: skipped, and «checks» lets it pass", () => {
    const pr = { event: "pull_request", cloud: "false" };
    expect(cloudRuns(pr)).toBe(false);
    expect(checksColour(pr)).toBe("green");
  });
  it("the nightly and a run by hand: always, whatever the paths", () => {
    for (const event of ["schedule", "workflow_dispatch"]) {
      expect(cloudRuns({ event, cloud: "false" })).toBe(true);
      expect(checksColour({ event, cloud: "false", result: "success" })).toBe("green");
      expect(checksColour({ event, cloud: "false", result: "skipped" })).toBe("red");
    }
  });
  it("a push to main and a light run start none", () => {
    expect(cloudRuns({ event: "push", cloud: "true" })).toBe(false);
    expect(checksColour({ event: "push", cloud: "true" })).toBe("green");
    expect(cloudRuns({ event: "pull_request", cloud: "true", light: "true" })).toBe(false);
  });
});
