/** #3697: a one-line fit's natural width belongs to the words (and the text size) it was measured for — new words are measured again */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fitKey, natFor } from "../src/ui/templates/headerMath";

describe("fit measure (#3697)", () => {
  it("a width is read only for the words it was measured for", () => {
    const m = { key: fitKey("$0.00", 1), w: 52 };
    expect(natFor(m, fitKey("$0.00", 1))).toBe(52);
    // the sum changed: 0 → the same drawing measures again (no stale width, no wait for an effect)
    expect(natFor(m, fitKey("$1,000.00", 1))).toBe(0);
    // the system text size changed (#2761)
    expect(natFor(m, fitKey("$0.00", 1.3))).toBe(0);
    // nothing measured yet
    expect(natFor({ key: "", w: 0 }, fitKey("", 1))).toBe(0);
  });

  // the cause of «Итого $1,(»: a reset by an effect after the drawing, and a measuring layer that is not remounted — keep both away
  for (const [file, fn] of [["ui/mainStep.tsx", "FitText"], ["ui/templates/screenHeader.tsx", "FitTitle"]] as const) {
    it(`${fn} measures new words in the same drawing (${file})`, () => {
      const s = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
      const body = s.slice(s.indexOf(`function ${fn}(`), s.indexOf(`function ${fn}(`) + 3000);
      expect(body).not.toMatch(/useEffect\(\(\) => setNat\(0\)/);
      expect(body).toMatch(/natFor\(measured, key\)/);
      expect(body).toMatch(/key=\{key\}/);
    });
  }
});
