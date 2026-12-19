/** #4838 (the fast lane for the look): one classifier — viewOnly of scripts/e2eScope.cjs — also tells the job «fast» to skip the database steps. */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const L = require("../../../scripts/viewLane.cjs") as {
  pathsFrom: (p: unknown) => string[] | null;
  laneOf: (a: { event: string; paths: string[] | null }) => string;
};
const VIEW = [
  "packages/design-tokens/src/index.ts",
  "design/gorix-ds/GORIX-DS.md",
  "apps/mobile/src/ui/surfaces.tsx",
  "apps/mobile/src/features/showcase/Showcase.tsx",
  "apps/mobile/src/i18n/ru.ts",
  "apps/mobile/test/designSystem.test.ts",
];
const lane = (paths: string[], event = "pull_request") => L.laneOf({ event, paths });

describe("view lane classifier (#4838)", () => {
  it("tokens, the DS, shared components, the showcase, the texts and unit tests together are the look", () => expect(lane(VIEW)).toBe("view"));
  it("each look path alone is the look (a test alone is not)", () => {
    for (const p of VIEW.slice(0, 5)) expect(lane([p]), p).toBe("view");
    expect(lane(["apps/mobile/test/designSystem.test.ts"])).toBe("full");
  });
  it("any logic, money, data, rights, database, e2e, script or workflow file makes it a full PR", () => {
    for (const p of [
      "apps/mobile/src/app/estimate/new.tsx", "apps/mobile/src/data/store.tsx", "apps/mobile/src/cloud/ops.ts", "apps/mobile/src/features/attention.ts",
      "packages/estimating-engine/src/index.ts", "supabase/migrations/20261219000000_x.sql", "apps/mobile/e2e/specs/1-a.cjs", "apps/mobile/e2e/h.cjs",
      "scripts/rule22.cjs", ".github/workflows/checks.yml", "apps/mobile/src/i18n/index.tsx", "apps/mobile/src/i18n/translate.ts", "package.json", "docs/ai/CHECKS.md",
    ]) {
      expect(lane([...VIEW, p]), p).toBe("full");
    }
  });
  it("a rename out of a non-look path is not the look (the old path counts)", () => {
    const paths = L.pathsFrom([[{ filename: "apps/mobile/src/ui/x.tsx", previous_filename: "apps/mobile/src/app/x.tsx" }]]);
    expect(paths).toEqual(["apps/mobile/src/ui/x.tsx", "apps/mobile/src/app/x.tsx"]);
    expect(lane(paths!)).toBe("full");
  });
  it("not a pull request, an empty or unreadable list: full — nothing is skipped by a guess", () => {
    expect(lane(VIEW, "push")).toBe("full");
    expect(lane(VIEW, "schedule")).toBe("full");
    expect(lane(VIEW, "workflow_dispatch")).toBe("full");
    expect(lane([])).toBe("full");
    expect(L.laneOf({ event: "pull_request", paths: null })).toBe("full");
    expect(L.pathsFrom(null)).toBeNull();
    expect(L.pathsFrom([])).toBeNull();
    expect(L.pathsFrom([[]])).toBeNull();
  });
});
