/**
 * Карта карточки: нажимает КАЖДОЕ, что нажимается, и записывает, что открылось (вглубь: вкладки, меню, окна, раскрытия).
 * Сначала сборка: cd apps/mobile && npx expo export -p web
 *   node docs/audit/cards/map.cjs <имя ...> [--dist=папка] [--out=папка] [--depth=3] [--jobs=4]
 * Имена — cases.cjs. Каждое нажатие — с чистого листа (новый контекст, те же данные), поэтому нажатия не влияют друг на друга.
 * Итог: <out>/<имя>.json и снимки <out>/shots/<имя>/NNN.png. Код приложения не меняется.
 */
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "../../..");
const E2E = path.join(ROOT, "apps/mobile/e2e");
const { chromium } = require(path.join(ROOT, "node_modules/playwright"));
const { serveDist } = require(path.join(E2E, "serve.cjs"));
const { helpers } = require(path.join(E2E, "h.cjs"));
const { settle } = require(path.join(E2E, "settle.cjs"));
const { atMinute, dayKey } = require(path.join(E2E, "companyTime.cjs"));
const CASES = require("./cases.cjs");
const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=") ?? d;
const names = args.filter((a) => !a.startsWith("--"));
const OUT = path.resolve(opt("out", path.join(__dirname, "map")));
const DEPTH = Number(opt("depth", 3)), JOBS = Number(opt("jobs", 4));
const W = Number(opt("width", 390)), H = W === 390 ? 844 : 900, THEME = opt("theme", "dark");

async function context(browser, role) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, locale: "en-US", reducedMotion: "reduce" });
  await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
  await ctx.addInitScript((o) => {
    window.__opened = [];
    window.open = (u) => { window.__opened.push(String(u)); return null; };
    window.print = () => { window.__opened.push("print"); };
    localStorage.setItem("octo.e2e.moduleDemo.v1", "on");
    if (localStorage.getItem("octo.lang.v1")) return;
    for (const [k, v] of [["lang", "ru"], ["role", o.role], ["theme", o.theme]]) localStorage.setItem(`octo.${k}.v1`, JSON.stringify(v));
    localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"]));
  }, { role, theme: THEME });
  return ctx;
}

/** верхний слой: окно / меню / просмотр, иначе экран; всё нажимаемое на нём */
const readTop = (page) => page.evaluate(() => {
  const shown = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== "hidden" && s.opacity !== "0" && !e.closest('[aria-hidden="true"]'); };
  const clean = (s) => (s || "").replace(/\s*\n\s*/g, " · ").replace(/\s+/g, " ").trim();
  const doc = [...document.querySelectorAll('[data-testid="doc-view"]')].find(shown);
  const menu = [...document.querySelectorAll('[role="menu"]')].filter(shown).pop();
  const modal = [...document.querySelectorAll('[aria-modal="true"],[role="alertdialog"]')].filter(shown).pop();
  const root = doc || menu || modal || document.body;
  const kind = doc ? "просмотр" : menu ? "меню" : modal ? "окно" : "экран";
  const q = '[role="button"],button,[role="link"],a[href],[role="tab"],[role="menuitem"],[role="menuitemradio"],[role="switch"],[role="checkbox"],[role="radio"],[role="option"],[role="combobox"],[role="group"][tabindex="0"],input,textarea';
  const seen = {};
  document.querySelectorAll("[data-audit]").forEach((e) => e.removeAttribute("data-audit"));
  const press = [...root.querySelectorAll(q)].filter(shown).map((e, i) => {
    e.setAttribute("data-audit", String(i));
    const r = e.getBoundingClientRect();
    const tid = e.getAttribute("data-testid") || e.closest("[data-testid]")?.getAttribute("data-testid") || "";
    const name = clean(e.getAttribute("aria-label") || e.innerText || e.getAttribute("placeholder"));
    const role = e.getAttribute("role") || e.tagName.toLowerCase();
    const k = `${role}|${name}`; seen[k] = (seen[k] || 0) + 1;
    return { role, name, text: clean(e.innerText), tid, n: seen[k] - 1, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), off: e.getAttribute("aria-disabled") === "true" || undefined };
  });
  const t = ["sheet-title", "screen-title", "est-head-title", "estimate-head-title"].map((i) => [...root.querySelectorAll(`[data-testid="${i}"]`)].find(shown)).find(Boolean) || [...root.querySelectorAll('[role="heading"]')].find(shown);
  const toast = clean([...document.querySelectorAll('[data-testid^="toast"]')].filter(shown).map((e) => e.innerText)[0]);
  return { kind, title: clean(t?.innerText).slice(0, 120), text: clean(root.innerText).slice(0, 3000), press, toast, opened: window.__opened || [] };
});

/** длинный экран целиком: растим окно на спрятанный остаток */
async function grow(page) {
  for (let i = 0; i < 2; i++) {
    const extra = await page.evaluate(() => {
      const ms = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height > 0);
      let max = 0;
      for (const e of (ms.length ? ms[ms.length - 1] : document.body).querySelectorAll("*")) {
        if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.clientHeight > 200 && e.clientWidth > 200) max = Math.max(max, e.scrollHeight - e.clientHeight);
      }
      return max;
    });
    if (extra < 8) break;
    await page.setViewportSize({ width: W, height: Math.min(5000, page.viewportSize().height + extra) });
    await page.waitForTimeout(350);
  }
}

const SKIP = /^(Назад|‹|Закрыть$)/; const APPBAR = (p) => /^(tab-|tabbar|bottom-tab)/.test(p.tid); // шапка «назад», «×» окна, нижнее меню приложения — одинаковы везде
const key = (p) => `${p.role}|${p.name}|${p.n}`;
const calm = async (page) => { await settle(page, { quietMs: 200, maxMs: 2500 }).catch(() => {}); await page.waitForTimeout(350); };

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await serveDist(path.resolve(opt("dist", path.join(ROOT, "apps/mobile/dist"))));
  const browser = await chromium.launch();
  for (const name of names) {
    const [base, as] = name.split("@"); // имя@роль: то же состояние глазами другой роли
    const c = { ...CASES[base], ...(as ? { role: as } : {}) };
    const shots = path.join(OUT, "shots", name);
    fs.rmSync(shots, { recursive: true, force: true });
    fs.mkdirSync(shots, { recursive: true });
    // данные один раз
    const ctx0 = await context(browser, c.role || "director");
    const p0 = await ctx0.newPage();
    const h0 = helpers(p0, srv.base, shots, name);
    await h0.go("/today");
    const href = (c.prep ? await c.prep(h0) : null) || c.url;
    await h0.page.waitForTimeout(600);
    const state = await ctx0.storageState();
    await ctx0.close();
    const rows = []; let id = 0;
    const where = (page) => page.url().replace(srv.base, "");
    const visit = async (trail) => {
      const ctx = await browser.newContext({ storageState: state, viewport: { width: W, height: H }, locale: "en-US", reducedMotion: "reduce" });
      await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
      await ctx.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; window.print = () => { window.__opened.push("print"); }; document.addEventListener("click", (e) => { const a = e.target.closest?.("a[href]"); if (a && /^(tel|sms|mailto|https?):/.test(a.getAttribute("href"))) window.__opened.push(a.getAttribute("href")); }, true); });
      const page = await ctx.newPage();
      page.setDefaultTimeout(6000);
      const ext = [];
      page.on("request", (r) => { const u = r.url(); if (r.isNavigationRequest() && !u.startsWith(srv.base)) ext.push(u); });
      let chooser = false; page.on("filechooser", () => { chooser = true; });
      try {
        await page.goto(srv.base + href); await calm(page); await grow(page);
        if (c.offline) { await ctx.setOffline(true); await calm(page); }
        let before = await readTop(page), beforeUrl = where(page);
        for (const t of trail) {
          before = await readTop(page); beforeUrl = where(page);
          const i = typeof t === "string" ? before.press.findLastIndex((p) => p.name.startsWith(t)) : before.press.findIndex((p) => key(p) === key(t));
          if (i < 0) throw new Error(`не нашёл: ${t.name || t} среди: ${before.press.map((p) => p.name.slice(0, 30)).join(" · ")}`);
          const el = page.locator(`[data-audit="${i}"]`).first();
          await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(150);
          const b = await el.boundingBox();
          await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
          await calm(page); await grow(page);
        }
        const after = await readTop(page), url = where(page);
        const file = `${String(++id).padStart(3, "0")}.png`;
        await page.screenshot({ path: path.join(shots, file) });
        // как вернуться: первая кнопка «Назад» / «Закрыть» открывшегося экрана — и куда она привела
        let back;
        if (after.kind === "экран" && url.split("?")[0] !== beforeUrl.split("?")[0]) {
          const i = after.press.findIndex((p) => !/^toast/.test(p.tid) && p.name !== "Скрыть" && (/^(Назад|Закрыть|‹)/.test(p.name) || /back|close/.test(p.tid)));
          if (i >= 0) {
            await page.locator(`[data-audit="${i}"]`).first().click({ timeout: 2000 }).catch(() => {});
            await calm(page);
            back = { by: after.press[i].name || after.press[i].tid, url: where(page), crumb: after.press[i + 1]?.name };
          } else back = { by: null };
        }
        return { back, before, beforeUrl, after, url, file, ext, chooser };
      } finally { await ctx.close(); }
    };
    if (c.trails) { // только заданные пути, по словам на кнопках
      for (const t of c.trails) {
        try { rows.push({ trail: t.map((name) => ({ name, tid: "", role: "" })), ...(await visit(t)) }); } catch (e) { rows.push({ trail: t.map((name) => ({ name })), error: String(e.message).split("\n")[0] }); }
      }
      fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify({ name, href, role: c.role || "director", rows }, null, 1));
      continue;
    }
    const root = await visit([]);
    rows.push({ trail: [], ...root });
    let level = [{ trail: [], r: root, known: new Set() }];
    for (let d = 1; d <= DEPTH; d++) {
      const todo = [];
      for (const n of level) {
        const known = new Set([...n.known, ...(n.r.after.kind === "экран" ? [] : [])]);
        for (const p of n.r.after.press) {
          if (SKIP.test(p.name) || APPBAR(p) || known.has(key(p)) || p.off || /^(input|textarea)$/.test(p.role)) continue;
          todo.push({ trail: [...n.trail, p], known: new Set([...known, ...n.r.after.press.map(key)]) });
        }
      }
      const next = [];
      let at = 0;
      await Promise.all(Array.from({ length: JOBS }, async () => {
        while (at < todo.length) {
          const t = todo[at++];
          try {
            const r = await visit(t.trail);
            rows.push({ trail: t.trail, ...r });
            const same = r.url.split("?")[0] === href.split("?")[0];
            // глубже: только то, что осталось на этой карточке (вкладка, окно, меню, раскрытие)
            if (same && !r.chooser && r.after.press.some((p) => !(r.after.kind === "экран" ? new Set([...t.known, ...root.after.press.map(key)]) : t.known).has(key(p)) && !SKIP.test(p.name) && !APPBAR(p))) next.push({ trail: t.trail, r, known: r.after.kind === "экран" ? new Set([...t.known, ...root.after.press.map(key)]) : new Set(r.after.kind === r.before.kind && r.after.title === r.before.title ? t.known : []) });
          } catch (e) { rows.push({ trail: t.trail, error: String(e.message).split("\n")[0] }); }
        }
      }));
      level = next;
      fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify({ name, href, role: c.role || "director", rows }, null, 1));
      console.log(`${name}: глубина ${d}, нажато ${todo.length}, глубже ${next.length}`);
    }
    fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify({ name, href, role: c.role || "director", rows }, null, 1));
  }
  await browser.close(); srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
