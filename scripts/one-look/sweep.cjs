/* Every route of src/app in the demo, and what its header, selects and «＋» open. Run through hook.cjs. */
const fs = require("node:fs");
const path = require("node:path");
const APP = path.join(__dirname, "../../apps/mobile");
const { chromium } = require(require.resolve("playwright", { paths: [APP] }));
const { serveDist } = require(path.join(APP, "e2e/serve.cjs"));

const routes = [];
(function walk(d, at) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    if (f.isDirectory()) walk(path.join(d, f.name), f.name.startsWith("(") ? at : `${at}/${f.name}`);
    else if (!f.name.startsWith("_") && !f.name.startsWith("+") && f.name.endsWith(".tsx")) {
      const n = f.name.slice(0, -4);
      routes.push(n === "index" ? at || "/" : `${at}/${n}`);
    }
  }
})(path.join(APP, "src/app"), "");

/** the collection of the demo database a «[id]» of this folder takes its first record from */
const ID_OF = { lead: "leads", client: "customers", files: "customers", estimate: "estimates", invoice: "invoices", job: "jobs", visit: "visits", property: "properties", "purchase-order": "purchaseOrders", suppliers: "suppliers", expense: "expenses", receipt: "expenses", "credit-note": "creditNotes", "change-order": "changeOrders", checklist: "checklistTemplates", catalog: "catalog" };

/** the parameters that are not a record of the demo database */
const PARAMS = { "company/[section]": "company/profile", "company/modules/[key]": "company/modules/gutters", "legal/[doc]": "legal/terms", "design-system/[section]": "design-system/buttons", "figures/[metric]": "figures/revenue" };

(async () => {
  const OUT = process.env.OL_OUT;
  const server = await serveDist(path.join(APP, "dist"));
  const BASE = server.base;
  const browser = await chromium.launch();
  const missed = [];
  const visited = [];
  const gaps = !!process.env.OL_GAPS;
  const look = async (page) => page.evaluate(async () => { window.__olScan?.(); await window.__olMeasure?.(); });
  // every route as the director; the other roles see their own tabs, so they get the main ones
  const MAIN = ["/", "/today", "/visits", "/plan", "/leads", "/clients", "/jobs", "/messages", "/more", "/visit/v1", "/job/j1"];
  const views = process.env.OL_INSETS ? ["director", "tech", "dispatcher"].map((role) => [390, "dark", role]) : [[390, "dark", "director"], ...(gaps ? [[820, "dark", "director"]] : []), [1280, "light", "director"], [390, "dark", "tech"], [390, "dark", "dispatcher"]];
  for (const [width, theme, role] of views) {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, locale: "en-US", reducedMotion: "reduce" });
    await ctx.addInitScript(([theme, role]) => {
      localStorage.setItem("octo.e2e.moduleDemo.v1", "on");
      for (const [k, v] of Object.entries({ "octo.lang.v1": "ru", "octo.role.v1": role, "octo.theme.v1": theme, "octo.devMode.v1": true, "octo.hints.v1": ["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"] })) localStorage.setItem(k, JSON.stringify(v));
    }, [theme, role]);
    const page = await ctx.newPage();
    const go = async (r) => { await page.goto(BASE + r); await page.waitForTimeout(900); await look(page); };
    await go("/");
    await page.reload(); // the demo database is written when the page is left
    await page.waitForTimeout(900);
    const db = await page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db ?? {});
    for (const route of role === "director" ? routes : MAIN) {
      let r = route;
      for (const [k, x] of Object.entries(PARAMS)) r = r.replace(k, x);
      if (r.includes("[")) {
        const folder = r.split("/").reverse().find((s) => ID_OF[s]);
        const rec = db[ID_OF[folder]]?.[0];
        if (!rec) { missed.push(`${route} @${width} (no demo record)`); continue; }
        r = r.replace(/\[[^\]]+\]/, rec.id);
      }
      try {
        await go(r);
        visited.push(`${route} @${width} ${theme} ${role}`);
        if (process.env.OL_SHOTS) await page.screenshot({ path: path.join(process.env.OL_SHOTS, `${width}-${role}${route.replace(/[/[\]]+/g, "_")}.png`) });
        const openers = '[data-testid*="more" i],[data-testid*="add" i],[data-testid*="select" i],[data-testid*="fab" i],[data-testid*="status" i],[aria-haspopup]';
        const n = Math.min(await page.locator(openers).count(), 6);
        for (let i = 0; i < n; i++) {
          const b = page.locator(openers).nth(i);
          if (!(await b.isVisible().catch(() => false))) continue;
          await b.click({ timeout: 700 }).catch(() => {});
          await page.waitForTimeout(500);
          await look(page);
          await page.keyboard.press("Escape");
          await page.waitForTimeout(200);
          if (new URL(page.url()).pathname !== r) await go(r);
        }
      } catch (e) {
        missed.push(`${route} @${width} (${e.message.split("\n")[0]})`);
      }
    }
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, "sweep.json"), JSON.stringify({ routes: routes.length, visited, missed }, null, 1));
  console.log(`sweep: ${visited.length} visits, ${missed.length} missed`);
  await browser.close();
  server.close();
})();
