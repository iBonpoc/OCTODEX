/** Приложение глазами каждой роли: node docs/foundation/tools/roles-walk.cjs <сборка веб> <папка> [кто ...]. Снимки 390, тёмная; walk.json — что открылось, деньги, кнопки. Только демо. */
const fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "../../.."), E2E = path.join(ROOT, "apps/mobile/e2e");
const { chromium } = require(path.join(ROOT, "node_modules/playwright"));
const { serveDist } = require(path.join(E2E, "serve.cjs"));
const { helpers } = require(path.join(E2E, "h.cjs"));
const { settle } = require(path.join(E2E, "settle.cjs"));
const { atMinute, dayKey } = require(path.join(E2E, "companyTime.cjs"));
const KEY = "octo.db.v5", [dist, out, ...only] = process.argv.slice(2);
const P = (id, name, initials, roles, kind = "employee") => ({ id, name, initials, kind, roles });
// own / other — работа и выезд: свои и чужие
const WHO = {
  owner: { role: "director", home: "/today", own: ["j1", "v1"], other: ["j6", "v5"] },
  office: { role: "dispatcher", home: "/triage", me: P("m-office", "Olga Reed", "OR", ["dispatcher"]), own: ["j1", "v1"], other: ["j6", "v5"] },
  sales: { role: "sales", home: "/leads", me: P("m-sales", "Steve Lane", "SL", ["sales"]), own: ["j1", "v1"], other: ["j6", "v5"] },
  tech: { role: "tech", home: "/visits", meId: "m-ivan", own: ["j5", "v4"], other: ["j1", "v1"] },
  sub: { role: "tech", home: "/visits", meId: "m-sub", own: ["j6", "v5"], other: ["j1", "v1"] },
  "owner-as-tech": { role: "tech", home: "/visits", own: ["j1", "v1"], other: ["j6", "v5"] },
};
const screens = (w) => ({
  home: w.home, more: "/more", plan: "/plan", leads: "/leads?tab=leads", lead: "/lead/l1", clients: "/clients", client: "/client/c1", property: "/property/p1",
  jobs: "/jobs", "job-own": `/job/${w.own[0]}`, "job-other": `/job/${w.other[0]}`, "visit-own": `/visit/${w.own[1]}`, "visit-other": `/visit/${w.other[1]}`,
  estimates: "/estimates", estimate: "/estimate/e5", "estimate-edit": "/estimate/new?id=e2", invoices: "/invoice", invoice: "/invoice/i3", payments: "/payments", expenses: "/money", reports: "/reports", today: "/today",
  catalog: "/catalog", buy: "/purchase-orders", team: "/team", company: "/company", messages: "/messages", tasks: "/tasks", gutters: "/module/gutters", profile: "/settings/profile", templates: "/estimate/templates",
});
const calm = async (p) => { await settle(p, { quietMs: 200, maxMs: 2500 }).catch(() => {}); await p.waitForTimeout(350); };
(async () => {
  const srv = await serveDist(path.resolve(dist)), browser = await chromium.launch(), res = {};
  const one = async (who) => {
    const w = WHO[who], dir = path.join(out, who); fs.mkdirSync(dir, { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "en-US", reducedMotion: "reduce" });
    await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
    await ctx.addInitScript((r) => { window.open = () => null; localStorage.setItem("octo.e2e.moduleDemo.v1", "on"); if (localStorage.getItem("octo.lang.v1")) return; for (const [k, v] of [["lang", "ru"], ["role", r], ["theme", "dark"]]) localStorage.setItem(`octo.${k}.v1`, JSON.stringify(v)); localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"])); }, w.role);
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    const h = helpers(page, srv.base, dir, who); await h.go(w.home);
    await page.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.visits?.length, KEY);
    if (w.me || w.meId) { const s = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY); if (w.me) s.db.members.push(w.me); s.db.me = w.meId || w.me.id; await h.seed(KEY, s); }
    res[who] = {};
    for (const [n, url] of Object.entries(screens(w))) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(srv.base + url); await calm(page);
      const over = await page.evaluate(() => { let m = 0; for (const e of document.querySelectorAll("*")) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.clientHeight > 200 && e.clientWidth > 200) m = Math.max(m, e.scrollHeight - e.clientHeight); return m; });
      if (over > 8) { await page.setViewportSize({ width: 390, height: Math.min(4000, 844 + over) }); await page.waitForTimeout(350); }
      const r = await page.evaluate(() => {
        const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 2 && b.height > 2 && getComputedStyle(e).visibility !== "hidden" && !e.closest('[aria-hidden="true"]'); };
        const t = document.body.innerText;
        return { url: location.pathname + location.search, text: t.replace(/\s*\n\s*/g, " · ").slice(0, 4000), buttons: [...document.querySelectorAll('[role="button"],button,[role="tab"],[role="link"]')].filter(vis).map((e) => (e.getAttribute("aria-label") || e.innerText).replace(/\s+/g, " ").trim()).filter(Boolean) };
      });
      r.asked = url; r.moved = r.url.split("?")[0] !== url.split("?")[0]; r.money = [...new Set(r.text.match(/\$[\d,.]+/g) || [])].slice(0, 12); r.cost = [...new Set(r.text.match(/себестоимост\S*|прибыл\S*|марж\S*/gi) || [])]; r.phone = /\(\d{3}\) \d{3}-\d{4}/.test(r.text); r.none = (r.text.match(/Нет доступа[^·]*|не найден[^·]*/i) || [])[0];
      res[who][n] = r;
      if (!r.moved) await page.screenshot({ path: path.join(dir, `${n}.jpg`), type: "jpeg", quality: 72 });
    }
    await ctx.close(); console.log("✓", who);
  };
  const q = Object.keys(WHO).filter((k) => !only.length || only.includes(k));
  await Promise.all([0, 1, 2].map(async () => { while (q.length) await one(q.shift()); }));
  fs.writeFileSync(path.join(out, "walk.json"), JSON.stringify(res, null, 1)); await browser.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
