/** #5107, item 6: the monthly «what has grown» report. */
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { report, folder } = require(path.join(__dirname, "../../../scripts/repoSize.cjs")) as {
  report: (files: { path: string; size: number }[], added: string[]) => string;
  folder: (p: string) => string;
};
const MB = 1024 * 1024;

describe("repo size report (#5107)", () => {
  it("groups by the first two folders", () => {
    expect([folder("apps/mobile/src/x.ts"), folder("docs/a.md"), folder("README.md")]).toEqual(["apps/mobile", "docs", "(корень)"]);
  });
  it("sums folders and lists only the new files, the biggest first", () => {
    const md = report(
      [{ path: "docs/specs/a.png", size: 2 * MB }, { path: "docs/specs/b.png", size: 3 * MB }, { path: "old.bin", size: 9 * MB }],
      ["docs/specs/a.png", "docs/specs/b.png", "gone.txt"],
    );
    expect(md).toContain("| docs/specs | 2 | 5.0 |");
    expect(md.indexOf("b.png`")).toBeLessThan(md.indexOf("a.png`"));
    expect(md).not.toContain("`old.bin`");
    expect(md).not.toContain("gone.txt");
  });
});
