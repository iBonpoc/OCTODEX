/** #4741 мера В: `npm run check:e2e:affected` finds the e2e specs that read a text or a testID the branch removed or changed. */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { removedTokens, affected, RUN_MAX } = require("../../../scripts/affectedSpecs.cjs") as {
  removedTokens: (d: string) => { texts: string[]; ids: string[] };
  affected: (d: string, s: Record<string, string>) => { spec: string; why: string[] }[];
  RUN_MAX: number;
};

const diff = [
  "diff --git a/apps/mobile/src/i18n/ru.ts b/apps/mobile/src/i18n/ru.ts",
  "--- a/apps/mobile/src/i18n/ru.ts",
  "+++ b/apps/mobile/src/i18n/ru.ts",
  '-  "settings.mine": "Мои настройки",',
  '+  "settings.mine": "Профиль",',
  '-  "x.n": "{n} шт",',
  "diff --git a/apps/mobile/src/ui/Row.tsx b/apps/mobile/src/ui/Row.tsx",
  "--- a/apps/mobile/src/ui/Row.tsx",
  "+++ b/apps/mobile/src/ui/Row.tsx",
  '-  <View testID="row-chevron">',
  "-  testID: 'tile-old',",
  '+  <View testID="row-arrow">',
].join("\n");
const specs = {
  "e2e/specs/134-settings.cjs": 'await page.getByText("Мои настройки").click();',
  "e2e/specs/07-tabs.cjs": 'await page.getByTestId("row-chevron").click(); // and tile-old',
  "e2e/specs/99-other.cjs": 'await page.getByTestId("row-arrow").click();',
};

describe("affected specs (#4741, measure В)", () => {
  it("removed i18n texts and testIDs are found; added ones are not", () => {
    const t = removedTokens(diff);
    expect(t.texts).toEqual(["Мои настройки"]); // «{n} шт» is too short once the placeholder is cut
    expect(t.ids.sort()).toEqual(["row-chevron", "tile-old"]);
  });
  it("lists exactly the specs that read the old text or id, with the reason", () => {
    const r = affected(diff, specs);
    expect(r.map((x) => x.spec)).toEqual(["e2e/specs/07-tabs.cjs", "e2e/specs/134-settings.cjs"]);
    expect(r[1].why[0]).toContain("Мои настройки");
    expect(r[0].why.join(" ")).toContain("row-chevron");
  });
  it("no removed text or id: nothing to run", () => {
    expect(affected("+++ b/apps/mobile/src/x.ts\n+const a = 1;", specs)).toEqual([]);
    expect(affected("", specs)).toEqual([]);
  });
  it("a deleted line of a non-source file is ignored", () => {
    const d = "--- a/docs/readme.md\n+++ b/docs/readme.md\n-Мои настройки";
    expect(removedTokens(d)).toEqual({ texts: [], ids: [] });
  });
  it("package.json has the script; --run is capped", () => {
    expect(JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")).scripts["check:e2e:affected"]).toBe("node scripts/affectedSpecs.cjs");
    expect(RUN_MAX).toBeLessThanOrEqual(12);
  });
});
