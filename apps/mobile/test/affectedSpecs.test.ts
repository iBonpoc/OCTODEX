/** #4741 мера В: `npm run check:e2e:affected` finds the e2e specs that read a text or a testID the branch removed or changed. */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { removedTokens, affected, testIdsOf, runPlan, RUN_MAX } = require("../../../scripts/affectedSpecs.cjs") as {
  removedTokens: (d: string) => { texts: string[]; ids: string[]; warnings: string[] };
  runPlan: (h: { spec: string }[], max?: number) => { run: string[]; notRun: string[]; cloud: string[] };
  testIdsOf: (l: string) => { ids: string[]; unparsed: string[] };
  affected: (d: string, s: Record<string, string>, h?: Record<string, string>) => { spec: string; why: string[] }[];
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
    expect(removedTokens(d)).toEqual({ texts: [], ids: [], warnings: [] });
  });
  it("a template testID is searched by its static start (row-${id} → row-)", () => {
    expect(testIdsOf("  <View testID={`row-${id}`}>").ids).toEqual(["row-"]);
    expect(testIdsOf("  testID: `co-${c.id}-check`,").ids).toEqual(["co-"]);
    const d = "--- a/apps/mobile/src/ui/Row.tsx\n+++ b/apps/mobile/src/ui/Row.tsx\n-  <View testID={`row-${id}`}>";
    expect(affected(d, { "e2e/specs/10-rows.cjs": 'page.getByTestId("row-42")', "e2e/specs/11-x.cjs": "nothing" }).map((x) => x.spec)).toEqual(["e2e/specs/10-rows.cjs"]);
  });
  it("testID={variable} and a too short text are warnings, not lost silently", () => {
    const d = [
      "--- a/apps/mobile/src/ui/A.tsx", "+++ b/apps/mobile/src/ui/A.tsx", "-  <View testID={props.id}>",
      "--- a/apps/mobile/src/i18n/ru.ts", "+++ b/apps/mobile/src/i18n/ru.ts", '-  "a.b": "Да",',
    ].join("\n");
    const w = removedTokens(d).warnings.join("\n");
    expect(w).toContain("testID не разобран");
    expect(w).toContain("«Да»");
  });
  it("a multi-line i18n value is read from the next line", () => {
    const d = "--- a/apps/mobile/src/i18n/ru.ts\n+++ b/apps/mobile/src/i18n/ru.ts\n-  \"long.key\":\n-    \"Очень длинная надпись\",";
    expect(removedTokens(d).texts).toEqual(["Очень длинная надпись"]);
  });
  it("a helper that reads the old text reaches the specs that require it", () => {
    const d = "--- a/apps/mobile/src/i18n/ru.ts\n+++ b/apps/mobile/src/i18n/ru.ts\n-  \"menu.more\": \"Ещё действия\",";
    const r = affected(d, { "e2e/specs/20-a.cjs": 'const menu = require("../menu.cjs");', "e2e/specs/21-b.cjs": "nothing" }, { "e2e/menu.cjs": 'click("Ещё действия")' });
    expect(r.map((x) => x.spec)).toEqual(["e2e/specs/20-a.cjs"]);
    expect(r[0].why[0]).toContain("в хелпере menu");
  });
  it("--run: more than RUN_MAX specs — the rest is NAMED, not dropped", () => {
    const hits = Array.from({ length: 15 }, (_, i) => ({ spec: `e2e/specs/${100 + i}-x.cjs` }));
    const p = runPlan(hits);
    expect(p.run).toHaveLength(RUN_MAX);
    expect(p.notRun).toEqual(hits.slice(RUN_MAX).map((h) => h.spec));
    const src = readFileSync(new URL("../../../scripts/affectedSpecs.cjs", import.meta.url), "utf8");
    expect(src).toContain("не запущены (больше");
    expect(src).toMatch(/process\.exit\(r\.status \? r\.status : plan\.notRun\.length/); // not a clean pass when something was not run
  });
  it("--run: a run killed by a signal or failing to start is exit 1, never 0", () => {
    const src = readFileSync(new URL("../../../scripts/affectedSpecs.cjs", import.meta.url), "utf8");
    expect(src).toMatch(/if \(r\.error \|\| r\.status === null\)[^\n]*process\.exit\(1\)/);
  });
  it("--run: only cloud specs — nothing is started (no names = the full run, rule 13)", () => {
    const p = runPlan([{ spec: "e2e/cloud/specs/114-x.cjs" }]);
    expect(p.run).toEqual([]);
    expect(p.cloud).toEqual(["e2e/cloud/specs/114-x.cjs"]);
    const src = readFileSync(new URL("../../../scripts/affectedSpecs.cjs", import.meta.url), "utf8");
    expect(src).toMatch(/if \(!plan\.run\.length\) \{[^}]*process\.exit\(/);
  });
  it("props that carry a testID (valueTestID, openTestID) are read; a variable one is a warning", () => {
    expect(testIdsOf('  <Field valueTestID="amount-value" openTestID={`open-${k}`} />').ids).toEqual(["amount-value", "open-"]);
    expect(testIdsOf("  <Field openTestID={props.open} />").unparsed.length).toBe(1);
  });
  it("package.json has the script; --run is capped", () => {
    expect(JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")).scripts["check:e2e:affected"]).toBe("node scripts/affectedSpecs.cjs");
    expect(RUN_MAX).toBeLessThanOrEqual(12);
  });
});
