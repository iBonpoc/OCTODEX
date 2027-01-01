/**
 * End-to-end runs in a real browser (demo mode): node e2e/run.cjs [--no-build] [spec ...]
 * Builds the web app (expo export), serves dist/ with SPA fallback, runs every spec in a fresh context,
 * fails on any page error / console error, writes screenshots to e2e/out/.
 * Width and theme (CLAUDE.md rule 4): --width=390|820|1280 --theme=dark|light, or E2E_WIDTH / E2E_THEME.
 * --all-layouts runs every spec at all 3 widths × 2 themes (CI runs them as parallel jobs instead).
 * --shard=k/n runs only the k-th of n parts of the spec list (CI splits each view in parts to finish sooner; in each part
 * two processes side by side, e2e/pair.cjs).
 * Clock (e2e/clock.cjs): every spec starts at noon of the company's day; E2E_NOW=<ISO moment> starts every spec there instead,
 * to check a spec at a risky hour, e.g. E2E_NOW=2026-11-06T08:10:00Z = 12:10 AM in Los Angeles (docs/ai/CHECKS.md §5).
 */
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { serveDist } = require("./serve.cjs");
const { helpers } = require("./h.cjs");
const settleStats = require("./settle.cjs").stats;
const { layersOver } = require("./layers.cjs");
const flaky = require("./flaky.cjs");
const layoutGuard = require("./layoutGuard.cjs");
const { split } = require("./shard.cjs");

// The clock (e2e/clock.cjs): before each spec the specs' Date is moved to the spec's start (noon of the company's day by
// default); installClock puts a browser context on the same clock. `shift` is 0 for a spec on the real time.
const { clockFor } = require("./clock.cjs");
const Real = Date;
let shift = 0;
let clocked = false;
const Moved = class extends Real {
  constructor(...a) { super(...(a.length ? a : [Real.now() + shift])); }
  static now() { return Real.now() + shift; }
};
global.Date = Moved;
function startClock(spec) {
  const at = clockFor(spec, process.env, Real.now());
  clocked = at !== null;
  shift = clocked ? at - Real.now() : 0;
}
// Playwright stamps the install with its own Date.now() and the page counts on from that stamp by the real clock,
// so the install runs with the real Date (the runner does nothing else meanwhile). A spec with its own context calls
// installClock(ctx) (its own moment: installClock(ctx, ms)) — test/e2eClock.test.ts checks it.
async function installClock(ctx, time) {
  if (time === undefined && !clocked) return;
  global.Date = Real;
  try { await ctx.clock.install({ time: time ?? Real.now() + shift }); } finally { global.Date = Moved; }
}

const APP = path.join(__dirname, "..");
const DIST = path.join(APP, "dist");
// its own folder for each of the two processes of a CI job (e2e/pair.cjs)
const OUT = process.env.E2E_OUT || path.join(__dirname, "out");
const { startTrace } = require("./traceOnFail.cjs");
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith("--"));
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const WIDTHS = [390, 820, 1280];
const THEMES = ["dark", "light"];
const layouts = args.includes("--all-layouts")
  ? THEMES.flatMap((theme) => WIDTHS.map((width) => ({ width, theme })))
  : [{ width: Number(opt("width") || process.env.E2E_WIDTH || 390), theme: opt("theme") || process.env.E2E_THEME || "dark" }];
// locally the build skips Metro's cache (CHECKS §9 №43: in a git worktree the shared cache gave an old build of a changed
// file); CI starts with an empty cache of its own, so it keeps the faster build
if (!args.includes("--no-build")) execSync(`npx expo export --platform web${process.env.CI ? "" : " --clear"}`, { cwd: APP, stdio: "inherit" });
fs.mkdirSync(OUT, { recursive: true });

// The demo is reseeded when the company's day changes (store.tsx, «day» of octo.db.v5): a spec running across the company's
// midnight loses what it planted (e2e 65 on CI, 06.11). A spec that would start in the last minutes of the company's day
// waits until just after its midnight. A spec longer than this window (08-layouts) can still cross it.
const { addDays, atMinute, todayKey } = require("./companyTime.cjs");
const DAY_GUARD_MS = 3 * 60_000;
async function waitPastCompanyMidnight() {
  const left = Date.parse(atMinute(addDays(todayKey(), 1), 0)) - Date.now();
  if (left > DAY_GUARD_MS) return;
  console.log(`  … ${Math.ceil(left / 1000)} s to the company's midnight: waiting for the demo's new day`);
  await new Promise((r) => setTimeout(r, Math.max(0, left) + 5000));
}

(async () => {
  const server = await serveDist(DIST);
  const BASE = server.base;
  const browser = await chromium.launch();
  // --shard=k/n: the k-th of n parts of the list, equal by measured time (e2e/shard.cjs; CI runs the parts side by side)
  const [shardK, shardN] = (opt("shard") || "1/1").split("/").map(Number);
  if (!(shardN >= 1 && shardK >= 1 && shardK <= shardN)) { console.error(`bad --shard=${opt("shard")} (want k/n)`); process.exit(2); }
  const all = fs.readdirSync(path.join(__dirname, "specs")).filter((f) => f.endsWith(".cjs") && (!only.length || only.some((o) => f.includes(o))));
  const specs = split(all, shardN)[shardK - 1];
  let failed = 0;
  let runs = 0;
  const flakyRuns = [];
  // one spec run in one layout in a fresh context; null = green, else the error text (#4741 мера Г: a red run may be repeated once)
  const runOne = async (file, layout) => {
    let problem = null;
    const spec = require(path.join(__dirname, "specs", file));
    startClock(spec);
    // only a spec on the real time can start near the company's midnight
    await waitPastCompanyMidnight();
    const tag = `${file} @${layout.width} ${layout.theme}`;
    const t0 = Date.now();
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: layout.width, height: layout.width === 390 ? 844 : 900 }, locale: "en-US", reducedMotion: "reduce" });
    await installClock(ctx);
    // CHECKS §9 №87: the specs in E2E_TRACE_SPECS keep a Playwright trace of a failed run (e2e/traceOnFail.cjs)
    const stopTrace = await startTrace(ctx, { file, layout, out: OUT });
    let runFailed = false;
    await ctx.addInitScript((o) => {
      // #3615: the demo opens with Gutters on and an example measurement (ModuleDef.demo). A gutter spec gets the module on WITHOUT the
      // example (it counts the drawings it makes); any other spec — no module on, as the specs written before (the nav, «Модули»).
      // `exports.moduleDemo`: "on" — as the site shows it (the example too), "example-off", "off" (141: the modules page from the start).
      localStorage.setItem("octo.e2e.moduleDemo.v1", o.moduleDemo);
      if (localStorage.getItem("octo.lang.v1")) return;
      localStorage.setItem("octo.lang.v1", JSON.stringify(o.lang));
      localStorage.setItem("octo.role.v1", JSON.stringify(o.role));
      localStorage.setItem("octo.theme.v1", JSON.stringify(o.theme));
      // «Режим разработчика» (#3379): the showcase is only in it; on for every spec, `exports.init = { devMode: false }` — off
      localStorage.setItem("octo.devMode.v1", JSON.stringify(o.devMode));
      localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"]));
    }, { lang: "ru", role: "director", theme: layout.theme, moduleDemo: spec.moduleDemo || (/gutter/i.test(file) ? "example-off" : "off"), devMode: true, ...(spec.init || {}) });
    // #5523: an empty canvas opens with the aim — in the specs written before it (they draw with a finger from the first moment) the pencil is pressed as soon as that canvas
    // is there. A spec about the aim says `exports.aim = true` (55233, 55234)
    if (!spec.aim) await ctx.addInitScript(() => {
      const seen = new WeakSet();
      const look = () => document.querySelectorAll('[data-testid="draw-tool-aim"] [aria-pressed="true"]').forEach((b) => {
        if (seen.has(b) || !b.getClientRects().length) return;
        seen.add(b);
        b.closest('[data-testid="draw-toolbar"]')?.querySelector('[data-testid="draw-tool-line"] [role="button"]')?.click();
      });
      new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true } /* every attribute: a canvas still coming in has no size when its button appears, and is looked at again as it does */);
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
    const h = helpers(page, BASE, OUT, `${file.replace(/\.cjs$/, "")}-${layout.width}-${layout.theme}`, { legacyWaits: !!spec.fixedWaits });
    h.layout = layout;
    // The downspouts the canvas puts by itself (#1246) are switched off — by the company's REAL setting, rules.dsAuto = false — in the
    // specs written before them: they count the downspouts they put themselves. A spec about them says `exports.autoDs = true` (296).
    // The stored database gets the setting (a module that is not switched on yet is the same as none: access "off", no trial used) around
    // every navigation; when it had to be written the page is loaded again so the app reads it.
    // #4153: so is the question of a new drawing (rules.askNew) — a spec about it says `exports.askNew = true`
    const want = { ...(spec.autoDs ? {} : { dsAuto: false }), ...(spec.askNew ? {} : { askNew: false }) };
    if (Object.keys(want).length) {
      const go = h.go;
      // a record of the module that is not there is made only for the gutter specs (they switch it on themselves later); a spec about the
      // modules page (141: «nothing stored after «Отменить»») must not find a record it did not make
      const makeIt = /gutter/i.test(file);
      const patch = () => page.evaluate(([k, make, w]) => {
        try {
          const s = JSON.parse(localStorage.getItem(k) || "null");
          if (!s || !s.db || !s.db.company) return false;
          const m = s.db.company.modules || {};
          if (!m.gutters && !make) return false;
          const g = m.gutters || { enabled: false, rowVersion: 0 };
          const r = (g.settings && g.settings.rules) || {};
          if (Object.keys(w).every((x) => r[x] === w[x])) return false;
          m.gutters = { ...g, settings: { ...(g.settings || {}), rules: { ...r, ...w } } };
          s.db.company.modules = m;
          localStorage.setItem(k, JSON.stringify(s));
          return true;
        } catch (e) { return false; }
      }, ["octo.db.v5", makeIt, want]).catch(() => false);
      h.go = async (...a) => {
        await patch();
        await go(...a);
        if (await patch()) await go(...a);
      };
    }
    try {
      await spec.run(h, { browser, BASE, layout, layouts, installClock });
      // a spec that puts in a server refusal (page.route 4xx) lists the console lines it expects (as e2e/cloud does)
      const left = errors.filter((e) => !(spec.allowConsole || []).some((re) => e.startsWith("console:") && re.test(e)));
      if (left.length) throw new Error(left.join("\n"));
      console.log(`✓ ${tag} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    } catch (e) {
      problem = String(e.message || e);
      runFailed = true;
      await page.screenshot({ path: path.join(OUT, `${file}-${layout.width}-${layout.theme}-FAIL.png`) }).catch(() => {});
      // #5200: a press that did not go through says why only further down its call log («… intercepts pointer events», «not stable»)
      console.log(`✗ ${tag}\n  ${String(e.message || e).split("\n").slice(0, 30).join("\n  ")}`);
      console.log(`  ${await layersOver(page).catch((x) => `layers: ${x.message}`)}`);
    }
    await stopTrace(runFailed);
    await ctx.close();
    return problem;
  };
  for (const layout of layouts)
  for (const file of specs) {
    // a spec that loops over widths/themes itself (08-layouts) runs once
    if (require(path.join(__dirname, "specs", file)).ownLayouts && (layout !== layouts[0] || process.env.E2E_OWN_LAYOUTS === "0")) continue;
    runs++;
    // #4741 мера Г: only on a pull request (E2E_RETRY=1), once; green on the retry is named FLAKY, never hidden (e2e/flaky.cjs)
    const { problem, flaky: mark } = await flaky.runWithRetry(() => runOne(file, layout), { tag: `${file} @${layout.width} ${layout.theme}`, enabled: flaky.retryEnabled(process.env) });
    if (mark) flakyRuns.push(mark);
    if (problem !== null) failed++;
  }
  flaky.report(flakyRuns, { out: OUT, summaryFile: process.env.GITHUB_STEP_SUMMARY });
  // #4803 stage 1: the layout findings by route (E2E_LAYOUT=report|strict; off by default, never fails a run in «report»)
  layoutGuard.report({ out: OUT, summaryFile: process.env.GITHUB_STEP_SUMMARY });
  await browser.close();
  server.close();
  if (settleStats.capped) console.log(`\n⚠ settle was ended by its real-time cap ${settleStats.capped} time(s): a page that never went quiet`);
  if (!runs) { console.error("no spec ran — check the spec filter / --shard"); process.exit(2); }
  console.log(failed ? `\n${failed} of ${runs} spec runs FAILED` : `\nALL ${runs} E2E SPEC RUNS PASSED (${layouts.map((l) => `${l.width} ${l.theme}`).join(", ")})${flakyRuns.length ? ` — ⚠ ${flakyRuns.length} FLAKY (green only on the retry)` : ""}`);
  process.exit(failed ? 1 : 0);
})();
