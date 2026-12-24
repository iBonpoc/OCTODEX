/** #802 (audit D-02): the cloud scenarios start on a PR that changes the code which talks to the server — not only src/cloud.
 *  #4881 (queue stop 20.12): src/data/** and src/features/** were taken off (~60 runs a day); the nightly covers them. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const yml = readFileSync(join(__dirname, "../../../.github/workflows/cloud.yml"), "utf8");
const prPaths = (yml.match(/pull_request:\n\s+paths:\n((?:\s+(?:- '.*'|#.*)\n)+)/)?.[1] ?? "").split("\n").map((l) => l.trim().match(/^- '(.*)'$/)?.[1]).filter(Boolean) as string[];

describe("cloud.yml: which PRs start the cloud scenarios", () => {
  it("reads the path list", () => expect(prPaths.length).toBeGreaterThan(4));
  it.each(["apps/mobile/src/data/**", "apps/mobile/src/features/**"])("%s does not start it (the nightly does, #4881)", (p) => {
    expect(prPaths).not.toContain(p);
    expect(yml).toMatch(/^ {2}workflow_call:/m);
  });
  it.each(["supabase/**", "apps/mobile/src/cloud/**", "apps/mobile/e2e/cloud/**", ".github/workflows/cloud.yml"])("%s starts it", (p) => {
    expect(prPaths).toContain(p);
  });
});

/** 24.12: the phone got an update at daytime with a cloud spec behind, seen only afterwards. The phone batch starts from a green
 *  nightly «Checks» (release.yml), so the nightly «Checks» itself runs the cloud scenarios on its commit and needs them green. */
describe("the nightly Checks and the cloud scenarios", () => {
  const checks = readFileSync(join(__dirname, "../../../.github/workflows/checks.yml"), "utf8");
  const job = (name: string) => checks.match(new RegExp(`^ {2}${name}:\\n([\\s\\S]*?)(?=^ {2}[a-z][\\w-]*:\\n|(?![\\s\\S]))`, "m"))?.[1] ?? "";
  const nightly = "github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.nightly)";

  it("the night calls cloud.yml (same commit: a called workflow runs on the caller's)", () => {
    expect(job("cloud")).toContain("uses: ./.github/workflows/cloud.yml");
    expect(job("cloud")).toContain(`if: needs.pause.outputs.light != 'true' && (${nightly})`);
  });
  it("«checks» is green at night only with a green cloud run — skipped or cancelled is red", () => {
    expect(job("checks")).toMatch(/needs: \[[^\]]*\bcloud\b[^\]]*\]/);
    expect(job("checks")).toContain(`if [ "\${{ ${nightly} }}" = "true" ]; then`);
    expect(job("checks")).toContain('[ "${{ needs.cloud.result }}" = "success" ] ||');
  });
});
