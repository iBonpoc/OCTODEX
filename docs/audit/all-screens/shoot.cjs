/**
 * Съёмка «окно → шаги» (повторяемая: «было/стало»). Сначала сборка: cd apps/mobile && npx expo export -p web
 *   node docs/audit/all-screens/shoot.cjs <раздел ...> [--only=имя,имя] [--width=390] [--theme=dark] [--reps]
 * раздел = файл scen/<раздел>.cjs, массив записей:
 *   { name, title: "Экран · что открыто", kind, keys: ["файл:строка"], run: async (h) => {...},
 *     init?: {lang, role, theme, devMode}, moduleDemo?: "on"|"example-off"|"off", expect?: "css-селектор", tall?: bool,
 *     allowNoWindow?: bool, fixedWaits?: bool }
 * kind: screen | sheet | center | menu | plus | help | selector | confirm | toast | banner | state | gutters | client | pdf
 * skip: "причина" вместо run — запись в итоге «не снято» с этой причиной.
 * --reps: только по первому представителю каждого kind (для светлой темы и 820/1280).
 * Снимки: shots/<name>-<ширина>-<тема>.png; итог: results/<раздел>-<ширина>-<тема>.json (дозаписывается по имени).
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

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=") ?? d;
const width = Number(opt("width", 390));
const theme = opt("theme", "dark");
const only = opt("only")?.split(",");
const reps = args.includes("--reps");
const sections = args.filter((a) => !a.startsWith("--"));
const SHOTS = path.join(__dirname, "shots");
const RES = path.join(__dirname, "results");
const H = width === 390 ? 844 : 900;
const OVERLAY = '[aria-modal="true"], [role="dialog"], [role="menu"], [role="alertdialog"], [role="listbox"]';

// Длинные экраны и окна целиком: прокрутка внутри ScrollView, поэтому растим высоту окна на спрятанный остаток.
async function grow(page) {
  for (let i = 0; i < 3; i++) {
    const extra = await page.evaluate(() => {
      const modals = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height > 0);
      const root = modals.length ? modals[modals.length - 1] : document.body;
      let max = 0;
      for (const e of [root, ...root.querySelectorAll("*")]) {
        const s = getComputedStyle(e);
        if (!/(auto|scroll)/.test(s.overflowY) || e.clientHeight < 200 || e.clientWidth < 200) continue;
        max = Math.max(max, e.scrollHeight - e.clientHeight);
      }
      return max;
    });
    const h = page.viewportSize().height;
    if (extra < 8 || h >= 6000) break;
    await page.setViewportSize({ width, height: Math.min(6000, h + extra) });
    await page.waitForTimeout(500);
  }
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(RES, { recursive: true });
  const srv = await serveDist(path.join(ROOT, "apps/mobile/dist"));
  const browser = await chromium.launch();
  for (const section of sections) {
    let list = require(path.join(__dirname, "scen", `${section}.cjs`));
    if (only) list = list.filter((s) => only.includes(s.name));
    if (reps) { const seen = new Set(); list = list.filter((s) => !seen.has(s.kind) && seen.add(s.kind)); }
    const resFile = path.join(RES, `${section}-${width}-${theme}.json`);
    const res = fs.existsSync(resFile) ? JSON.parse(fs.readFileSync(resFile, "utf8")) : {};
    for (const s of list) {
      if (s.skip) { res[s.name] = { name: s.name, title: s.title, kind: s.kind, keys: s.keys || [], width, theme, file: "", status: "не снято", note: s.skip }; fs.writeFileSync(resFile, JSON.stringify(res, null, 1)); continue; }
      const ctx = await browser.newContext({ viewport: { width, height: H }, locale: "en-US", reducedMotion: "reduce" });
      await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
      await ctx.addInitScript((o) => {
        localStorage.setItem("octo.e2e.moduleDemo.v1", o.moduleDemo);
        if (localStorage.getItem("octo.lang.v1")) return;
        for (const [k, v] of [["lang", o.lang], ["role", o.role], ["theme", o.theme], ["devMode", o.devMode]]) localStorage.setItem(`octo.${k}.v1`, JSON.stringify(v));
        localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"]));
      }, { lang: "ru", role: "director", theme, devMode: true, moduleDemo: s.moduleDemo || (section === "gutters" ? "example-off" : "off"), ...(s.init || {}) });
      const page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      const errs = [];
      page.on("pageerror", (e) => errs.push(e.message));
      const h = helpers(page, srv.base, SHOTS, s.name, { legacyWaits: !!s.fixedWaits });
      h.layout = { width, theme };
      h.base = srv.base;
      h.context = ctx;
      const file = `${s.name}-${width}-${theme}.png`;
      const row = { name: s.name, title: s.title, kind: s.kind, keys: s.keys || [], width, theme };
      try {
        await s.run(h);
        await settle(page, { quietMs: 250, maxMs: 2500 }).catch(() => {});
        await page.waitForTimeout(350);
        if (s.expect) await page.locator(s.expect).first().waitFor({ state: "visible", timeout: 4000 });
        else if (["sheet", "center", "menu", "plus", "help", "confirm"].includes(s.kind) && !s.allowNoWindow) {
          const open = await page.locator(OVERLAY).evaluateAll((els) => els.some((e) => e.getBoundingClientRect().height > 0));
          if (!open) throw new Error("окно не открылось (нет aria-modal/dialog/menu)");
        }
        // тосты живут 5 с — снимаем сразу, без растягивания
        if (s.tall !== false && s.kind !== "toast") await grow(page);
        await page.screenshot({ path: path.join(SHOTS, file), fullPage: !!s.full });
        Object.assign(row, { file, status: "снято", note: errs.length ? `ошибка страницы: ${errs[0].slice(0, 100)}` : "" });
        console.log(`✓ ${s.name}`);
      } catch (e) {
        const why = String(e.message || e).split("\n").slice(0, 3).join(" ").slice(0, 300);
        await page.screenshot({ path: path.join(process.env.FAILDIR || "/tmp", `FAIL-${file}`) }).catch(() => {});
        Object.assign(row, { file: "", status: "не снято", note: why });
        console.log(`✗ ${s.name}: ${why}`);
      }
      res[s.name] = row;
      fs.writeFileSync(resFile, JSON.stringify(res, null, 1));
      await ctx.close();
    }
  }
  await browser.close();
  srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
