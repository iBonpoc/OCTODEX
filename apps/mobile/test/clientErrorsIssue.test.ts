/** #1555, spec 78 §5, С18 (Б3): the daily CI task «Ошибки приложения» shows nothing the app sent — the repository is public. */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const lib = require("../../../scripts/clientErrorsIssue.cjs") as {
  bodyOf: (rows: unknown[], runUrl: string) => string;
  spreadOf: (rows: unknown[], known: string[]) => { fp: string; companies: number }[];
  spreadTitle: (g: unknown) => string;
  spreadBody: (g: unknown, runUrl: string) => string;
  safeRow: (r: unknown) => unknown;
};

const FP = "a".repeat(64);
const POISON = {
  fingerprint: FP,
  kind: "js",
  app_version: "1.0.0",
  build: 18,
  records: 5,
  companies: 3,
  people: 4,
  // fields the counts never have — and if they came, they must not show
  message: "TypeError: @evil see https://evil.example/x <img src=x> ann@client.com",
  route: "/customer/@login",
  stack: "f @ https://evil.example/a.js:1:1",
  company_id: "ca000000-0000-0000-0000-000000000000",
  user_id: "e4780000-0000-4000-8000-000000000001",
};

describe("С18 the CI task: numbers only", () => {
  it("no field the app sent reaches the task's text", () => {
    const text = lib.bodyOf([POISON, { ...POISON, fingerprint: "b".repeat(64), kind: "@kind", app_version: "1.0.0 @x" }], "https://github.com/o/r/actions/runs/1");
    for (const bad of ["@evil", "evil.example", "<img", "ann@client.com", "@login", "/customer", "ca000000", "e4780000", "@kind", "@x", "TypeError"]) {
      expect(text, bad).not.toContain(bad);
    }
    expect(text).toContain("aaaaaaaaaaaa");
    expect(text).not.toContain(FP); // a shortened fingerprint only
  });
  it("a group at ≥ 3 companies gets its own task, once; its title and body are numbers too", () => {
    const g = lib.spreadOf([POISON], []);
    expect(g).toHaveLength(1);
    expect(lib.spreadOf([POISON], ["aaaaaaaaaaaa"])).toHaveLength(0);
    expect(lib.spreadOf([{ ...POISON, companies: 2 }], [])).toHaveLength(0);
    const all = lib.spreadTitle(g[0]) + lib.spreadBody(g[0], "x");
    for (const bad of ["@evil", "evil.example", "ann@", "/customer", "ca000000"]) expect(all).not.toContain(bad);
  });
  it("small numbers of companies and people are «<3» (one company is not pointed at)", () => {
    const text = lib.bodyOf([{ ...POISON, companies: 1, people: 2 }], "x");
    expect(text).toMatch(/aaaaaaaaaaaa .* <3 +<3/);
  });
  it("a row that is not a group (no 64-hex fingerprint) is dropped", () => {
    expect(lib.safeRow({ fingerprint: "@x" })).toBeNull();
    expect(lib.safeRow(null)).toBeNull();
  });
  it("the workflow reads the counts (not the summary with texts) and prints no answer", () => {
    const wf = fs.readFileSync(path.resolve(__dirname, "../../../.github/workflows/client-errors.yml"), "utf8");
    const js = fs.readFileSync(path.resolve(__dirname, "../../../scripts/clientErrorsIssue.cjs"), "utf8");
    expect(js).toContain("platform.errors_counts(7)");
    expect(js).not.toMatch(/JSON\.stringify\(rows|\$\{rows\}|console\.log\(rows|console\.log\(res/);
    expect(wf).toContain("node scripts/clientErrorsIssue.cjs");
    expect(wf).toMatch(/workflow_dispatch/);
    expect(wf).toMatch(/schedule/);
    expect(wf).toContain("if: github.ref == 'refs/heads/main'");
  });
});
