/** #4741 (queue stop of 19.12, the lead's decision): rule 27 «сейчас только веб» — a PR builds no iOS/Android bundle; main, the nightly,
 *  a manual run and a PR with the label «натив» still do. «checks» reads a skipped bundle on such a PR as green, but never on main/nightly. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const yml = readFileSync(new URL("../../../.github/workflows/checks.yml", import.meta.url), "utf8");
const job = (name: string) => {
  const m = yml.match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z0-9-]+:\\n|(?![\\s\\S]))`, "m"));
  if (!m) throw new Error(`job ${name} not found`);
  return m[1];
};

describe("the phone bundle is off on a PR (rule 27)", () => {
  it("the bundle job runs on main / the nightly / by hand, and on a PR only with the label «натив»", () => {
    expect(job("bundle")).toContain("(github.event_name != 'pull_request' || contains(github.event.pull_request.labels.*.name, 'натив'))");
    expect(job("bundle")).toContain("needs.changes.outputs.app == 'true' && needs.changes.outputs.draft != 'true'");
  });
  it("«checks» reads a skipped bundle as green ONLY on a pull request without the label (main/nightly: skipped stays red)", () => {
    const c = job("checks");
    expect(c).toContain(`[ "\${{ github.event_name }}" = "pull_request" ] && [ "\${{ contains(github.event.pull_request.labels.*.name, 'натив') }}" = "false" ] && [ "$bundle" = "skipped" ]; then bundle=success; fi`);
    // the final condition still needs bundle=success
    expect(c).toContain('[ "$bundle" = "success" ] ||');
  });
  it("the bundle job still builds both platforms with the Expo checks (nothing weakened where it runs)", () => {
    expect(job("bundle")).toContain("npx expo export --platform ios --platform android");
    expect(job("bundle")).toContain("expo-doctor");
  });
});
