/**
 * #4838 part 2: `npm run view:gate` — the pure parts of scripts/viewGate.cjs and the screen list (scripts/viewGateScreens.cjs).
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
type Row = { screen: string; view: string; theme: string; diff: number; fresh: { kind: string; testId: string; text: string }[]; error?: string };
const G = require("../../../scripts/viewGate.cjs") as {
  LIVE: string;
  parseArgs: (a: string[]) => { preview: string; base: string; only: string[] | null; maxDiff: number | null };
  diffShare: (a: ArrayLike<number>, b: ArrayLike<number>, tol?: number) => number;
  newFindings: (l: unknown[], p: unknown[]) => unknown[];
  summarize: (r: Row[]) => string[];
  exitCode: (r: Row[], m?: number | null) => number;
  table: (r: Row[]) => string[];
};
const L = require("../../../scripts/viewGateScreens.cjs") as { SCREENS: { id: string; path: string }[]; VIEWS: { id: string; width: number }[]; THEMES: string[] };

describe("view:gate arguments", () => {
  it("the preview address is needed; the live site is the default base", () => {
    expect(() => G.parseArgs([])).toThrow(/preview address/);
    const a = G.parseArgs(["https://pr-1.gorix.expo.app/"]);
    expect(a.preview).toBe("https://pr-1.gorix.expo.app");
    expect(a.base).toBe(G.LIVE);
  });
  it("options and bad input", () => {
    const a = G.parseArgs(["https://x.test", "--only", "today,lead", "--max-diff", "5", "--base", "https://b.test/"]);
    expect(a).toMatchObject({ only: ["today", "lead"], maxDiff: 5, base: "https://b.test" });
    expect(() => G.parseArgs(["nope"])).toThrow(/not an address/);
    expect(() => G.parseArgs(["ftp://x.test"])).toThrow(/http/);
    expect(() => G.parseArgs(["https://x.test", "--wat"])).toThrow(/unknown option/);
    expect(() => G.parseArgs(["https://x.test", "https://y.test"])).toThrow(/extra/);
    expect(() => G.parseArgs(["https://x.test", "--max-diff"])).toThrow(/needs a value/);
  });
});

describe("view:gate difference and findings", () => {
  const px = (n: number, v: number) => new Uint8Array(n * 4).fill(v);
  it("share of different pixels; the tolerance ignores anti-aliasing", () => {
    expect(G.diffShare(px(10, 0), px(10, 0))).toBe(0);
    expect(G.diffShare(px(10, 0), px(10, 5))).toBe(0);
    expect(G.diffShare(px(10, 0), px(10, 40))).toBe(100);
    const b = px(10, 0); b[0] = 200;
    expect(G.diffShare(px(10, 0), b)).toBe(10);
  });
  it("another size or nothing is 100", () => {
    expect(G.diffShare(px(4, 0), px(5, 0))).toBe(100);
    expect(G.diffShare(new Uint8Array(0), new Uint8Array(0))).toBe(100);
  });
  it("only the findings the live site does not have are new", () => {
    const f = (kind: string, testId: string) => ({ kind, testId, text: "" });
    expect(G.newFindings([f("hit", "a")], [f("hit", "a"), f("edge", "b")])).toEqual([f("edge", "b")]);
    expect(G.newFindings(null as never, [])).toEqual([]);
  });
});

describe("view:gate summary and exit code", () => {
  const ok: Row = { screen: "today", view: "390", theme: "dark", diff: 0.1, fresh: [] };
  const changed: Row = { ...ok, screen: "lead", diff: 3.2 };
  const bad: Row = { ...ok, screen: "job", fresh: [{ kind: "hit", testId: "btn", text: "" }] };
  it("marks ✓ unchanged, ≠ changed, ✗ a new finding or an error", () => {
    const s = G.summarize([ok, changed, bad, { ...ok, error: "timeout" }]);
    expect(s[0]).toMatch(/^✓ today @390 dark — разница 0.1%/);
    expect(s[1]).toMatch(/^≠ lead/);
    expect(s[2]).toMatch(/^✗ job .*новые находки: hit btn/);
    expect(s[3]).toMatch(/^✗ .*не снялось: timeout/);
  });
  it("exit 1 only on a new finding, an error, or --max-diff exceeded; a plain difference is 0", () => {
    expect(G.exitCode([ok, changed])).toBe(0);
    expect(G.exitCode([ok, bad])).toBe(1);
    expect(G.exitCode([{ ...ok, error: "x" }])).toBe(1);
    expect(G.exitCode([ok, changed], 5)).toBe(0);
    expect(G.exitCode([ok, changed], 3)).toBe(1);
  });
});

describe("view:gate final table", () => {
  it("one line per screen: the biggest difference, new findings, verdict", () => {
    const base = { view: "390", theme: "dark", fresh: [] as Row["fresh"] };
    const t = G.table([{ ...base, screen: "today", diff: 0 }, { ...base, screen: "today", view: "820", diff: 2 }, { ...base, screen: "job", diff: 0, fresh: [{ kind: "hit", testId: "b", text: "" }] }]);
    expect(t).toHaveLength(3);
    expect(t[1]).toMatch(/^today\s+2\s+0\s+≠$/);
    expect(t[2]).toMatch(/^job\s+0\s+1\s+✗$/);
  });
});

describe("view:gate screen list", () => {
  it("unique ids, absolute paths, 3 views, 2 themes, the main screens are there", () => {
    const ids = L.SCREENS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of L.SCREENS) expect(s.path.startsWith("/")).toBe(true);
    expect(L.VIEWS.map((v) => v.width)).toEqual([390, 820, 1280]);
    expect(L.THEMES).toEqual(["dark", "light"]);
    for (const need of ["today", "leads", "lead", "clients", "client", "property", "estimate", "estimate-new", "invoice", "job", "visit", "gutters-canvas", "more", "settings", "client-page"]) expect(ids).toContain(need);
  });
  it("the root package.json runs it", () => {
    expect(JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")).scripts["view:gate"]).toBe("node scripts/viewGate.cjs");
  });
});
