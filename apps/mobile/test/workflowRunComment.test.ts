/**
 * #3207 (CHECKS §9): in YAML « #» starts a comment even inside a plain (unquoted) scalar. `run: echo "PR #$PR …"` reached
 * bash as `echo "PR` — «unexpected EOF while looking for matching `"'» — and the job «pass» of stand-trigger.yml went red on
 * every label. A one-line `run:` written plain must not hold « #»; a block (`run: |`) or a quoted scalar may.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WF = join(__dirname, "..", "..", "..", ".github", "workflows");

/** Plain one-line `run:` values that YAML cuts at « #». */
export function cutRuns(text: string): string[] {
  return text
    .split("\n")
    .filter((l) => /^\s*(- )?run: [^|>'"\s]/.test(l) && /\s#/.test(l.replace(/^\s*(- )?run: /, "")))
    .map((l) => l.trim());
}

describe("workflows: no « #» inside a plain one-line run (#3207)", () => {
  it("the check catches the broken line and lets the right ones through", () => {
    expect(cutRuns('        run: echo "PR #$PR done"')).toHaveLength(1);
    expect(cutRuns("      - run: npm test # all")).toHaveLength(1);
    expect(cutRuns('        run: echo "PR $PR done"')).toEqual([]);
    expect(cutRuns("        run: |\n          echo \"PR #$PR\"")).toEqual([]);
    expect(cutRuns("        run: 'echo \"PR #1\"'")).toEqual([]);
    expect(cutRuns("        # run: echo #x")).toEqual([]);
  });
  it("no workflow has such a line", () => {
    const files = readdirSync(WF).filter((f) => /\.ya?ml$/.test(f));
    expect(files.length).toBeGreaterThan(5);
    const bad = files.flatMap((f) => cutRuns(readFileSync(join(WF, f), "utf8")).map((l) => `${f}: ${l}`));
    expect(bad).toEqual([]);
  });
});
