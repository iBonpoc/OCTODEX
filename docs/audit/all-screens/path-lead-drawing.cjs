/**
 * Один путь целиком: лид → «Новый замер» / «Чертёж» → вкладки → смета из лида → позиция → «Чертёж для клиента» → «⌄».
 * Кадры «до нажатия» и «после» при настоящей высоте окна (не растягивается — видно, что прыгает) + измерения в px.
 * Сначала сборка: cd apps/mobile && npx expo export -p web
 *   node docs/audit/all-screens/path-lead-drawing.cjs [390-dark 390-light 820-dark]
 * Итог: path/<вариант>/NN-<шаг>.png и path/<вариант>/data.json (подписи, px, время, консоль).
 * Анимации не выключены (нужны, чтобы видеть прыжки). Данные — демо с включённым Gutters + дом, обведённый по фото.
 */
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "../../..");
const E2E = path.join(ROOT, "apps/mobile/e2e");
const { chromium } = require(path.join(ROOT, "node_modules/playwright"));
const { serveDist } = require(path.join(E2E, "serve.cjs"));
const { helpers } = require(path.join(E2E, "h.cjs"));
const D = require(path.join(E2E, "drawingPage.cjs"));
const { atMinute, dayKey } = require(path.join(E2E, "companyTime.cjs"));

const VARIANTS = { "390-dark": [390, 844, "dark"], "390-light": [390, 844, "light"], "820-dark": [820, 900, "dark"] };

async function run(browser, base, name) {
  const [width, height, theme] = VARIANTS[name];
  const OUT = path.join(__dirname, "path", name);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "en-US" });
  // часы — полдень, дальше идут сами (иначе анимации и таймеры стоят)
  await ctx.clock.install({ time: Date.parse(atMinute(dayKey(Date.now()), 12 * 60)) });
  await ctx.addInitScript((th) => {
    localStorage.setItem("octo.e2e.moduleDemo.v1", "on");
    if (localStorage.getItem("octo.lang.v1")) return;
    for (const [k, v] of [["lang", "ru"], ["role", "director"], ["theme", th]]) localStorage.setItem(`octo.${k}.v1`, JSON.stringify(v));
    localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "triage", "money", "jobs", "team", "catalog", "plan", "visits"]));
  }, theme);
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  const log = [];
  let stage = "подготовка";
  p.on("console", (m) => { if (["error", "warning"].includes(m.type())) log.push({ stage, type: m.type(), text: m.text().slice(0, 300) }); });
  p.on("pageerror", (e) => log.push({ stage, type: "pageerror", text: e.message.slice(0, 300) }));
  const h = helpers(p, base, OUT, "x");
  const data = { steps: [], px: [], times: {}, log };
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const wait = (ms) => p.waitForTimeout(ms);
  let n = 0;
  const shot = async (slug, pressed, caption) => {
    const file = `${String(++n).padStart(2, "0")}-${slug}.png`;
    await p.screenshot({ path: path.join(OUT, file) });
    data.steps.push({ n, file, pressed, caption });
  };
  /** прокручивает самый длинный видимый список (внутри окна, если открыто) на dy (или к концу) */
  const scroll = (dy) => p.evaluate((d) => {
    const modals = [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height > 0);
    const root = modals.length ? modals[modals.length - 1] : document.body;
    const all = [...root.querySelectorAll("*")].filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight - e.clientHeight > 4 && e.getBoundingClientRect().height > 100);
    const s = all.sort((a, b) => b.clientHeight - a.clientHeight)[0];
    if (s) s.scrollTop = d === null ? s.scrollHeight : d === 0 ? 0 : s.scrollTop + d;
    return s ? [Math.round(s.scrollTop), s.scrollHeight - s.clientHeight] : [0, 0];
  }, dy);

  // ---- данные: демо-замер → дом по фото у лида Linda Alvarez (LEA-0005) → смета из замера
  await h.go("/today");
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, D.KEY);
  const at = [[600, 500], [1400, 500], [1400, 1100], [600, 1100]];
  await D.seedHouse(h, { picture: await D.roof(p, 2000, 1600, at), ft: 100, at, ds: [[0, 0.1], [2, 0.1]] });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), D.KEY);
  Object.assign(st.db.moduleData.gutters.measurements.find((x) => x.id === D.MID), { propertyId: "p3", leadId: "l5" });
  await h.seed(D.KEY, st);
  const eid = await D.makeEstimate(h);
  await wait(1500);

  // ---- 1. список лидов → лид
  stage = "лид";
  await h.go("/leads");
  await wait(800);
  await shot("leads", "—", "Список лидов (до нажатия на лид)");
  await p.getByText("Linda Alvarez", { exact: false }).locator("visible=true").first().click();
  await vis("lead-screen").waitFor();
  await wait(1200);
  await shot("lead", "Карточка лида Linda Alvarez", "Лид открыт: Обзор");
  await scroll(null);
  await wait(500);
  await shot("lead-bottom", "прокрутка вниз", "Обзор лида, низ: «Чертёж» и «Новый замер»");

  // ---- 2. «Новый замер»
  await vis("module-gutters-measure-new").click();
  await wait(120);
  await shot("new-measure-opening", "«Новый замер»", "Через 0,1 с после нажатия");
  await vis("measure-places").waitFor();
  await wait(1200);
  await shot("new-measure", "«Новый замер»", "Окно «По какому адресу?»");
  await vis("sheet-close").click();
  await wait(1500);
  await shot("new-measure-closed", "крестик окна", "После закрытия окна");

  // ---- 3. «Чертёж»
  if (!(await p.getByTestId("module-gutters-measure").locator("visible=true").count())) { await h.go("/lead/l5"); await wait(800); }
  await scroll(null);
  await vis("module-gutters-measure").click();
  await vis("view-screen").waitFor();
  await wait(1500);
  await shot("drawing-view", "«Чертёж»", "Просмотр замера (куда ведёт «Чертёж»)");
  // вкладки самого замера: на каждой — что с кнопками «Чертёж»
  const bottom = async (slug, caption) => {
    const [top] = await scroll(null);
    if (top > 60) { await wait(500); await shot(slug, "прокрутка вниз", caption); await scroll(0); await wait(400); }
  };
  await bottom("drawing-view-bottom", "Замер, Обзор, низ");
  await vis("view-drawing-fold").click();
  await wait(1200);
  await shot("drawing-fold", "строка «Чертёж ⌄»", "Замер: раскрыт «Чертёж»");
  await bottom("drawing-fold-bottom", "Замер: раскрытый «Чертёж», низ");
  for (const [tab, title] of [["photos", "Фото"], ["estimates", "Сметы"], ["history", "История"]]) {
    await vis(`view-sections-${tab}`).click();
    await wait(1200);
    await shot(`drawing-${tab}`, `вкладка замера «${title}»`, `Замер, вкладка «${title}»`);
    await bottom(`drawing-${tab}-bottom`, `Замер, вкладка «${title}», низ`);
  }
  await h.go("/lead/l5");
  await vis("lead-screen").waitFor();
  await wait(1000);
  await scroll(0);
  await wait(400);
  await shot("lead-back", "возврат на лид", "Лид снова (до переключения вкладок)");

  // ---- 4. вкладки
  for (const [tab, title] of [["history", "История"], ["files", "Файлы"], ["estimates", "Сметы"]]) {
    await vis(`lead-screen-sections-${tab}`).click();
    await wait(1000);
    await shot(`tab-${tab}`, `вкладка «${title}»`, `Вкладка «${title}»`);
    const [top] = await scroll(null);
    if (top > 60) { await wait(400); await shot(`tab-${tab}-bottom`, "прокрутка вниз", `Вкладка «${title}», низ`); await scroll(0); await wait(400); }
  }

  // ---- 5. смета из лида: время открытия (5 раз; потом 5 раз с процессором ×4)
  stage = "открытие сметы из лида";
  const open = async () => {
    await p.evaluate(() => {
      window.__m = { long: [] };
      window.__obs?.disconnect();
      window.__obs = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__m.long.push(Math.round(e.duration))));
      window.__obs.observe({ entryTypes: ["longtask"] });
      const seen = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getBoundingClientRect().height > 0);
      addEventListener("pointerdown", () => {
        const t0 = performance.now();
        const tick = () => {
          if (!window.__m.screen && seen("estimate-screen")) window.__m.screen = Math.round(performance.now() - t0);
          if (seen("est-sheet") && seen("est-drawing-page")) window.__m.content = Math.round(performance.now() - t0);
          else if (performance.now() - t0 < 20000) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, { capture: true, once: true });
    });
    await vis(`lead-estimate-${eid}`).click();
  };
  const backToList = async () => { await p.goBack(); await vis(`lead-estimate-${eid}`).waitFor(); await wait(1000); };
  await shot("before-open", "— (до нажатия)", "Сметы лида: перед открытием сметы");
  const measure = async (key, frames) => {
    const out = [];
    for (let i = 0; i < 5; i++) {
      await open();
      if (frames && i === 0) { await wait(60); await shot("opening", `смета в списке`, "Сразу после нажатия (первое открытие)"); }
      await p.waitForFunction(() => window.__m.content !== undefined, null, { timeout: 25000 });
      out.push(await p.evaluate(() => window.__m));
      if (i < 4 || !frames) { await wait(700); await backToList(); }
    }
    data.times[key] = out;
  };
  await measure("cpu1", false);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await measure("cpu4", false);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  // отдельный проход ради кадра «во время открытия» (снимок мешает замеру)
  await open();
  await wait(60);
  await shot("opening", "смета EST-0006 в списке", "Через 0,06 с после нажатия на смету");
  await vis("est-drawing-page").waitFor();
  await wait(1500);
  await shot("estimate", "смета EST-0006 в списке", "Смета открыта");
  stage = "смета";
  await scroll(450);
  await wait(500);
  await shot("estimate-scrolled", "прокрутка вниз", "Смета: строки документа клиенту");

  // ---- 6. позиция → редактор
  const line = p.locator('[data-testid^="est-client-line-"]').locator("visible=true").first();
  await line.click();
  await wait(120);
  await shot("line-opening", "первая позиция сметы", "Через 0,1 с после нажатия на позицию");
  await vis("estimate-editor").waitFor();
  await wait(2000);
  await shot("line-editor", "первая позиция сметы", "Открылся редактор сметы");
  data.editorUrl = p.url().replace(base, "");
  await h.go(`/estimate/${eid}`);
  await vis("est-drawing-page").waitFor();
  await wait(1500);

  // ---- 7. «Чертёж для клиента»
  stage = "Чертёж для клиента";
  const box = async (id) => {
    const l = p.getByTestId(id).locator("visible=true").first();
    if (!(await l.count())) return null;
    const b = await l.boundingBox();
    return b && { y: Math.round(b.y), h: Math.round(b.height) };
  };
  const snap = async () => ({
    panel: await box("sheet-panel"), title: await box("sheet-title"), choice: await box("est-drawing-page-pick"), source: await box("est-drawing-source-google"),
    preview: await box("est-drawing-page-preview"), picture: await box("photo-page-drawing"), done: await box("est-drawing-page-done"),
    scroll: await p.evaluate(() => { const e = document.querySelector('[data-testid="sheet-scroll"]'); return e ? Math.round(e.scrollTop) : null; }),
  });
  /** после нажатия 1,5 с по кадрам браузера: какие значения принимали высота окна, верх переключателей и высота предпросмотра */
  const track = () => p.evaluate(() => {
    window.__tr = [];
    const t0 = performance.now();
    const get = (id) => { const e = [...document.querySelectorAll(`[data-testid="${id}"]`)].find((x) => x.getBoundingClientRect().height > 0); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.y), Math.round(b.height)]; };
    const tick = () => {
      window.__tr.push({ t: Math.round(performance.now() - t0), panel: get("sheet-panel"), choice: get("est-drawing-page-pick"), source: get("est-drawing-source-google"), preview: get("est-drawing-page-preview") });
      if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
    };
    tick();
  });
  const press = async (label, slug, caption, loc, mid) => {
    const before = await snap();
    await track();
    await loc.click();
    if (mid) { await wait(70); await shot(`${slug}-mid`, label, `${caption} — через 0,07 с`); }
    await wait(1800);
    const frames = await p.evaluate(() => window.__tr);
    const after = await snap();
    const seq = (f) => frames.map(f).filter((v, i, a) => i === 0 || v !== a[i - 1]);
    const trail = { panelH: seq((f) => f.panel?.[1] ?? null), choiceTop: seq((f) => f.choice?.[0] ?? null), sourceTop: seq((f) => f.source?.[0] ?? null), previewH: seq((f) => f.preview?.[1] ?? null) };
    data.px.push({ label, before, after, trail });
    await shot(slug, label, caption);
  };
  await scroll(0);
  await shot("row", "— (до нажатия)", "Смета: строка «Чертёж для клиента»");
  await vis("est-drawing-page").click();
  await wait(90);
  await shot("sheet-opening", "«Чертёж для клиента»", "Окно через 0,09 с");
  await vis("photo-page-cut").waitFor({ timeout: 10000 });
  await wait(1500);
  await shot("sheet-photo", "«Чертёж для клиента»", "Окно открыто: выбрано «На фото дома»");
  data.px.push({ label: "окно открыто («На фото дома»)", before: null, after: await snap() });
  const [t0] = await scroll(null);
  await wait(400);
  await shot("sheet-photo-bottom", "прокрутка окна вниз", "«На фото дома», низ окна");
  await scroll(0);
  await wait(400);
  data.scrollable = t0;
  const opt = (k) => vis(`est-drawing-page-pick-${k}`);
  await press("«Без чертежа»", "none", "Выбрано «Без чертежа»", opt("none"));
  await press("«Схема на белом»", "scheme", "Выбрано «Схема на белом»", opt("scheme"), true);
  await press("«На фото дома»", "photo", "Снова «На фото дома»", opt("photo"), true);
  const src = [vis("est-drawing-source-google"), vis("est-drawing-source-own")];
  data.sources = [await src[0].innerText(), await src[1].innerText()];
  await scroll(null);
  await wait(500);
  await shot("source-before", "прокрутка окна вниз", "«Откуда снимок» — до переключения");
  await press(`источник «${data.sources[1]}»`, "source-own", `Источник «${data.sources[1]}»`, src[1], true);
  await press(`источник «${data.sources[0]}»`, "source-google", `Источник «${data.sources[0]}»`, src[0], true);
  await scroll(0);
  await wait(300);
  await press("«Без чертежа» (из «На фото дома»)", "none-again", "Ещё раз «Без чертежа»", opt("none"), true);
  await vis("sheet-close").click();
  await wait(1000);
  await shot("sheet-close", "крестик окна", "После крестика (изменён выбор)");
  // если спросили «сохранить?» — выйти без сохранения
  const drop = p.getByRole("button", { name: /Не сохранять|Отменить изменения|Выйти без/ }).locator("visible=true");
  data.askedOnClose = (await drop.count()) > 0;
  if (data.askedOnClose) { await drop.first().click(); await wait(1000); }

  // ---- 8. «⌄» у названия сметы
  stage = "⌄ у названия";
  await h.go(`/estimate/${eid}`);
  await vis("est-drawing-page").waitFor();
  await wait(1200);
  await shot("before-fold", "— (до нажатия)", "Смета: перед «⌄» у названия");
  await vis("estimate-head-toggle").click();
  await vis("est-fold").waitFor();
  await wait(1200);
  await shot("fold", "«⌄» у названия", "Окно «Сведения»: связанное");
  let [top] = await scroll(null);
  if (top > 20) { await wait(500); await shot("fold-bottom", "прокрутка окна вниз", "«Сведения», низ"); }
  data.foldText = (await vis("est-fold").innerText()).replace(/\n+/g, " | ");

  fs.writeFileSync(path.join(OUT, "data.json"), JSON.stringify(data, null, 1));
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
