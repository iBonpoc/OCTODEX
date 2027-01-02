// Модуль Gutters: окна из списка «1 Gutters» + все окна и панели чертежа.
const path = require("node:path");
const E2E = path.resolve(__dirname, "../../../../apps/mobile/e2e");
const G = require(path.join(E2E, "gutters.cjs"));
const { undo } = require(path.join(E2E, "estimateLine.cjs"));
const { photoKit } = require(path.join(E2E, "photoKit.cjs"));
const KEY = "octo.db.v5";
const SRC = "modules/gutters";
const D = `${SRC}/draw/DrawScreen.tsx`;

const tid = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
const see = (h, id, t = 8000) => tid(h, id).waitFor({ timeout: t });
const btn = async (h, id) => {
  const e = tid(h, id);
  await e.waitFor({ timeout: 8000 });
  const b = e.getByRole("button");
  if (await b.count()) await b.first().click(); else await e.click();
};
const ready = async (h) => { await h.go("/module/gutters/draw?m=gm-demo-1"); await see(h, "draw-surface"); };
const editing = async (h) => { await ready(h); await G.editing(h.page); await G.pickTool(h.page, "line"); };
const who = async (h) => { await btn(h, "draw-who"); await h.page.getByRole("menu").first().waitFor(); };
const back = async (h) => h.page.getByTestId("sheet-panel").locator("visible=true").last().waitFor();

/** чертежи в памяти телефона: ставит замеры и элементы поверх демо */
const put = async (h, measurements, elements, edit) => {
  await h.go("/today");
  const st = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  const ids = new Set(measurements.map((m) => m.id));
  g.measurements = [...g.measurements.filter((x) => !ids.has(x.id)), ...measurements];
  g.elements = [...g.elements.filter((e) => !ids.has(e.measurementId)), ...elements];
  st.db.moduleData.gutters = g;
  if (edit) edit(st.db);
  await h.seed(KEY, st);
};
const M = (id, o = {}) => ({ id, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString(), ...o });
const run = (m, id, a, b, attrs = {}) => ({ id, measurementId: m, kind: "run", geom: { a, b }, attrs, confidence: "drawn" });
const dsp = (m, id, runId, atIn) => ({ id, measurementId: m, kind: "downspout", geom: { runId, atIn }, attrs: {}, confidence: "drawn" });

const drawStroke = async (h) => {
  const p = h.page;
  await G.pickTool(p, "line");
  const b = await tid(h, "draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.55 * i) / 12), y);
  await p.mouse.up();
};
const freshCanvas = async (h) => {
  await h.go("/module/gutters/draw");
  await see(h, "draw-ask");
  await btn(h, "draw-ask-later");
  await btn(h, "draw-ask-start");
  await h.page.getByTestId("draw-ask").waitFor({ state: "hidden" });
  await see(h, "draw-surface");
};
const center = async (loc) => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const svgAt = async (h, id) => center(h.page.locator(`[data-testid="draw-svg"] [id="${id}"]`).first());
const gutterSheet = async (h) => {
  await editing(h);
  const b = await h.page.locator('[data-testid="draw-svg"] [id="run-gr-demo-1"]').first().boundingBox();
  await doubleAt(h, [b.x + b.width * 0.4, b.y + b.height / 2]);
  await see(h, "attr-panel");
};
const dsSheet = async (h, more) => { await editing(h); await G.openDsMenu(h.page); await see(h, "attr-panel"); if (more) await G.dsMore(h.page).catch(() => {}); };
const doubleAt = async (h, [x, y], id) => {
  await G.pastDoubleTap(h.page);
  await h.page.mouse.click(x, y);
  await h.page.mouse.click(x, y);
};

const panel1280 = async (h) => {
  await h.page.setViewportSize({ width: 1280, height: 900 });
  await h.go("/module/gutters/list");
  await h.page.getByText("1420 Oak Grove", { exact: false }).locator("visible=true").first().click();
  await see(h, "view-who");
};
/** фото дома под чертёж: выбор файла → обрезка (в демо — нарисованная крыша из e2e) */
const photo = async (h, crop = true) => {
  await freshCanvas(h);
  const k = photoKit(h);
  await k.choose(() => tid(h, "draw-plan-start").getByRole("button").click());
  await see(h, "photo-crop-frame");
  if (crop) { await k.crop(); await see(h, "draw-ruler-aim"); }
  return k;
};
const prices = async (h, cut) => {
  await h.go("/company/modules/gutters");
  await G.enableGutters(h.page);
  if (cut) {
    const st = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    cut(st.db);
    await h.seed(KEY, st);
  }
  await h.go("/module/gutters/prices");
  await see(h, "gpr-screen");
};
const setPage = async (h, part) => G.openSetPage(h, part);
const newStart = async (h) => { await h.go("/module/gutters/new"); };

const menuList = async (h) => { await h.go("/module/gutters/list"); await h.page.waitForTimeout(500); };

// часы страницы стоят на полудне, а помощники e2e (двойное касание) считают время в node — на время сценария сверяем их
const synced = (run) => async (h) => {
  const real = Date.now;
  const off = (await h.page.evaluate(() => Date.now())) - real();
  Date.now = () => real() + off;
  try { await run(h); } finally { Date.now = real; }
};
const r = (name, title, kind, keys, run, extra = {}) => ({ name: `gutters-${name}`, title, kind, keys, run: synced(run), moduleDemo: "on", ...extra });

// списки и экраны модуля (list, view, start, prices, settings, settings-gutter/downspout/hangers) уже снимает раздел screens — здесь только окна
const SHOT = [
  // ——— чертёж: экран, панели, инструменты
  r("draw-ready-view", "Чертёж · готовый, «Смотреть»", "gutters", [`${D}:3192`], ready),
  r("draw-ready-edit", "Чертёж · готовый, инструмент «Gutter», подсказка и панель", "gutters", [`${D}:2891`], editing),
  r("draw-new-ask", "Чертёж · «Новый чертёж» (вопросы перед чертежом)", "sheet", [`${SRC}/draw/NewDrawingAsk.tsx:45`], async (h) => { await h.go("/module/gutters/draw"); await see(h, "draw-ask"); }),
  r("draw-new-empty", "Чертёж · новый, пустой холст (прицел)", "gutters", [`${D}:3375`], freshCanvas),
  r("draw-new-empty-pencil", "Чертёж · новый, пустой холст, карандаш и справка", "gutters", [`${SRC}/draw/EmptyHelp.tsx:23`], async (h) => { await freshCanvas(h); await G.pickTool(h.page, "line"); }),
  { name: "gutters-draw-plan-source", title: "Чертёж · «Обвести по фото»: камера или галерея", kind: "sheet", keys: [`${SRC}/draw/PlanSource.tsx:42`], skip: "только натив: в вебе hasCameraSource = false (draw/planPick.ts), «Обвести по фото» сразу открывает системный выбор файла, этот лист не показывается" },
  r("draw-fold-line", "Чертёж · развёрнутый набор инструмента «Gutter»", "gutters", ["ui/toolbar.tsx:237"], async (h) => { await editing(h); await G.pastDoubleTap(h.page); const [x, y] = await center(tid(h, "draw-tool-line")); await h.page.mouse.click(x, y); await see(h, "fold-head"); }),
  r("draw-fold-ds", "Чертёж · развёрнутый набор инструмента «Downspout»", "gutters", ["ui/toolbar.tsx:237"], async (h) => { await editing(h); await G.pickTool(h.page, "ds"); await G.pastDoubleTap(h.page); const [x, y] = await center(tid(h, "draw-tool-ds")); await h.page.mouse.click(x, y); await see(h, "fold-head"); }),
  r("draw-fold-story", "Чертёж · развёрнутый набор этажей", "gutters", ["ui/toolbar.tsx:237"], async (h) => { await editing(h); await G.pastDoubleTap(h.page); await btn(h, "draw-story"); await see(h, "toolbar-fold"); }),
  r("draw-new-gutters", "Чертёж · «Для новых gutter»", "sheet", [`${D}:1674`], async (h) => { await editing(h); await G.openToolWindow(h.page, "line"); }),
  r("draw-new-ds", "Чертёж · «Для новых downspout»", "sheet", [`${D}:1676`], async (h) => { await editing(h); await G.openToolWindow(h.page, "ds"); }),
  r("draw-length", "Чертёж · окно «Длина желоба» после черты", "center", [`${SRC}/draw/InputWindow.tsx:61`], async (h) => { await freshCanvas(h); await drawStroke(h); await see(h, "quick-length"); }),
  r("draw-length-unit", "Чертёж · окно длины, выбор единиц", "menu", [`${SRC}/draw/LengthBody.tsx:75`], async (h) => { await freshCanvas(h); await drawStroke(h); await see(h, "quick-length"); await btn(h, "quick-length-unit"); await h.page.getByRole("menu").first().waitFor(); }),
  r("draw-gutter-selected", "Чертёж · выбран gutter (панель итогов внизу)", "gutters", [`${D}:3415`], async (h) => { await editing(h); const [x, y] = await svgAt(h, "run-gr-demo-1"); await h.page.mouse.click(x, y); await see(h, "draw-selected"); }),
  r("draw-gutter-sheet", "Чертёж · окно выбранного gutter", "sheet", [`${D}:3604`], gutterSheet),
  r("draw-gutter-kind", "Чертёж · окно gutter → «Вид gutter»", "sheet", [`${SRC}/draw/AttrPanel.tsx:475`], async (h) => { await gutterSheet(h); await G.kindFor(h.page, "attr-profile"); await see(h, "attr-kind-page"); }),
  r("draw-gutter-color", "Чертёж · окно gutter → выбор цвета", "selector", [`${SRC}/draw/AttrPanel.tsx:204`], async (h) => {
    await gutterSheet(h);
    if (!(await h.page.getByTestId("attr-color-button").locator("visible=true").count())) await G.openAttrMore(h.page);
    await btn(h, "attr-color-button");
    await h.page.waitForTimeout(600);
  }),
  r("draw-gutter-unsaved", "Чертёж · окно gutter, закрытие с правками: «Сохранить изменения?»", "confirm", [`${D}:1510`], async (h) => {
    await gutterSheet(h);
    await G.pickAttr(h.page, "attr-story", "2").catch(async () => { await G.openAttrMore(h.page); await G.pickAttr(h.page, "attr-story", "2"); });
    await h.page.getByTestId("sheet-panel").locator("visible=true").last().getByRole("button", { name: /Закрыть|Close/ }).first().click();
    await h.page.waitForTimeout(600);
  }),
  r("draw-gutter-help", "Чертёж · окно gutter → «?»", "help", [`${SRC}/draw/AttrPanel.tsx:87`], async (h) => { await gutterSheet(h); await h.page.getByTestId("sheet-panel").locator("visible=true").last().getByRole("button", { name: /\?|Помощь|Справка|Подсказк/ }).first().click(); await h.page.waitForTimeout(600); }),
  r("draw-ds-sheet-more", "Чертёж · окно выбранного downspout", "sheet", [`${SRC}/draw/AttrPanel.tsx:529`], async (h) => dsSheet(h, true)),
  r("draw-ds-kind", "Чертёж · окно downspout → «Вид downspout»", "sheet", [`${SRC}/draw/AttrPanel.tsx:694`], async (h) => { await dsSheet(h, true); await G.kindFor(h.page, "attr-ds-kind"); await see(h, "attr-ds-kind-page"); }),
  r("draw-corner", "Чертёж · окно угла", "sheet", [`${D}:3781`], async (h) => { await editing(h); await doubleAt(h, await svgAt(h, "zone-c:gr-demo-1:gr-demo-2")); await back(h); }),
  r("draw-end", "Чертёж · окно торца gutter (end cap)", "sheet", [`${D}:3765`], async (h) => { await editing(h); await doubleAt(h, await svgAt(h, "zone-cap:gr-demo-1:0")); await back(h); }),
  r("draw-menu", "Чертёж · меню «⋯»", "menu", [`${D}:3753`], async (h) => { await editing(h); await who(h); }),
  r("draw-help", "Чертёж · «?» (как рисовать)", "help", [`${D}:3828`], async (h) => { await editing(h); await who(h); await btn(h, "draw-who-help"); await back(h); }),
  r("draw-layers", "Чертёж · «Слои»", "sheet", [`${D}:3809`], async (h) => { await editing(h); await who(h); await h.page.getByRole("menuitem", { name: /Слои/ }).click(); await see(h, "draw-layers"); }),
  r("draw-3d", "Чертёж · дом в 3D", "gutters", [`${D}:3248`], async (h) => { await ready(h); await G.toggle3(h.page); await see(h, "draw-3d-surface"); }),
  r("draw-ds-new", "Чертёж · окно только что поставленного downspout (короткое)", "sheet", [`${SRC}/draw/AttrPanel.tsx:541`], async (h) => {
    await editing(h);
    await G.pickTool(h.page, "ds");
    const b = await h.page.locator('[data-testid="draw-svg"] [id="run-gr-demo-1"]').first().boundingBox();
    await G.pastDoubleTap(h.page);
    await h.page.mouse.click(b.x + b.width * 0.4, b.y + b.height / 2);
    await see(h, "attr-ds-more");
  }),
  r("draw-photos", "Чертёж · «Фото объекта»", "sheet", [`${D}:3829`], async (h) => { await editing(h); await who(h); await btn(h, "draw-who-photos"); await back(h); }),
  r("draw-photo-crop", "Чертёж по фото · обрезка снимка", "gutters", [`${SRC}/draw/PlanSource.tsx:52`], async (h) => { await photo(h, false); }),
  r("draw-photo-aim", "Чертёж по фото · линейка: прицел на фото", "gutters", [`${SRC}/draw/RulerAim.tsx:15`], async (h) => { await photo(h); }),
  r("draw-photo-length", "Чертёж по фото · окно длины по линейке", "center", [`${SRC}/draw/usePlanRuler.tsx:269`], async (h) => { const k = await photo(h); await k.rule([50, 200], [190, 200]); await see(h, "quick-length"); }),
  r("draw-photo-dim", "Чертёж по фото · «Фото под чертежом»", "gutters", [`${SRC}/draw/PhotoDim.tsx:17`], async (h) => { const k = await photo(h); await k.rule([50, 200], [190, 200]); await k.enter("40"); await G.photoPlate(h.page); }),
  r("draw-checks", "Чертёж · «Проверка чертежа»", "sheet", [`${SRC}/draw/ChecksSheet.tsx:120`], async (h) => {
    await put(h, [M("shot-ck")], [run("shot-ck", "ck-r1", [0, 0], [360, 0]), run("shot-ck", "ck-r2", [0, 240], [360, 240]), dsp("shot-ck", "ck-d1", "ck-r1", 0)]);
    await h.go("/module/gutters/draw?m=shot-ck");
    await btn(h, "draw-checks");
    await see(h, "draw-checks-sheet");
  }),
  r("draw-same", "Чертёж · «Сделать одинаковыми» (разные виды gutter)", "sheet", [`${SRC}/draw/SameSheet.tsx:34`], async (h) => {
    const m = "shot-same";
    const a = (s) => ({ profile: "k", size: s });
    await put(h, [M(m)], [run(m, "s-r1", [0, 0], [360, 0], a("5")), run(m, "s-r2", [0, 240], [360, 240], a("5")), run(m, "s-r3", [0, 480], [360, 480], a("6")), dsp(m, "s-d1", "s-r1", 0), dsp(m, "s-d2", "s-r2", 0), dsp(m, "s-d3", "s-r3", 0)]);
    await h.go(`/module/gutters/draw?m=${m}`);
    await btn(h, "draw-checks");
    await see(h, "draw-checks-sheet");
    await h.page.locator('[data-testid^="draw-check-mixed_gutter"]').locator("visible=true").first().click({ position: { x: 40, y: 12 } });
    await see(h, "draw-same-sheet");
  }),
  r("draw-open", "Чертёж · «Не выбрано» (решить вид и цвет)", "sheet", [`${SRC}/draw/OpenChoicesSheet.tsx:39`], async (h) => {
    await freshCanvas(h);
    await drawStroke(h);
    await G.skipLength(h.page);
    await see(h, "draw-open");
    await h.page.getByTestId("draw-open").locator("visible=true").first().getByRole("button", { name: /Выбрать/ }).click();
    await back(h);
  }),
  r("draw-link", "Чертёж · «Привязать замер» (выбор лида)", "sheet", [`${SRC}/draw/LinkSheet.tsx:150`], async (h) => {
    const m = "shot-link";
    await put(h, [M(m)], [run(m, "l-r1", [0, 0], [360, 0])]);
    await h.go(`/module/gutters/draw?m=${m}`);
    await btn(h, "draw-to-lead");
    await back(h);
  }),
  r("draw-link-address", "Чертёж · привязка: «Адрес клиента»", "sheet", [`${SRC}/draw/LinkSheet.tsx:164`], async (h) => {
    const m = "shot-link2";
    await put(h, [M(m)], [run(m, "l2-r1", [0, 0], [360, 0])]);
    await h.go(`/module/gutters/draw?m=${m}`);
    await btn(h, "draw-to-lead");
    await back(h);
    const tab = h.page.getByRole("tab", { name: /Клиент/ }).locator("visible=true");
    if (await tab.count()) await tab.first().click();
    const row = h.page.locator('[data-testid="link-client-c1"]').locator("visible=true").first();
    await row.waitFor();
    await row.getByRole("button").first().click();
    await h.page.locator('[data-testid^="link-place-"]').locator("visible=true").first().waitFor();
  }),
  r("draw-delete", "Замер · «Удалить замер?» (есть смета)", "sheet", [`${SRC}/view/DeleteMeasurementSheet.tsx:27`], async (h) => {
    await h.go("/today");
    const db = await h.db();
    const lead = G.freeLead(db);
    const m = "shot-del";
    await put(h, [M(m, { leadId: lead.id, propertyId: lead.propertyId })], [run(m, "x-r1", [0, 0], [360, 0]), dsp(m, "x-d1", "x-r1", 0)], (d) => {
      const e = d.estimates.find((x) => x.status === "draft") || d.estimates[0];
      const copy = JSON.parse(JSON.stringify(e));
      Object.assign(copy, { id: "shot-est", status: "draft", leadId: lead.id, propertyId: lead.propertyId });
      const line = copy.doc.options[0].lines[0];
      line.source = { module: "gutters", measurementId: m, key: "gutter" };
      d.estimates.push(copy);
    });
    await h.go(`/module/gutters/view?m=${m}`);
    await btn(h, "view-more");
    await h.page.getByTestId("view-more-delete").click();
    await see(h, "m-delete-ask");
  }),
  // ——— замеры: список, старт, просмотр
  r("list-menu", "Замеры · меню «⋯»", "menu", [`${SRC}/list/MeasurementsScreen.tsx:235`], async (h) => {
    await menuList(h);
    await h.page.getByRole("button", { name: /Ещё|Меню|More/ }).locator("visible=true").first().click();
    await h.page.getByRole("menu").first().waitFor();
  }),
  r("view-menu", "Замер · меню «⋯»", "menu", [`${SRC}/view/MeasurementObject.tsx:88`], async (h) => { await h.go("/module/gutters/view?m=gm-demo-1"); await btn(h, "view-more"); await h.page.getByRole("menu").first().waitFor(); }),
  r("view-who-menu", "Замеры, панель 1280 (на телефоне этого меню нет) · меню клиента", "menu", [`${SRC}/view/CardHead.tsx:222`], async (h) => { await panel1280(h); await btn(h, "view-who").catch(async () => tid(h, "view-who").click()); await h.page.getByRole("menu").first().waitFor(); }, { tall: false }),
  r("view-panel-menu", "Замеры, панель 1280 (на телефоне этой шапки нет) · меню «⋯» карточки", "menu", [`${SRC}/view/CardHead.tsx:232`], async (h) => { await panel1280(h); await btn(h, "view-more"); await h.page.getByRole("menu").first().waitFor(); }, { tall: false }),
  r("view-crew-docs", "Замер · «Документы бригады»", "sheet", [`${SRC}/view/ViewScreen.tsx:747`], async (h) => {
    await h.go("/module/gutters/view?m=gm-demo-1");
    await btn(h, "view-more");
    await h.page.getByRole("menuitem", { name: "Документы бригады" }).click();
    await see(h, "view-crew-docs");
  }),
  r("new-who", "«＋ Новый замер» · «Для кого замер?»", "sheet", [`${SRC}/list/NewScreen.tsx:103`], async (h) => { await newStart(h); await back(h); }),
  r("new-address", "Новый замер · «По какому адресу?»", "sheet", [`${SRC}/list/NewScreen.tsx:109`], async (h) => {
    await h.go("/today");
    const db = await h.db();
    // клиент с двумя адресами
    const c = db.customers.find((x) => db.properties.filter((q) => q.customerId === x.id).length > 1) || db.customers[0];
    if (db.properties.filter((q) => q.customerId === c.id).length < 2) {
      const st = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
      const first = st.db.properties.find((q) => q.customerId === c.id);
      st.db.properties.push({ ...first, id: "shot-p2", address: "18 Maple Ct" });
      await h.seed(KEY, st);
    }
    await newStart(h);
    await back(h);
    await h.page.getByText(c.name, { exact: false }).locator("visible=true").last().click();
    await h.page.waitForTimeout(900);
  }),
  // ——— цены
  r("prices-bind", "Цены Gutters · «Нет позиции»: выбрать из каталога", "sheet", [`${SRC}/prices/PricesScreen.tsx:305`], async (h) => {
    await prices(h, (db) => { db.catalog = db.catalog.filter((x) => !(x.attributes && x.attributes.part === "gutter")); db.catalog.push({ id: "shot-cat", kind: "material", name: "Gutter 5″ (прайс поставщика)", unit: "ft", priceCents: 850, attributes: {}, updatedAt: new Date().toISOString() }); });
    const row = h.page.locator('[data-testid^="gpr-miss-gutter"]').locator("visible=true").first();
    await row.click();
    await see(h, "gpr-bind");
  }),
  r("prices-supplier-pick", "Цены Gutters · выбор поставщика группы", "selector", [`${SRC}/prices/SupplierGroups.tsx:127`], async (h) => {
    await prices(h);
    await btn(h, "gpr-sup-gutter");
    await h.page.locator('[data-testid^="sup-pick-"]').first().waitFor();
  }),
  r("prices-supplier-ask", "Цены Gutters · вопрос о позициях со своим поставщиком", "sheet", [`${SRC}/prices/SupplierGroups.tsx:161`], async (h) => {
    await prices(h);
    const pick = async (id) => { await btn(h, "gpr-sup-gutter"); await h.page.getByTestId(`sup-pick-${id}`).locator("visible=true").first().click(); await h.page.locator('[data-testid^="sup-pick-"]').first().waitFor({ state: "hidden" }); };
    await pick("sup-sw");
    await h.page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter").every((x) => x.supplierId === "sup-sw"), KEY);
    const st = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const it = st.db.catalog.find((x) => x.attributes && x.attributes.part === "gutter");
    Object.assign(it, { supplierId: "sup-hd", vendor: "Home Depot" });
    await h.seed(KEY, st);
    await h.go("/module/gutters/prices");
    await see(h, "gpr-sup");
    await btn(h, "gpr-sup-gutter");
    await h.page.getByTestId("sup-pick-sup-abc").locator("visible=true").first().click();
    await see(h, "gpr-sup-ask");
  }),
  r("prices-transition", "Цены Gutters · «Одна цена на все цвета»", "sheet", [`${SRC}/prices/TransitionSheet.tsx:55`], async (h) => {
    await prices(h, (db) => {
      const base = db.catalog.find((x) => x.attributes && x.attributes.part === "gutter" && x.attributes.color);
      const attr = base ? base.attributes : { part: "gutter", profile: "k", size: "5", metal: "alum", gauge: "027", color: "white" };
      db.catalog = db.catalog.filter((x) => !(x.attributes && x.attributes.part === "gutter"));
      const mk = (id, color, c, sku, at) => ({ id, kind: "material", name: `Gutter ${color}`, unit: "ft", priceCents: c, attributes: { ...attr, color, priceGroup: undefined }, supplierSku: sku, updatedAt: at });
      db.catalog.push(mk("shot-w", "white", 800, "W-1", "2026-11-12T10:00:00.000Z"), mk("shot-b", "brown", 900, "B-1", "2026-11-10T10:00:00.000Z"));
    });
    if (await h.page.getByTestId("gpr-missing-n").locator("visible=true").count()) await btn(h, "gpr-missing-n-action");
    await btn(h, "gpr-pg-action");
    await see(h, "gpr-pg-sheet");
  }),
  // ——— настройки модуля
  r("module-page", "Компания · страница модуля Gutters", "screen", ["app/company/modules/[key].tsx:23"], async (h) => { await h.go("/company/modules/gutters"); await see(h, "module-gutters-status"); }),
  ...["measure", "estimate", "more"].map((p) =>
    r(`settings-${p}`, `Настройки Gutters · страница «${p}»`, "screen", [`${SRC}/settings/${{ measure: "MeasurePage.tsx:16", estimate: "EstimatePage.tsx:12", more: "MorePage.tsx:18" }[p]}`], async (h) => setPage(h, p))),
  r("set-shapes", "Настройки Gutters · «Виды и размеры»", "sheet", [`${SRC}/settings/useGutterSettings.tsx:202`], async (h) => { await setPage(h, "gutter"); await h.page.getByText("Формы и размеры", { exact: false }).locator("visible=true").first().click(); await see(h, "gset-shapes-sheet"); }),
  r("set-metals", "Настройки Gutters · «Металлы и толщины»", "sheet", [`${SRC}/settings/GutterPage.tsx:64`], async (h) => { await setPage(h, "gutter"); await h.page.getByText(/Металл/).locator("visible=true").first().click(); await see(h, "gset-metals-sheet"); }),
  r("set-ds", "Настройки Gutters · «Размеры, виды, что внизу»", "sheet", [`${SRC}/settings/DownspoutPage.tsx:70`], async (h) => { await setPage(h, "downspout"); await h.page.getByText("Размеры, виды, что внизу").locator("visible=true").first().click(); await see(h, "gset-ds-sheet"); }),
  r("set-hanger", "Настройки Gutters · крепёж: окно вида", "sheet", [`${SRC}/settings/HangersPage.tsx:62`], async (h) => { await setPage(h, "hangers"); await h.page.locator('[data-testid^="gset-hanger-"]').locator("visible=true").first().click(); await see(h, "gset-hanger-sheet"); }),
  r("set-hanger-kits", "Настройки Gutters · крепёж: какие предлагать", "sheet", [`${SRC}/settings/HangersPage.tsx:90`], async (h) => { await setPage(h, "hangers"); await h.page.locator('[data-testid$="-which"]').locator("visible=true").first().click(); await h.page.locator('[data-testid$="-sheet"][data-testid^="gset-hangers-"]').locator("visible=true").first().waitFor(); }),
  r("set-joints", "Настройки Gutters · «Стыки»", "sheet", [`${SRC}/settings/MorePage.tsx:71`], async (h) => { await setPage(h, "more"); await btn(h, "gset-joints").catch(async () => tid(h, "gset-joints").click()); await see(h, "gset-joints-sheet"); }),
  r("set-select", "Настройки Gutters · выбор значения (угол)", "selector", [`${SRC}/settings/MorePage.tsx:27`], async (h) => { await setPage(h, "more"); await btn(h, "gset-rule-corner-button"); await h.page.waitForTimeout(500); }),
];

// в этих строках нет окна — ложная находка разбора списка
const FALSE_ROWS = [
  [2914, "комментарий про подсказку «Дальше: водостоки»"],
  [2930, "комментарий и расчёт деталей чертежа"],
  [3074, "комментарий к функции «Оставить так»"],
  [3090, "комментарий внутри расстановки downspout"],
  [3117, "расчёт точки на холсте"],
  [3136, "условие показа круглых кнопок на холсте"],
  [3138, "расчёт отступа снизу"],
];
module.exports = [
  ...SHOT,
  ...FALSE_ROWS.map(([l, what]) => ({ name: `gutters-norow-${l}`, title: `Чертёж · строка ${l}`, kind: "state", keys: [`${D}:${l}`], skip: `в строке ${l} DrawScreen.tsx нет окна: ${what}` })),
];
