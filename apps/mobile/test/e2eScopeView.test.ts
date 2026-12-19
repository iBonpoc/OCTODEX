/**
 * #4711 (founder 19.12.2026): a PR changing ONLY the look — tokens (packages/design-tokens/**), the DS (design/gorix-ds/**),
 * shared components (apps/mobile/src/ui/**), the showcase (apps/mobile/src/features/showcase/**) — runs no e2e on the PR:
 * types, unit tests, guards and the web/phone bundles only. The screens are checked by the nightly full matrix on main.
 * One file anywhere else — the usual order (its own specs, a shared component's specs, a helper — the full matrix).
 * scripts/e2eScope.cjs: viewOnly, decide({ paths }).
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
type Scope = { mode: string; views: string[]; parts: number[]; specs: string[]; draft: boolean; web?: boolean; message: string };
const S = require("../../../scripts/e2eScope.cjs") as {
  MERGE_LABEL: string;
  viewOnly: (p: unknown) => boolean;
  decide: (a: { event: string; labels: string[]; changedSpecs: string[] | null; helper?: boolean; draft?: boolean;
    uiSpecs?: string[] | null; fast?: boolean; paths?: string[] | null }) => Scope;
};

const LOOK = [
  "packages/design-tokens/src/colors.ts",
  "design/gorix-ds/GORIX-DS.md",
  "design/gorix-ds/tokens/colors.css",
  "apps/mobile/src/ui/Button.tsx",
  "apps/mobile/src/features/showcase/sections.tsx",
];
const pr = (paths: string[] | null, more: Partial<Parameters<typeof S.decide>[0]> = {}) =>
  S.decide({ event: "pull_request", labels: [], changedSpecs: [], uiSpecs: ["304-estimate-editor-drag.cjs"], paths, ...more });

describe("e2eScope #4711: only the look — no e2e on the PR", () => {
  it("viewOnly: every path is the look; empty / unknown / one other file — not", () => {
    expect(S.viewOnly(LOOK)).toBe(true);
    expect(S.viewOnly(["apps/mobile/src/ui/Button.tsx"])).toBe(true);
    expect(S.viewOnly([])).toBe(false);
    expect(S.viewOnly(null)).toBe(false);
    for (const other of [
      "apps/mobile/src/app/job/[id].tsx",
      "apps/mobile/src/features/attention.ts",
      "apps/mobile/src/i18n/index.tsx",
      "apps/mobile/src/data/store.tsx",
      "packages/estimating-engine/src/index.ts",
      "supabase/migrations/20261219000000_x.sql",
      "apps/mobile/e2e/specs/304-estimate-editor-drag.cjs",
      ".github/workflows/checks.yml",
      "CLAUDE.md",
      // look-alike names outside the look folders
      "apps/mobile/src/features/showcaseRoute.tsx",
      "packages/design-tokens-extra/x.ts",
      "design/other/x.md",
    ]) expect(S.viewOnly([...LOOK, other]), other).toBe(false);
  });

  it("viewOnly: unit tests beside the look do not count (shift 53, after #4719); tests alone are not the look", () => {
    expect(S.viewOnly([...LOOK, "apps/mobile/test/designSystem.test.ts", "apps/mobile/test/radiusRoles.test.ts"])).toBe(true);
    expect(S.viewOnly(["apps/mobile/test/designSystem.test.ts"])).toBe(false);
    // e2e specs and helpers are not unit tests
    expect(S.viewOnly([...LOOK, "apps/mobile/e2e/specs/253-x.cjs"])).toBe(false);
    expect(S.viewOnly([...LOOK, "apps/mobile/e2e/sheet.cjs"])).toBe(false);
    expect(pr([...LOOK, "apps/mobile/test/fontScale.test.ts"])).toMatchObject({ mode: "none", lane: "view" });
  });

  it("decide: a look-only PR — mode none, not a draft, the fast lane (#4838): no e2e, no web build", () => {
    const r = pr(LOOK);
    expect(r).toMatchObject({ mode: "none", views: [], parts: [], specs: [], draft: false, lane: "view" });
    expect(r.web).toBeUndefined();
    expect(r.message).toContain("#4711");
    expect(r.message).toContain("#4838");
  });

  it("#4838: the texts (src/i18n/ru|en|es.ts) are the look; the code of i18n (index, translate) is not", () => {
    expect(S.viewOnly(["apps/mobile/src/i18n/ru.ts"])).toBe(true);
    expect(S.viewOnly([...LOOK, "apps/mobile/src/i18n/ru.ts", "apps/mobile/src/i18n/en.ts", "apps/mobile/src/i18n/es.ts"])).toBe(true);
    expect(S.viewOnly([...LOOK, "apps/mobile/src/i18n/index.tsx"])).toBe(false);
    expect(S.viewOnly([...LOOK, "apps/mobile/src/i18n/translate.ts"])).toBe(false);
    const r = pr([...LOOK, "apps/mobile/src/i18n/ru.ts", "apps/mobile/src/i18n/en.ts"], { uiSpecs: [] });
    expect(r).toMatchObject({ mode: "none", lane: "view" });
  });

  it("checks.yml (#4838): no web build and no database tests on the look; numbers and scenarios skip; «checks» reads that as green", () => {
    const wf = readFileSync(join(__dirname, "../../../.github/workflows/checks.yml"), "utf8");
    const job = (n: string) => (new RegExp(`\\n  ${n}:\\n([\\s\\S]*?)(?=\\n  [\\w-]+:\\n|$)`).exec(wf) || ["", ""])[1];
    expect(job("changes")).toContain("lane: ${{ steps.views.outputs.lane }}");
    expect(job("build-web")).toContain("needs.changes.outputs.app == 'true' && needs.changes.outputs.e2e != 'none'");
    expect(job("build-web")).not.toContain("web ==");
    for (const j of ["numbers", "scenarios"]) {
      expect(job(j), j).toContain("needs: [pause, changes]");
      expect(job(j), j).toContain("needs.changes.outputs.lane != 'view'");
    }
    expect(job("fast")).toContain("node scripts/viewLane.cjs");
    expect((job("fast").match(/if: steps\.lane\.outputs\.lane != 'view'/g) || []).length).toBe(5); // 2 caches + 2 database runs + the live catalog
    expect(job("checks")).not.toContain("needs.changes.outputs.web");
    expect(job("checks")).toContain('[ "$e2e" = "skipped" ] && [ "$web" = "skipped" ]; then e2e=success; fi');
  });

  it("decide: the look plus any other file — as before (the shared component's specs)", () => {
    const r = pr([...LOOK, "apps/mobile/src/app/estimate/new.tsx"]);
    expect(r.mode).toBe("changed");
    expect(r.specs).toEqual(["304-estimate-editor-drag.cjs"]);
    // its own spec too
    expect(pr([...LOOK, "apps/mobile/e2e/specs/469-date-field.cjs"], { changedSpecs: ["469-date-field.cjs"] }).specs)
      .toEqual(["304-estimate-editor-drag.cjs", "469-date-field.cjs"]);
  });

  it("decide: unknown paths — as before (no silent skip)", () => {
    expect(pr(null).mode).toBe("changed");
    expect(pr(null, { uiSpecs: null }).mode).toBe("full");
  });

  it("decide: the label, a draft, a helper, a push and the nightly keep their own way", () => {
    expect(pr(LOOK, { labels: [S.MERGE_LABEL] }).mode).toBe("full");
    expect(pr(LOOK, { draft: true })).toMatchObject({ mode: "none", draft: true });
    expect(pr(LOOK, { helper: true }).mode).toBe("full");
    expect(S.decide({ event: "schedule", labels: [], changedSpecs: [], paths: LOOK }).mode).toBe("full");
    expect(S.decide({ event: "workflow_dispatch", labels: [], changedSpecs: [], paths: LOOK }).mode).toBe("full");
  });

  it("the CLI lists both sides of a rename: a screen moved into src/ui is not the look", () => {
    const dir = mkdtempSync(join(tmpdir(), "scope4711-"));
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: dir, encoding: "utf8" });
    git("init", "-q");
    mkdirSync(join(dir, "apps/mobile/src/app"), { recursive: true });
    mkdirSync(join(dir, "apps/mobile/src/ui"), { recursive: true });
    writeFileSync(join(dir, "apps/mobile/src/app/screen.tsx"), "export const A = 1;\n".repeat(20));
    git("add", "-A");
    git("commit", "-qm", "base");
    const base = git("rev-parse", "HEAD").trim();
    git("mv", "apps/mobile/src/app/screen.tsx", "apps/mobile/src/ui/screen.tsx");
    git("commit", "-qm", "move");
    const head = git("rev-parse", "HEAD").trim();
    const withRenames = git("diff", "--name-only", `${base}...${head}`).split("\n").filter(Boolean);
    const noRenames = git("diff", "--name-only", "--no-renames", `${base}...${head}`).split("\n").filter(Boolean);
    // git's default rename detection would show only the new side — and call it the look
    expect(S.viewOnly(withRenames)).toBe(true);
    expect(S.viewOnly(noRenames)).toBe(false);
    // the CLI asks git with --no-renames
    const cli = readFileSync(join(__dirname, "../../../scripts/e2eScope.cjs"), "utf8");
    expect(cli).toMatch(/paths = sh\("git", \["diff", "--name-only", "--no-renames"/);
  });
});

describe("#4838 guard: an i18n text that e2e specs still read is not the fast lane of the look", () => {
  const T = require("../../../scripts/e2eScope.cjs") as {
    i18nTextsRead: (diff: string, sources: Record<string, string>) => { text: string; in: string[] }[];
    decide: (a: Record<string, unknown>) => { mode: string; lane?: string; message: string; views: string[] };
  };
  const diff = ["--- a/apps/mobile/src/i18n/ru.ts", "+++ b/apps/mobile/src/i18n/ru.ts", "@@ -1 +1 @@", '-  "job.save": "Сохранить работу",', '+  "job.save": "Сохранить",'].join("\n");
  const paths = ["apps/mobile/src/i18n/ru.ts", "apps/mobile/src/ui/Button.tsx"];
  const base = { event: "pull_request", labels: [], changedSpecs: [], paths, fast: true };

  it("finds the old text in a spec or a helper", () => {
    expect(T.i18nTextsRead(diff, { "specs/1-a.cjs": 'await h.tap(page, "Сохранить работу")', "specs/2-b.cjs": "other" })).toEqual([{ text: "Сохранить работу", in: ["specs/1-a.cjs"] }]);
    expect(T.i18nTextsRead(diff, { "h.cjs": "Сохранить работу" })[0].in).toEqual(["h.cjs"]);
  });
  it("no spec reads it: nothing found", () => {
    expect(T.i18nTextsRead(diff, { "specs/1-a.cjs": "Сохранить" })).toEqual([]);
  });
  it("a new text (nothing removed) reads nothing", () => {
    expect(T.i18nTextsRead('--- a/apps/mobile/src/i18n/ru.ts\n+  "x.y": "Новый текст",', { "s.cjs": "Новый текст" })).toEqual([]);
  });
  it("mix: look + i18n text read by a spec → the full matrix, not the view lane", () => {
    const r = T.decide({ ...base, i18nRead: [{ text: "Сохранить работу", in: ["specs/1-a.cjs"] }] });
    expect(r.mode).toBe("full");
    expect(r.lane).toBeUndefined();
  });
  it("mix: look + i18n text nobody reads → the view lane", () => {
    expect(T.decide({ ...base, i18nRead: [] }).lane).toBe("view");
  });
  it("the guard changes nothing for a PR that is not look-only (own specs path as before)", () => {
    const r = T.decide({ ...base, paths: [...paths, "apps/mobile/src/app/x.tsx"], changedSpecs: ["1-a.cjs"], i18nRead: [{ text: "t", in: ["s"] }] });
    expect(r.mode).toBe("changed");
  });
});
