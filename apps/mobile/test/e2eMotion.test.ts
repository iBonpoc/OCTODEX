/**
 * e2e run with reduced motion (07.11, docs/ai/CHECKS.md §1): charts and panels of «Наряд» animate 0.35–0.9 s;
 * screenshots and sizes read mid-animation are flaky. Every browser context of the e2e runner and of specs that
 * open their own context must ask for `reducedMotion: "reduce"` — useReducedMotion() then sets values at once.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../e2e");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith(".cjs") ? [join(dir, d.name)] : []));

describe("e2e browser contexts", () => {
  const withContext = files(root).filter((f) => /\.newContext\(/.test(readFileSync(f, "utf8")));
  it("the runner and the specs open contexts", () => expect(withContext.length).toBeGreaterThanOrEqual(1));
  it.each(withContext.map((f) => [f.slice(root.length + 1)]))("%s asks for reduced motion", (rel) => {
    const src = readFileSync(join(root, rel), "utf8");
    const calls = src.match(/\.newContext\(\{[^)]*\}\)/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(c).toMatch(/reducedMotion:\s*"reduce"/);
  });
  // the specs that turn the animations on (a blink, a height mid-animation, #3928 the autoFocus hidden under a fading window, #5132 the sheet's and the launch's own way in and out, the tape's glide, #5146 the estimate total's fold, #5149 the window that opens after a new downspout's blink, #5505 the editor that glided from the top to the pressed line), by name;
  // (#5521: the red flash of what was just picked — 5530)
  // (#5523: the sheet that goes to what holds the aim by itself, and is not taken back from under the finger — 55234)
  // the list only grows by a bug of that kind
  const MOTION_ON = ["specs/3928-gutters-length-focus-motion.cjs", "specs/443-gutters-ds-blink.cjs", "specs/460-sheet-help-height.cjs", "specs/5132-sheet-boot-motion.cjs", "specs/5295-gutters-3d.cjs", "specs/55234-gutters-aim-photo.cjs", "specs/5525-attention-ack-and-open.cjs", "specs/5537-gutters-pick-flash.cjs", "specs/5546-gutters-pick-itself.cjs"];
  it("only the listed specs turn the animations on", () => {
    const on = files(root).filter((f) => /reducedMotion:\s*"no-preference"/.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length + 1)).sort();
    expect(on).toEqual(MOTION_ON);
  });
});
