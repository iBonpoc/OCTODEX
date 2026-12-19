/**
 * #4838 part 2 — `npm run view:gate -- <the PR's preview address> [--base https://gorix.expo.app] [--only today,lead] [--max-diff 5]`:
 * the gate of a look-only PR without GitHub. The fixed main screens (scripts/viewGateScreens.cjs) × iPhone 14 / 820 / 1280 × 2 themes are
 * opened on the preview AND on the live site; on each, the layout guard (apps/mobile/e2e/layoutGuard.cjs) measures both, and the two
 * pictures are compared (the share of different pixels). Output: a summary (screen, new findings, difference %) and the folder
 * e2e/out/view-gate/ with «was | now» pictures (<screen>-<view>-<theme>.png) and report.json.
 * Exit code 1: a NEW finding (on the preview, not on the live site) — or, with --max-diff, a screen that differs more than that;
 * 2: bad arguments or an unreachable address. A difference alone is not a failure (a look PR changes the look on purpose).
 * The pure parts (parseArgs, diffShare, newFindings, summarize, exitCode) are tested in test/viewGate.test.ts.
 */
const fs = require("node:fs");
const path = require("node:path");

const LIVE = "https://gorix.expo.app";
const PIXEL_TOL = 8; // per channel: anti-aliasing and compression are not a change
const DIFF_FLAG = 0.5; // % — a screen over this is marked «≠» in the summary

function parseArgs(argv) {
  const a = { preview: null, base: LIVE, only: null, maxDiff: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    const val = () => { const v = argv[++i]; if (v == null || v.startsWith("--")) throw new Error(`${t} needs a value`); return v; };
    if (t === "--base") a.base = val();
    else if (t === "--only") a.only = val().split(",").map((s) => s.trim()).filter(Boolean);
    else if (t === "--max-diff") { a.maxDiff = Number(val()); if (!(a.maxDiff >= 0)) throw new Error("--max-diff must be a number ≥ 0"); }
    else if (t === "--out") a.out = val();
    else if (t.startsWith("--")) throw new Error(`unknown option ${t}`);
    else if (!a.preview) a.preview = t;
    else throw new Error(`extra argument ${t}`);
  }
  if (!a.preview) throw new Error("the preview address is needed: npm run view:gate -- https://…");
  for (const k of ["preview", "base"]) {
    let u; try { u = new URL(a[k]); } catch { throw new Error(`${k} is not an address: ${a[k]}`); }
    if (!/^https?:$/.test(u.protocol)) throw new Error(`${k}: http(s) only`);
    a[k] = u.origin + u.pathname.replace(/\/+$/, "");
  }
  return a;
}

/** two RGBA buffers of one size → % of pixels differing by more than PIXEL_TOL in any channel (different sizes: 100) */
function diffShare(a, b, tol = PIXEL_TOL) {
  if (!a || !b || a.length !== b.length || a.length === 0) return 100;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) > tol || Math.abs(a[i + 1] - b[i + 1]) > tol || Math.abs(a[i + 2] - b[i + 2]) > tol || Math.abs(a[i + 3] - b[i + 3]) > tol) n++;
  }
  return Math.round((n / (a.length / 4)) * 10000) / 100;
}

const keyOf = (f) => `${f.kind}|${f.testId}|${f.text}`;
/** findings on the preview that the live site does not have */
function newFindings(live, preview) {
  const had = new Set((live || []).map(keyOf));
  return (preview || []).filter((f) => !had.has(keyOf(f)));
}

/** rows: [{screen, view, theme, diff, fresh: [findings], error?}] → the summary lines */
function summarize(rows) {
  const lines = [];
  for (const r of rows) {
    const tag = `${r.screen} @${r.view} ${r.theme}`;
    if (r.error) { lines.push(`✗ ${tag} — не снялось: ${r.error}`); continue; }
    const mark = r.fresh.length ? "✗" : r.diff > DIFF_FLAG ? "≠" : "✓";
    const f = r.fresh.length ? `; новые находки: ${r.fresh.map((x) => `${x.kind} ${x.testId || x.text}`).join(", ")}` : "";
    lines.push(`${mark} ${tag} — разница ${r.diff}%${f}`);
  }
  return lines;
}

function exitCode(rows, maxDiff = null) {
  if (rows.some((r) => r.error || r.fresh.length)) return 1;
  if (maxDiff != null && rows.some((r) => r.diff > maxDiff)) return 1;
  return 0;
}

/** the final table: one line per screen — the biggest difference over its 6 shots, the new findings, the verdict */
function table(rows) {
  const by = new Map();
  for (const r of rows) {
    const t = by.get(r.screen) || { screen: r.screen, diff: 0, fresh: 0, errors: 0 };
    t.diff = Math.max(t.diff, r.diff); t.fresh += r.fresh.length; t.errors += r.error ? 1 : 0;
    by.set(r.screen, t);
  }
  const out = [["экран", "макс. разница %", "новые находки", "итог"]];
  for (const t of by.values()) out.push([t.screen, String(t.diff), String(t.fresh + t.errors), t.fresh || t.errors ? "✗" : t.diff > DIFF_FLAG ? "≠" : "✓"]);
  const w = out[0].map((_, i) => Math.max(...out.map((r) => [...r[i]].length)));
  return out.map((r) => r.map((c, i) => c + " ".repeat(w[i] - [...c].length)).join("  ").trimEnd());
}

module.exports = { table, LIVE, PIXEL_TOL, DIFF_FLAG, parseArgs, diffShare, newFindings, summarize, exitCode };

if (require.main === module) {
  (async () => {
    let args;
    try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`view:gate: ${e.message}`); process.exit(2); }
    const { chromium } = require(require.resolve("playwright", { paths: [path.join(__dirname, "../apps/mobile"), __dirname] }));
    const { SCREENS, VIEWS, THEMES } = require("./viewGateScreens.cjs");
    const layoutGuard = require("../apps/mobile/e2e/layoutGuard.cjs");
    const { settle, appReady } = require("../apps/mobile/e2e/settle.cjs");
    const out = path.resolve(args.out || path.join(__dirname, "../apps/mobile/e2e/out/view-gate"));
    fs.mkdirSync(out, { recursive: true });
    const screens = SCREENS.filter((s) => !args.only || args.only.includes(s.id));
    if (!screens.length) { console.error("view:gate: --only names no screen of the list"); process.exit(2); }
    const whitelist = layoutGuard.loadWhitelist();
    const browser = await chromium.launch();
    const rows = [];
    // the demo's own start, as the e2e runner: the Russian demo, the director, devMode off for the gate (the site as a user sees it)
    const init = (theme) => ({ theme });
    const shoot = async (ctx, base, screen, view) => {
      const page = await ctx.newPage();
      try {
        await page.goto(base + screen.path, { waitUntil: "load", timeout: 60_000 });
        await appReady(page); await settle(page);
        const png = await page.screenshot({ type: "png" });
        const findings = layoutGuard.verdict(await page.evaluate(layoutGuard.collect), whitelist);
        return { png, findings };
      } finally { await page.close(); }
    };
    for (const screen of screens) for (const view of VIEWS) for (const theme of THEMES) {
      const row = { screen: screen.id, view: view.id, theme, diff: 100, fresh: [] };
      try {
        const sides = {};
        for (const [side, base] of [["live", args.base], ["preview", args.preview]]) {
          const ctx = await browser.newContext({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.scale, locale: "en-US", reducedMotion: "reduce" });
          await ctx.addInitScript((o) => {
            if (localStorage.getItem("octo.lang.v1")) return;
            localStorage.setItem("octo.lang.v1", JSON.stringify("ru"));
            localStorage.setItem("octo.role.v1", JSON.stringify("director"));
            localStorage.setItem("octo.theme.v1", JSON.stringify(o.theme));
            localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"]));
          }, init(theme));
          try { sides[side] = await shoot(ctx, base, screen, view); } finally { await ctx.close(); }
        }
        row.fresh = newFindings(sides.live.findings, sides.preview.findings);
        // compare + «was | now» in a browser page: no image library is needed
        const page = await browser.newPage();
        const res = await page.evaluate(async ([a, b, diffSrc, tol]) => {
          const diffShare = new Function(`return (${diffSrc})`)();
          const load = async (s) => { const r = await fetch(`data:image/png;base64,${s}`); return createImageBitmap(await r.blob()); };
          const A = await load(a), B = await load(b);
          const c = new OffscreenCanvas(A.width + B.width + 16, Math.max(A.height, B.height));
          const g = c.getContext("2d"); g.fillStyle = "#888"; g.fillRect(0, 0, c.width, c.height);
          g.drawImage(A, 0, 0); g.drawImage(B, A.width + 16, 0);
          const px = (bm) => { const o = new OffscreenCanvas(bm.width, bm.height).getContext("2d"); o.drawImage(bm, 0, 0); return o.getImageData(0, 0, bm.width, bm.height).data; };
          const same = A.width === B.width && A.height === B.height;
          const sideBySide = await c.convertToBlob({ type: "image/png" });
          const buf = new Uint8Array(await sideBySide.arrayBuffer()); let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          return { diff: same ? diffShare(px(A), px(B), tol) : 100, png: btoa(s) };
        }, [sides.live.png.toString("base64"), sides.preview.png.toString("base64"), diffShare.toString(), PIXEL_TOL]);
        await page.close();
        row.diff = res.diff;
        fs.writeFileSync(path.join(out, `${screen.id}-${view.id}-${theme}.png`), Buffer.from(res.png, "base64"));
      } catch (e) { row.error = String(e.message || e).split("\n")[0].slice(0, 160); }
      rows.push(row);
      console.log(summarize([row])[0]);
    }
    await browser.close();
    fs.writeFileSync(path.join(out, "report.json"), JSON.stringify({ preview: args.preview, base: args.base, rows }, null, 2));
    console.log(`\n${table(rows).join("\n")}`);
    const bad = rows.filter((r) => r.error || r.fresh.length).length;
    console.log(`\nview:gate: ${rows.length} снимков, новых нарушений на ${bad}; «было | стало» — ${out}`);
    process.exit(exitCode(rows, args.maxDiff));
  })().catch((e) => { console.error(`view:gate: ${e.message}`); process.exit(2); });
}
