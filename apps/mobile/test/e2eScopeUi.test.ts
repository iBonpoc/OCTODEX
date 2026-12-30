/**
 * #3807 (CHECKS §9 №130–131): a PR changing a shared component (apps/mobile/src/ui/**) runs every e2e spec that names a
 * testID of that component or of the screens built on it — not only the PR's own specs. Twice on 02.12.2026 a PR was green
 * on its specs and the full matrix on main went red on others reading its component (#3710 → #3784, #3666 → #3803).
 * scripts/e2eScope.cjs: uiChanged / uiImports / testIds / uiReach, and decide({ uiSpecs }).
 */
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
type Scope = { mode: string; views: string[]; parts: number[]; specs: string[]; draft: boolean; message: string };
const S = require("../../../scripts/e2eScope.cjs") as {
  UI_WIDE: number;
  uiChanged: (p: unknown) => string[];
  uiImports: (path: string, src: string) => Set<string>;
  testIds: (src: string) => { ids: Set<string>; prefixes: Set<string>; suffixes: Set<string> };
  uiReach: (a: { changedUi: string[]; sources: Record<string, string>; specs: Record<string, string> }) => { modules: string[]; users: string[]; specs: string[] };
  decide: (a: { event: string; labels: string[]; changedSpecs: string[] | null; helper?: boolean; draft?: boolean; uiSpecs?: string[] | null; fast?: boolean }) => Scope;
};

describe("e2eScope #3807: which files are a shared component, who uses it, which testIDs it names", () => {
  it("uiChanged: src/ui modules only (not their tests, not features)", () => {
    expect(S.uiChanged(["apps/mobile/src/ui/pairs.tsx", "apps/mobile/src/ui/pairLayout.ts", "apps/mobile/src/ui/pairs.test.ts",
      "apps/mobile/src/features/sheets.tsx", "apps/mobile/src/ui/pairs.tsx"])).toEqual(["pairLayout", "pairs"]);
    expect(S.uiChanged(null)).toEqual([]);
  });
  it("uiImports: «@/ui/x», a relative «…/ui/x»; «./x» only inside src/ui", () => {
    const src = `import { A } from "@/ui/actionBar";\nimport B from "../../ui/banner";\nimport { C } from "./pairLayout";\nimport x from "@/data/store";`;
    expect([...S.uiImports("apps/mobile/src/app/job/[id].tsx", src)].sort()).toEqual(["actionBar", "banner"]);
    expect([...S.uiImports("apps/mobile/src/ui/pairs.tsx", src)].sort()).toEqual(["actionBar", "banner", "pairLayout"]);
  });
  it("testIds: whole ids, a template's fixed start and fixed end; a conditional's both sides; too short ones out", () => {
    const t = S.testIds(`<View testID="co-send" /><Row testID={\`co-row-\${id}\`} /><M testID={\`\${testID}-check\`} />
      <X testID={on ? "mode-on" : "mode-off"} /><Y testID="ab" /><Z testID={testID} /> const o = { testID: "obj-id" };`);
    expect([...t.ids].sort()).toEqual(["co-send", "mode-off", "mode-on", "obj-id"]);
    expect([...t.prefixes]).toEqual(["co-row-"]);
    expect([...t.suffixes]).toEqual(["-check"]);
  });
});

describe("e2eScope #3807: uiReach — the specs a changed component reaches", () => {
  const sources = {
    "apps/mobile/src/ui/pairLayout.ts": `export const order = 1;`,
    "apps/mobile/src/ui/pairs.tsx": `import { order } from "./pairLayout";\nexport const Pair = ({ testID }) => <View testID={\`\${testID}-main\`} />;`,
    "apps/mobile/src/app/today.tsx": `import { Pair } from "@/ui/pairs";\n<Pair testID="visit-go" /><View testID={\`card-\${i}\`} />`,
    "apps/mobile/src/app/other.tsx": `import { X } from "@/ui/banner";\n<View testID="other-thing" /><Y testID={\`\${a}-main\`} />`,
  };
  const specs = {
    "137-safe-areas.cjs": `await h.tid("visit-go").click();`,
    "200-cards.cjs": `page.locator('[data-testid^="card-"]')`,
    "201-main.cjs": `page.locator('[data-testid$="-main"]')`,
    "300-other.cjs": `h.tid("other-thing")`,
  };
  it("a change of the layout rule reaches its component (built on it), the screen using it and the specs naming their testIDs", () => {
    const r = S.uiReach({ changedUi: ["pairLayout"], sources, specs });
    expect(r.modules).toEqual(["pairLayout", "pairs"]);
    expect(r.users).toEqual(["apps/mobile/src/app/today.tsx", "apps/mobile/src/ui/pairLayout.ts", "apps/mobile/src/ui/pairs.tsx"]);
    expect(r.specs).toEqual(["137-safe-areas.cjs", "200-cards.cjs", "201-main.cjs"]);
  });
  it("a screen's own fixed end does not reach (only a component's), and an unrelated component reaches its own specs only", () => {
    expect(S.uiReach({ changedUi: ["banner"], sources, specs }).specs).toEqual(["300-other.cjs"]);
  });
});

describe("e2eScope #3807: decide with a changed shared component", () => {
  const pr = { event: "pull_request", labels: [] as string[] };
  it("its specs join the PR's own, at all 6 views in one job", () => {
    const r = S.decide({ ...pr, changedSpecs: ["469-date-field.cjs"], uiSpecs: ["137-safe-areas.cjs", "469-date-field.cjs"] });
    expect(r).toMatchObject({ mode: "changed", views: ["all"], specs: ["137-safe-areas.cjs", "469-date-field.cjs"] });
    expect(r.message).toMatch(/shared component/);
  });
  it("a PR changing no spec but a component still runs the component's specs (was: no e2e at all)", () => {
    expect(S.decide({ ...pr, changedSpecs: [], uiSpecs: ["137-safe-areas.cjs"] })).toMatchObject({ mode: "changed", specs: ["137-safe-areas.cjs"] });
  });
  it("more than UI_WIDE specs — the full matrix; unknown — the full matrix", () => {
    const many = Array.from({ length: S.UI_WIDE + 1 }, (_, i) => `${i}-x.cjs`);
    expect(S.decide({ ...pr, changedSpecs: [], uiSpecs: many })).toMatchObject({ mode: "full", parts: [1, 2, 3] });
    expect(S.decide({ ...pr, changedSpecs: [], uiSpecs: S.UI_WIDE === 0 ? [] : many.slice(0, S.UI_WIDE) }).mode).toBe("changed");
    expect(S.decide({ ...pr, changedSpecs: [], uiSpecs: null }).mode).toBe("full");
  });
  it("a draft and the label keep their own rule", () => {
    expect(S.decide({ ...pr, changedSpecs: [], draft: true, uiSpecs: ["137-safe-areas.cjs"] }).mode).toBe("none");
    expect(S.decide({ event: "pull_request", labels: ["к-влитию"], changedSpecs: [], uiSpecs: [] }).mode).toBe("full");
  });
});

describe("e2eScope #3807: the two red matrices of 02.12 would have been caught (the repository as it is)", () => {
  const root = join(__dirname, "../../..");
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  const sources = Object.fromEntries(walk(join(root, "apps/mobile/src")).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    .map((f) => [relative(root, f).split(sep).join("/"), readFileSync(f, "utf8")]));
  const specDir = join(root, "apps/mobile/e2e/specs");
  const specs = Object.fromEntries(readdirSync(specDir).filter((f) => f.endsWith(".cjs")).map((f) => [f, readFileSync(join(specDir, f), "utf8")]));
  const runs = (changedUi: string[]) => {
    const uiSpecs = S.uiReach({ changedUi, sources, specs }).specs;
    const d = S.decide({ event: "pull_request", labels: [], changedSpecs: [], uiSpecs });
    return (n: string) => d.mode === "full" || d.specs.some((s) => s.startsWith(`${n}-`));
  };
  it("#3710 (checkMark, choiceList) reaches 150, 151, 253, 267, 308, 388 (CHECKS §9 №130)", () => {
    const has = runs(["checkMark", "choiceList"]);
    for (const n of ["150", "151", "253", "267", "308", "388"]) expect(has(n), n).toBe(true);
    // and not by the full matrix only: the specs themselves are found
    const found = S.uiReach({ changedUi: ["checkMark", "choiceList"], sources, specs }).specs;
    for (const n of ["150", "151", "253", "267", "308", "388"]) expect(found.some((s) => s.startsWith(`${n}-`)), n).toBe(true);
  });
  it("#3666 (pairs, pairLayout) reaches 137-safe-areas (CHECKS §9 №131)", () => {
    expect(runs(["pairs", "pairLayout"])("137")).toBe(true);
    expect(S.uiReach({ changedUi: ["pairs", "pairLayout"], sources, specs }).specs).toContain("137-safe-areas.cjs");
  });
});
