/**
 * Один путь целиком: Gutters → «Замеры» → карточка замера → вкладки → всё, что открывает каждая кнопка.
 * На каждое нажатие два кадра: «до» (красная рамка скрипта — что нажимаем) и «после»; высота окна настоящая, длинное — кадрами после прокрутки.
 * Сначала сборка: cd apps/mobile && npx expo export -p web
 *   node docs/audit/all-screens/path-measurement.cjs [390-dark 390-light 820-dark]
 * Итог: path-measurement/<вариант>/NN-<шаг>.png и data.json (кнопка, адрес, заголовок открывшегося, окно).
 * Данные — демо с Gutters: дом, обведённый по фото (e2e drawingPage.cjs), ещё одно фото объекта, смета из замера (номер EST-0007 вписан скриптом).
 */
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "../../..");
const E2E = path.join(ROOT, "apps/mobile/e2e");
const { chromium } = require(path.join(ROOT, "node_modules/playwright"));
const { serveDist } = require(path.join(E2E, "serve.cjs"));
const { helpers } = require(path.join(E2E, "h.cjs"));
const { settle } = require(path.join(E2E, "settle.cjs"));
const D = require(path.join(E2E, "drawingPage.cjs"));
const { atMinute, dayKey } = require(path.join(E2E, "companyTime.cjs"));

const VARIANTS = { "390-dark": [390, 844, "dark"], "390-light": [390, 844, "light"], "820-dark": [820, 900, "dark"] };

async function run(browser, base, name) {
  const [width, height, theme] = VARIANTS[name];
  const OUT = path.join(__dirname, "path-measurement", name);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "en-US", reducedMotion: "reduce" });
  await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
  await ctx.addInitScript((th) => {
    window.__opened = [];
    window.open = (u) => { window.__opened.push(String(u)); return null; };
    localStorage.setItem("octo.e2e.moduleDemo.v1", "on");
    if (localStorage.getItem("octo.lang.v1")) return;
    for (const [k, v] of [["lang", "ru"], ["role", "director"], ["theme", th]]) localStorage.setItem(`octo.${k}.v1`, JSON.stringify(v));
    localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"]));
  }, theme);
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 300)));
  const h = helpers(p, base, OUT, "x");
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const wait = (ms) => p.waitForTimeout(ms);
  const calm = async () => { await settle(p, { quietMs: 300, maxMs: 3000 }).catch(() => {}); await wait(700); };
  const wide = width >= 820; // 820: вместо нижних вкладок — боковое меню, «Назад» и крошки в шапке
  const backBtn = () => p.getByRole("button", { name: /^Назад/ }).locator("visible=true").first();
  const url = () => p.url().replace(base, "").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>");

  // ---- данные
  await h.go("/today");
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, D.KEY);
  const at = [[600, 500], [1400, 500], [1400, 1100], [600, 1100]];
  const picture = await D.roof(p, 2000, 1600, at);
  await D.seedHouse(h, { picture, ft: 100, at, ds: [[0, 0.1], [2, 0.1]] });
  const eid = await D.makeEstimate(h);
  await wait(1500);
  const base0 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), D.KEY);
  base0.db.estimates.find((e) => e.id === eid).number = "EST-0007";
  base0.db.files.push({ id: "0b9a2c1e-5576-4000-8000-00000000beef", kind: "photo", measurementId: D.MID, uri: picture.uri, at: "2026-12-30T18:05:00Z" });
  await h.seed(D.KEY, base0);

  const steps = [];
  let n = 0;
  const file = async (slug, meta) => {
    const f = `${String(++n).padStart(2, "0")}-${slug}.png`;
    await p.screenshot({ path: path.join(OUT, f) });
    steps.push({ n, file: f, ...meta });
  };
  /** что сейчас сверху: адрес, окно, заголовок — по тому, что реально на экране */
  const where = async () => {
    const w = await p.evaluate(() => {
      const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const first = (root, id) => [...root.querySelectorAll(`[data-testid="${id}"]`)].find(shown);
      const txt = (e) => (e?.innerText || "").replace(/\s*\n\s*/g, " · ").replace(/ · \?$/, "").trim();
      const doc = first(document, "doc-view");
      if (doc) {
        const bar = doc.innerText.split("\n").map((s) => s.trim()).filter(Boolean).join(" · ");
        const f = first(doc, "doc-view-frame")?.contentDocument;
        return { window: "просмотр документа", title: bar.slice(0, 90), inside: (f?.title || f?.body?.innerText || "").replace(/\s+/g, " ").slice(0, 90) };
      }
      const menu = [...document.querySelectorAll('[role="menu"]')].find(shown);
      if (menu) return { window: "меню", title: txt(menu).slice(0, 160) };
      const m = [...document.querySelectorAll('[aria-modal="true"]')].filter(shown).pop();
      if (m) return { window: "окно", title: txt(first(m, "sheet-title")) || txt(m).slice(0, 90) };
      const head = ["screen-title", "est-head-title", "estimate-head-title"].map((i) => first(document, i)).find(Boolean);
      const h1 = head || [...document.querySelectorAll('[role="heading"],h1')].find(shown);
      return { window: "экран", title: txt(h1).slice(0, 90) };
    });
    return { url: url(), ...w };
  };
  /** кадры после прокрутки самого длинного списка (в окне, если оно открыто) */
  const more = async (slug, meta, max = 3) => {
    const scroll = (d) => p.evaluate((d) => {
      const m = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height > 0);
      const root = m.length ? m[m.length - 1] : document.body;
      const s = [...root.querySelectorAll("*")].filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight - e.clientHeight > 40 && e.getBoundingClientRect().height > 200 && e.clientWidth > 300)
        .sort((a, b) => b.clientHeight - a.clientHeight)[0];
      if (!s) return null;
      const was = s.scrollTop;
      s.scrollTop = d === 0 ? 0 : was + s.clientHeight * 0.75;
      return s.scrollTop - was;
    }, d);
    for (let i = 1; i <= max; i++) {
      const moved = await scroll(1);
      if (!moved || moved < 40) break;
      await wait(500);
      await file(`${slug}-scroll${i}`, { ...meta, kind: "прокрутка" });
    }
    await scroll(0);
    await wait(300);
  };
  const mark = async (loc) => {
    await loc.evaluate((e) => {
      const r = e.getBoundingClientRect();
      if (r.top < 60 || r.bottom > innerHeight - 90) e.scrollIntoView({ block: "center" });
    });
    await wait(300);
    const b = await loc.boundingBox();
    await p.evaluate((b) => {
      const d = document.createElement("div");
      d.id = "audit-mark";
      d.style.cssText = `position:fixed;left:${Math.max(0, b.x - 3)}px;top:${Math.max(0, b.y - 3)}px;width:${b.width + 2}px;height:${b.height + 2}px;border:3px solid #ff2d2d;border-radius:8px;z-index:2147483647;pointer-events:none`;
      document.body.appendChild(d);
    }, b);
  };
  const unmark = () => p.evaluate(() => document.getElementById("audit-mark")?.remove());
  /** одно нажатие: кадр «до» с рамкой, нажатие, кадр «после», прокрутка */
  const press = async (slug, label, loc, { after, long = true } = {}) => {
    try {
      await loc.waitFor({ timeout: 8000 });
      await mark(loc);
      const from = await where();
      await file(`${slug}-before`, { kind: "до", label, from });
      await unmark();
      await p.evaluate(() => { window.__opened = []; });
      const chooser = p.waitForEvent("filechooser", { timeout: 2500 }).then(() => true, () => false);
      await loc.click();
      await calm();
      if (after) await after();
      const to = await where();
      to.external = await p.evaluate(() => window.__opened);
      to.chooser = await chooser;
      to.toast = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="toast"]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.innerText.replace(/\n+/g, " · "))[0] || "");
      await file(`${slug}-after`, { kind: "после", label, from, to });
      if (long && to.window !== "меню") await more(`${slug}-after`, { label, from, to });
      return to;
    } catch (e) {
      await unmark().catch(() => {});
      steps.push({ n: null, file: null, kind: "не вышло", label, note: String(e.message).split("\n")[0] });
      console.log(`✗ ${name} ${slug}: ${String(e.message).split("\n")[0]}`);
      return null;
    }
  };

  // ---- состояния, с которых нажимаем (данные каждый раз исходные)
  const fresh = async (route = "/today") => { await h.go("/today"); await h.seed(D.KEY, base0); await h.go(route); await calm(); };
  const card = async (tab) => {
    await fresh(`/module/gutters/view?m=${D.MID}`);
    await vis("view-screen").waitFor();
    if (tab) { await vis(`view-sections-${tab}`).click(); await calm(); }
  };

  // ---- 1. вход
  await fresh("/today");
  await press("tab-gutters", wide ? "«Gutters» в боковом меню" : "нижняя вкладка «Gutters»", vis(wide ? "side-module-gutters-list" : "tab-module-gutters-list"));
  await press("list-card", "карточка замера в списке", vis(`measurement-${D.MID}`));

  // ---- 2. шапка и «Сейчас»
  await card(); await press("help", "«?» у имени", vis("screen-head-big").getByText("?", { exact: true }));
  await card(); await press("address", "адрес под именем", vis("view-head-address"), { long: false });
  await card(); await press("route", "кнопка маршрута справа от адреса", vis("view-head-route"), { long: false });
  await card(); await press("open-estimate", "«Открыть смету» (Сейчас)", vis("view-action-open"), { long: false });
  await press("open-estimate-close", wide ? "«‹» в открывшейся смете" : "«×» в открывшейся смете", wide ? backBtn() : vis("hdr-close"), { long: false });
  await card(); await press("pencil", "карандаш «Править чертёж»", vis("view-edit"), { long: false });
  await card(); await press("back", "«‹» назад", wide ? backBtn() : vis("hdr-back"), { long: false });
  await card(); await press("parent", "слово «Gutters» в шапке", vis(wide ? "crumb-/module/gutters/list" : "hdr-parent"), { long: false });

  // ---- 3. «⋯»
  await card(); await press("more", "«⋯»", vis("view-more"));
  const item = async (slug, label, id) => {
    await card();
    await vis("view-more").click();
    await calm();
    await press(slug, `«⋯» → «${label}»`, id ? vis(id) : p.getByRole("menuitem", { name: label }).locator("visible=true").first(), { long: false });
  };
  await item("more-edit", "Править чертёж", "view-more-edit");
  await item("more-client", "Открыть клиента", "view-open-who");
  await item("more-relink", "Привязать к другому", "view-more-relink");
  await item("more-unlink", "Отвязать (в черновики)", "view-more-unlink");
  await item("more-crew", "Документы бригады", "view-more-crew");
  await press("crew-doc", "строка документа бригады", vis("view-pdf-crew"), { long: false });
  await item("more-copy", "Дублировать", null);
  await item("more-delete", "Удалить замер", "view-more-delete");

  // ---- 4. вкладки
  await card(); await press("tab-overview", "вкладка «Обзор»", vis("view-sections-overview"));
  await card(); await press("overview-checks", "«Показать» (Проверка чертежа)", vis("view-checks-action"), { long: false });
  await card(); await press("overview-fold", "«Чертёж ⌄» (развернуть)", vis("view-drawing-fold"));
  await card(); await press("overview-house", "строка «Gutter · 5″» (Что на доме)", vis("view-house-gutter-0"));
  await card(); await press("tab-photos", "вкладка «Фото»", vis("view-sections-photos"));
  const thumb = p.locator('[data-testid="view-photo-strip"] img').locator("visible=true").first();
  if (await thumb.count()) await press("photo-open", "снимок объекта", thumb, { long: false });
  await card("photos"); await press("photo-add", "плитка «+ Фото»", vis("photo-add"), { long: false });
  await card(); await press("tab-history", "вкладка «История»", vis("view-sections-history"));
  await card(); await press("tab-estimates", "вкладка «Сметы»", vis("view-sections-estimates"));

  // ---- 5. «Прикреплено к смете» и «Сметы по замеру»
  await card("estimates"); const row = await press("att-estimate", "строка «Смета EST-0007»", vis("view-doc-estimate"));
  if (row) {
    await press("est-fold", "«⌄» у названия сметы", vis("estimate-head-toggle"), { long: false });
    await press("est-fold-drawing", "«Сведения» → «Чертёж»", vis("related-module-gutters-drawing"), { long: false });
  }
  await card("estimates"); await press("att-drawing", "строка «Чертёж» (значок карандаша)", vis("view-pdf-client"), { long: false });
  if (await p.getByTestId("doc-view-mode").locator("visible=true").count()) await press("doc-zoom", "«Увеличить» в просмотре чертежа", vis("doc-view-mode"), { long: false });
  else steps.push({ n: null, file: null, kind: "нет", label: "«Увеличить»", note: "кнопки нет: лист помещается в ширину окна" });
  await p.evaluate(() => {
    window.__prints = 0;
    window.print = () => void window.__prints++;
    for (const f of document.querySelectorAll("iframe")) if (f.contentWindow) f.contentWindow.print = window.print;
  });
  const pr = await press("doc-print", "«Печать» в просмотре чертежа", vis("doc-view-print"), { long: false });
  if (pr) pr.prints = await p.evaluate(() => window.__prints);
  if (pr) steps[steps.length - 1].to.prints = pr.prints;
  await press("doc-close", "«×» просмотра чертежа", vis("doc-view-close"), { long: false });
  await card("estimates"); await press("att-order", "строка «Заказ материалов»", vis("view-pdf-shop-order"), { long: false });
  await card("estimates"); await press("est-fold-tab", "«Чертёж ⌄» на вкладке «Сметы»", vis("view-drawing-fold"));
  await card("estimates"); await press("est-list-card", "карточка в «Сметы по замеру»", p.locator('[data-testid="view-estimates"] [data-testid="list-card"]').locator("visible=true").first(), { long: false });

  fs.writeFileSync(path.join(OUT, "data.json"), JSON.stringify({ steps, errors }, null, 1));
  await ctx.close();
  console.log(`✓ ${name}: ${n} кадров`);
}

(async () => {
  const srv = await serveDist(path.join(ROOT, "apps/mobile/dist"));
  const browser = await chromium.launch();
  const names = process.argv.slice(2);
  try {
    for (const v of names.length ? names : Object.keys(VARIANTS)) await run(browser, srv.base, v);
  } finally {
    await browser.close();
    srv.close();
  }
})().catch((e) => { console.error(String(e.message || e).split("\n").slice(0, 8).join("\n")); process.exit(1); });
