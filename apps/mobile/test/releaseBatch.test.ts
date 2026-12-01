/**
 * #3220 (founder 30.11.2026, fast mode until the launch): every green push to main releases the database and the WEB app
 * (gorix.expo.app — the founder looks in Safari); the phone update (EAS Update, channel preview — what the TestFlight build
 * takes) goes out only as a batch: by hand (workflow_dispatch) and on the schedule every 3 days, from the newest green commit of
 * main and only when the app changed since the last batch (tag `released-native`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const rel = readFileSync(join(__dirname, "..", "..", "..", ".github", "workflows", "release.yml"), "utf8");
const job = (name: string) => {
  const m = rel.match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z0-9-]+:\\n|(?![\\s\\S]))`, "m"));
  if (!m) throw new Error(`job ${name} not found in release.yml`);
  return m[1];
};
const step = (j: string, name: string) => {
  const i = j.indexOf(`- name: ${name}`);
  if (i < 0) throw new Error(`step ${name} not found`);
  const next = j.indexOf("\n      - ", i + 1);
  return j.slice(i, next < 0 ? undefined : next);
};

describe("release.yml: the web app on every green push, the phone update in a TestFlight batch (#3220)", () => {
  it("starts after green Checks of main, by hand, and on the schedule every 3 days", () => {
    expect(rel).toMatch(/workflow_run:\n\s+workflows: \[Checks\]/);
    expect(rel).toMatch(/\n  workflow_dispatch:\n/);
    expect(rel).toMatch(/schedule:\n\s+- cron: '41 11 \*\/3 \* \*'/);
  });
  it("the gate says native=true only by hand and on the schedule; a push of main — the web only", () => {
    const g = job("gate");
    expect(g).toContain("native: ${{ steps.g.outputs.native }}");
    const dispatch = g.slice(g.indexOf('"workflow_dispatch" ]; then'), g.indexOf('"schedule" ]; then'));
    expect(dispatch).toContain('echo "native=true"');
    const sched = g.slice(g.indexOf('"schedule" ]; then'), g.indexOf("# a green push"));
    expect(sched).toContain('echo "native=true"');
    expect(g.slice(g.indexOf("# a green push"))).toContain('echo "native=false"');
  });
  it("the schedule sends only a green commit, and nothing when the app did not change since the last batch", () => {
    const g = job("gate");
    expect(g).toContain("check_name=checks");
    expect(g).toMatch(/\[ "\$res" = "success" \] \|\| no "the TestFlight batch/);
    expect(g).toContain("refs/tags/released-native");
    expect(g).toMatch(/docs_only "\$\(git diff --name-only released-native "\$sha"\)" && no/);
    expect(g).toMatch(/checks: read/);
  });
  it("the phone update and its check run only in a batch; the web app and the database always", () => {
    const p = job("publish");
    expect(step(p, "Publish the Expo Go update (channel preview)")).toContain("if: needs.gate.outputs.native == 'true'");
    expect(step(p, "Check that Expo serves the new update")).toContain("if: needs.gate.outputs.native == 'true'");
    expect(step(p, "Deploy the web app (production)")).not.toContain("if:");
    expect(step(p, "Build the web app")).not.toContain("if:");
    expect(job("migrate")).toContain("if: needs.gate.outputs.go == 'true'");
    expect(step(p, "Mark this commit the last TestFlight batch (tag `released-native`)")).toContain("if: needs.gate.outputs.native == 'true'");
  });
  it("the database still goes before the app: publish needs migrate", () => {
    expect(job("publish")).toMatch(/needs: \[gate, migrate\]/);
  });
});
