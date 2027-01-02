/** Снимки карточки для листов: node shoot.cjs <dist> <папка> <ширина> <тема> <имя[:вкладка|:>нажать>нажать]> ... (масштаб 2). Имена — cases.cjs. */
const fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "../../.."), E2E = path.join(ROOT, "apps/mobile/e2e");
const { chromium } = require(path.join(ROOT, "node_modules/playwright"));
const { serveDist } = require(path.join(E2E, "serve.cjs"));
const { helpers } = require(path.join(E2E, "h.cjs"));
const { settle } = require(path.join(E2E, "settle.cjs"));
const { atMinute, dayKey } = require(path.join(E2E, "companyTime.cjs"));
const CASES = require("./cases.cjs");
const [dist, out, w, theme, ...list] = process.argv.slice(2);
const W = Number(w), H = W === 390 ? 844 : 900;
const slug = (s) => s.replace(/[^a-zа-я0-9]+/gi, "-");
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await serveDist(path.resolve(dist)), browser = await chromium.launch();
  const by = {}; for (const x of list) { const [n, ...p] = x.split(">"); (by[n] ??= []).push(p); }
  await Promise.all(Object.entries(by).map(async ([n, paths]) => {
    const c = CASES[n], ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, locale: "en-US", reducedMotion: "reduce" });
    await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
    await ctx.addInitScript((o) => { window.open = () => null; localStorage.setItem("octo.e2e.moduleDemo.v1", "on"); if (localStorage.getItem("octo.lang.v1")) return; for (const [k, v] of [["lang", "ru"], ["role", o.role], ["theme", o.theme]]) localStorage.setItem(`octo.${k}.v1`, JSON.stringify(v)); localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"])); }, { role: c.role || "director", theme });
    const page = await ctx.newPage(); page.setDefaultTimeout(6000);
    const h = helpers(page, srv.base, out, n); await h.go("/today");
    const href = (c.prep ? await c.prep(h) : null) || c.url;
    for (const p of paths) {
      try {
        await page.setViewportSize({ width: W, height: H });
        await page.goto(srv.base + href); await settle(page, { quietMs: 250, maxMs: 3000 }).catch(() => {}); await page.waitForTimeout(400);
        for (const name of p) {
          const el = page.locator('[role="button"],[role="link"],[role="tab"],[role="menuitem"],button').filter({ visible: true });
          const i = await el.evaluateAll((els, want) => { const top = [...document.querySelectorAll('[role="menu"],[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height).pop(); return els.findIndex((e) => (!top || top.contains(e)) && (e.getAttribute("aria-label") || e.innerText).replace(/\s+/g, " ").trim().startsWith(want)); }, name);
          if (i < 0) throw new Error(`нет «${name}»`);
          await el.nth(i).click(); await settle(page, { quietMs: 250, maxMs: 2500 }).catch(() => {}); await page.waitForTimeout(400);
        }
        const over = await page.locator('[role="menu"],[aria-modal="true"]').evaluateAll((e) => e.some((x) => x.getBoundingClientRect().height > 0));
        const extra = await page.evaluate((o) => { const r = o ? [...document.querySelectorAll('[aria-modal="true"]')].pop() : document.body; let m = 0; if (r) for (const e of r.querySelectorAll("*")) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.clientHeight > 200 && e.clientWidth > 200) m = Math.max(m, e.scrollHeight - e.clientHeight); return m; }, over);
        if (extra > 8) { await page.setViewportSize({ width: W, height: H + extra }); await page.waitForTimeout(450); }
        const f = `${[n, ...p.map(slug)].join("--")}-${W}-${theme}.png`;
        await page.screenshot({ path: path.join(out, f) }); console.log("✓", f);
      } catch (e) { console.log("✗", n, p.join(">"), String(e.message).split("\n")[0]); }
    }
    await ctx.close();
  }));
  await browser.close(); srv.close();
})();
