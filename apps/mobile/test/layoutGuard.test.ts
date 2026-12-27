/** #4803 stage 1: the layout guard for every screen (e2e/layoutGuard.cjs): the verdict on synthetic measurements, the whitelist's rules, the route
 *  summary, the numbers equal to the tokens', and the wiring (h.go, run.cjs, checks.yml: off on a PR, report elsewhere). */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { component, rhythm, size } from "@octo/design-tokens";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
type M = Record<string, unknown>;
type F = { kind: string; testId: string; text: string; detail: string };
const g = require("../e2e/layoutGuard.cjs") as {
  TOKENS: Record<string, number>;
  verdict: (m: M, w?: unknown[]) => F[];
  routeOf: (u: string) => string;
  summarize: (f: unknown[]) => { route: string; total: number; kinds: Record<string, number>; specs: string[] }[];
  loadWhitelist: (f?: string) => { kind: string; testId: string; reason: string; task: number }[];
  mode: (e: Record<string, string | undefined>) => string;
  strictKinds: (e: Record<string, string | undefined>) => string[];
  after: (page: unknown, label: string, env: Record<string, string | undefined>) => Promise<F[]>;
};
const text = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const box = (x: number, y: number, w: number, h: number, extra: M = {}) => ({ x, y, w, h, text: "b", testId: "", field: false, fixed: false, contains: [], ...extra });
const clean = { vw: 390, vh: 844, scrollW: 390, ellipsis: [], interactive: [], texts: [] };

describe("layout guard (#4803 stage 1)", () => {
  it("the numbers are the tokens' (the .cjs cannot import the TS, so they are mirrored and compared here)", () => {
    expect(g.TOKENS.hit).toBe(size.hitMin);
    expect(g.TOKENS.fieldPhone).toBe(component.field.phone);
    expect(g.TOKENS.fieldWide).toBe(component.field.h);
    expect(g.TOKENS.screenSide).toBe(rhythm.screen);
  });
  it("a clean screen has no findings", () => expect(g.verdict(clean)).toEqual([]));
  it("hscroll: the page wider than the screen", () => {
    expect(g.verdict({ ...clean, scrollW: 412 }).map((f) => f.kind)).toEqual(["hscroll"]);
    expect(g.verdict({ ...clean, scrollW: 391 })).toEqual([]); // 1 px of rounding
  });
  it("hscroll: a block past the screen's side that does not scroll the page is found too (#5087), unless whitelisted by its testID", () => {
    const m = { ...clean, wide: [{ x: 16, r: 450, testId: "row", text: "Name" }] };
    expect(g.verdict(m)).toEqual([{ kind: "hscroll", testId: "row", text: "Name", detail: "a block at 16…450 of 390" }]);
    expect(g.verdict(m, [{ kind: "hscroll", testId: "row", reason: "by design", task: 5087 }])).toEqual([]);
  });
  it("ellipsis: found unless the whitelist names the testID with its reason and task", () => {
    const m = { ...clean, ellipsis: [{ text: "Выезд ·…", testId: "visit-row" }] };
    expect(g.verdict(m).map((f) => f.kind)).toEqual(["ellipsis"]);
    expect(g.verdict(m, [{ kind: "ellipsis", testId: "visit-row", reason: "long by design", task: 4803 }])).toEqual([]);
    expect(g.verdict(m, [{ kind: "overlap", testId: "visit-row", reason: "x", task: 1 }]).length).toBe(1); // another kind does not cover it
  });
  it("overlap: a partial overlap is found; a nested button, a stretched row overlay and a fixed bar over content are not", () => {
    const partial = { ...clean, interactive: [box(0, 0, 100, 44, { testId: "a" }), box(80, 0, 100, 44, { testId: "b" })] };
    expect(g.verdict(partial).map((f) => f.kind)).toEqual(["overlap"]);
    const nested = { ...clean, interactive: [box(0, 0, 200, 60, { contains: [1] }), box(10, 10, 80, 44)] };
    expect(g.verdict(nested)).toEqual([]);
    const overlay = { ...clean, interactive: [box(0, 0, 358, 120), box(300, 40, 44, 44)] };
    expect(g.verdict(overlay)).toEqual([]);
    const bar = { ...clean, interactive: [box(0, 700, 358, 44), box(0, 720, 358, 100, { fixed: true })] };
    expect(g.verdict(bar)).toEqual([]);
  });
  it("hit: a pressable visibly under the smallest button (32) is found; a 40 button with its 44 zone is not", () => {
    expect(g.verdict({ ...clean, interactive: [box(0, 0, 24, 24, { testId: "toggle" })] }).map((f) => f.kind)).toEqual(["hit"]);
    expect(g.verdict({ ...clean, interactive: [box(0, 0, 40, 40)] })).toEqual([]);
  });
  it("field: the height is the token's — phone 44, wide 40", () => {
    const f = (h: number, vw: number) => g.verdict({ ...clean, vw, scrollW: vw, interactive: [box(16, 0, 300, h, { field: true, testId: "q" })] }).map((x) => x.kind);
    expect(f(44, 390)).toEqual([]);
    expect(f(38, 390)).toEqual(["field"]);
    expect(f(40, 1280)).toEqual([]);
    expect(f(44, 1280)).toEqual(["field"]);
  });
  it("the frame is measured, not the input inside its border (#5481)", () => {
    const f = (fieldH: number | undefined) => g.verdict({ ...clean, vw: 390, scrollW: 390, interactive: [box(16, 0, 300, 42, { field: true, fieldH, testId: "q" })] }).map((x) => x.kind);
    expect(f(44)).toEqual([]);
    expect(f(46)).toEqual(["field"]);
    expect(f(undefined)).toEqual(["field"]);
  });
  it("the system's bigger text: a field grows with its words, never gets lower", () => {
    const f = (fieldH: number) => g.verdict({ ...clean, vw: 390, scrollW: 390, bigText: true, interactive: [box(16, 0, 300, 42, { field: true, fieldH, testId: "q" })] }).map((x) => x.kind);
    expect(f(52)).toEqual([]);
    expect(f(38)).toEqual(["field"]);
  });
  it("underbar: the last content below the bar's top is found", () => {
    expect(g.verdict({ ...clean, underbar: { lastBottom: 800, barTop: 788, barTestId: "tab-bar" } }).map((f) => f.kind)).toEqual(["underbar"]);
    expect(g.verdict({ ...clean, underbar: { lastBottom: 780, barTop: 788, barTestId: "tab-bar" } })).toEqual([]);
  });
  it("edge: text closer than the side padding to the screen's edge", () => {
    const t = (x: number, r: number) => g.verdict({ ...clean, texts: [{ x, r, text: "Файлы", testId: "t" }] }).map((f) => f.kind);
    expect(t(16, 300)).toEqual([]);
    expect(t(8, 300)).toEqual(["edge"]);
    expect(t(16, 383)).toEqual(["edge"]);
  });
  it("the whitelist: every entry needs kind, testId, a reason and a task number; the file is empty or valid", () => {
    expect(() => g.loadWhitelist()).not.toThrow();
    const fs = require("node:fs");
    const os = require("node:os");
    const p = `${os.tmpdir()}/lw-${Date.now()}.json`;
    fs.writeFileSync(p, JSON.stringify([{ kind: "ellipsis", testId: "x", reason: "", task: 1 }]));
    expect(() => g.loadWhitelist(p)).toThrow(/reason and task/);
    fs.writeFileSync(p, JSON.stringify([{ kind: "ellipsis", testId: "x", reason: "why", task: "no" }]));
    expect(() => g.loadWhitelist(p)).toThrow(/reason and task/);
  });
  it("routes: ids are folded and the summary is by route, biggest first, one count per distinct finding", () => {
    expect(g.routeOf("http://127.0.0.1:1/lead/l12?x=1")).toBe("/lead/:id");
    expect(g.routeOf("http://127.0.0.1:1/clients")).toBe("/clients");
    const f = (route: string, kind: string, testId: string, label = "30-a-390-light") => ({ route, kind, testId, text: "", label });
    const s = g.summarize([f("/leads", "ellipsis", "a"), f("/leads", "ellipsis", "a"), f("/leads", "hit", "b"), f("/clients", "overlap", "c")]);
    expect(s[0]).toMatchObject({ route: "/leads", total: 2, kinds: { ellipsis: 1, hit: 1 } });
    expect(s[1].route).toBe("/clients");
  });
  it("the mode: off by default and on a PR; report and strict by E2E_LAYOUT", () => {
    expect(g.mode({})).toBe("off");
    expect(g.mode({ E2E_LAYOUT: "report" })).toBe("report");
    expect(g.mode({ E2E_LAYOUT: "strict" })).toBe("strict");
    expect(g.mode({ E2E_LAYOUT: "yes" })).toBe("off");
  });
  it("the wiring: h.go calls the guard, run.cjs reports it, checks.yml sets off on a PR and report elsewhere", () => {
    expect(text("../e2e/h.cjs")).toContain("await layoutGuard.after(page, name)");
    expect(text("../e2e/run.cjs")).toContain("layoutGuard.report({ out: OUT, summaryFile: process.env.GITHUB_STEP_SUMMARY })");
    expect(text("../../../.github/workflows/checks.yml")).toContain("E2E_LAYOUT: ${{ github.event_name == 'pull_request' && 'off' || 'report' }}");
  });
});

describe("layout guard: the ghosts of the night of 20.12 (#4803) and the strict kinds", () => {
  const field = (extra: M = {}) => ({ ...clean, interactive: [box(16, 20, 300, 88, { field: true, tag: "INPUT", testId: "f", ...extra })] });
  it("a textarea is not measured against the one-line field; an input of the same height is", () => {
    expect(g.verdict(field({ tag: "TEXTAREA" }))).toEqual([]);
    expect(g.verdict(field()).map((f) => f.kind)).toEqual(["field"]);
  });
  it("the guard's browser side hides what an ancestor's overflow hides, and counts the tab bar and the sidebar as fixed (spec 4803-layout-guard-hidden runs it for real)", () => {
    const src = text("../e2e/layoutGuard.cjs");
    expect(src).toContain("const clipFrac = (el) =>");
    expect(src).toContain("clipFrac(el) >= 0.9");
    expect(src).toContain('[data-testid="tab-bar"],[data-testid="side-nav"]');
  });
  it("E2E_LAYOUT_STRICT names the kinds that fail the run even in report mode; unknown names are ignored", () => {
    expect(g.strictKinds({})).toEqual([]);
    expect(g.strictKinds({ E2E_LAYOUT_STRICT: "hscroll, underbar,field,nope" })).toEqual(["hscroll", "underbar", "field"]);
  });
  const rawWith = (m: M) => ({ evaluate: async () => ({ ...clean, ...m }), url: () => "http://x/estimate/e1" });
  it("report mode: a strict kind throws from after(), another kind only reports", async () => {
    const env = { E2E_LAYOUT: "report", E2E_LAYOUT_STRICT: "hscroll,underbar,field" };
    await expect(g.after(rawWith({ scrollW: 500 }), "t", env)).rejects.toThrow(/layout: hscroll/);
    const r = await g.after(rawWith({ ellipsis: [{ text: "x…", testId: "not-in-whitelist" }] }), "t", env);
    expect(r.map((f) => f.kind)).toEqual(["ellipsis"]);
  });
  it("off mode (a PR) throws nothing, whatever E2E_LAYOUT_STRICT says", async () => {
    expect(await g.after(rawWith({ scrollW: 500 }), "t", { E2E_LAYOUT: "off", E2E_LAYOUT_STRICT: "hscroll" })).toEqual([]);
  });
  it("the whitelist's hit entries (the lead's verdict of 20.12: tertiary links and the help icon) are valid and name their task", () => {
    const w = g.loadWhitelist();
    const hits = w.filter((e) => e.kind === "hit").map((e) => e.testId).sort();
    expect(hits).toEqual(["crew-plan", "demo-badge", "draw-help", "home-attention-all", "lead-edit-request", "lead-task-new", "screen-head-big"]);
    for (const e of w) expect(Number.isInteger(e.task)).toBe(true);
  });
  it("08-layouts takes the guard's width measure, not the page's scrollWidth alone (#5087; spec 5087-layout-guard-blind runs it for real)", () => {
    const src = text("../e2e/specs/08-layouts.cjs");
    expect(src).toContain('layoutGuard.collect, { only: "wide" }');
    expect(src).not.toContain("documentElement.scrollWidth");
  });
  it("checks.yml: the strict kinds on the nightly, main and by hand — not on a PR", () => {
    expect(text("../../../.github/workflows/checks.yml")).toContain("E2E_LAYOUT_STRICT: ${{ github.event_name == 'pull_request' && '' || 'hscroll,underbar,field' }}");
  });
});
