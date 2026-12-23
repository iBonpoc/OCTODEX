/**
 * e2e 4432 (#4364 PR-В) — черновик замера говорит, как сделать смету; образцы цен этого чертежа — на обзоре. Every view.
 * С1 ДАНО черновик без клиента КОГДА обзор ТОГДА «Сейчас»: «Чтобы сделать смету, выберите клиента» и «Выбрать клиента»;
 *    КОГДА «Выбрать клиента» ТОГДА окно привязки сразу на «Клиенты» («＋ Новый клиент» виден).
 * С2 ДАНО на обзоре «Без цены в смете» КОГДА двойное нажатие «Поставить цены (N)» ТОГДА позиции созданы один раз и открыто одно окно цены здесь же (#4791);
 *    КОГДА всё создано ТОГДА на обзоре — «У N позиций цена-образец» этого чертежа.
 * С3 КОГДА «Поставить цены» ТОГДА шторка цены позиции-образца здесь же.
 * С4 КОГДА «Оставить так» ТОГДА баннер образцов ушёл; «Вернуть» — вернулся.
 * By testID (rule 19): `draw-surface`, `view-now`, `view-action-link`, `link-sheet`, `link-client-new`, `view-noprice`, `view-samples`, `qp-sheet`.
 */
const { skipLength, enableGutters, sheetGone, pressUndo, pressWhenStill } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await tid("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForURL(/[?&]m=/, { timeout: 8000 });
  const mid = new URL(p.url()).searchParams.get("m");
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt), KEY, { timeout: 8000 });
  const view = async () => {
    await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
    await tid("view-screen").waitFor({ timeout: 8000 });
  };

  // С1: the step said by its goal; the sheet opens on the clients
  await view();
  await tid("view-now").waitFor({ timeout: 8000 });
  const now = await tid("view-now").innerText();
  h.expect(/Чтобы сделать смету, выберите клиента/.test(now), `С1: «Сейчас» says how to get the estimate (${now})`);
  await tid("view-now").getByRole("button", { name: "Выбрать клиента" }).waitFor({ timeout: 5000 });
  await pressWhenStill(tid("view-action-link"));
  await tid("link-sheet").waitFor({ timeout: 5000 });
  await tid("link-client-new").waitFor({ timeout: 5000 });
  h.expect(true, "С1: the sheet is on the clients — «＋ Новый клиент» is there");
  await h.shot("pick-client");
  await tid("sheet-close").click();
  await sheetGone(p);

  // С2: a double press of «Создать позиции» makes them and opens nothing under the finger (no price, no «Цены»)
  await tid("view-noprice").waitFor({ timeout: 8000 });
  const before = await p.evaluate((k) => (JSON.parse(localStorage.getItem(k)).db.catalog || []).length, KEY);
  const make = tid("view-noprice-action").getByRole("button");
  const box = await make.boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.waitForFunction(([k, n]) => (JSON.parse(localStorage.getItem(k)).db.catalog || []).length > n, [KEY, before], { timeout: 8000 });
  await tid("toast-text").waitFor({ timeout: 5000 });
  // #4791: the press makes the items AND opens their price sheet one by one right here — once: the second tap makes nothing twice and opens
  // no second sheet, never the price list
  await tid("qp-sheet").waitFor({ timeout: 15000 }); // #4925: it opens once the toast «Создано … · Вернуть» is gone (rule 5)
  h.expect(/\/module\/gutters\/view/.test(p.url()) && (await p.getByTestId("qp-sheet").locator("visible=true").count()) === 1, `С2: one price sheet over the review (${p.url()})`);
  const ids = await p.evaluate((k) => (JSON.parse(localStorage.getItem(k)).db.catalog || []).map((x) => x.id), KEY);
  h.expect(new Set(ids).size === ids.length, "С2: the double press made nothing twice");
  await pressEscUntilClosed(p, p.getByTestId("qp-sheet").locator("visible=true").first());
  await sheetGone(p);

  // what this drawing still lacks — from «Цены и прайс» (as e2e 4373); then the samples are the measurement's banner
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  if (await p.getByTestId("gpr-missing-n").locator("visible=true").count()) await tid("gpr-missing-n-action").getByRole("button").click();
  await tid("gpr-samples").waitFor({ timeout: 8000 });
  // the drawing's 5″ gutter took the supplier's price — as a company whose list has it not: a sample (the store's write lands first)
  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.catalog = raw.db.catalog.map((c) => (c.attributes && c.attributes.part === "gutter" ? { ...c, placeholder: true } : c));
  await h.seed(KEY, raw);
  await view();
  await tid("view-samples").waitFor({ timeout: 8000 });
  const said = await tid("view-samples").innerText();
  h.expect(/цена-образец/.test(said), `С2: the samples of this drawing are said (${said})`);
  await h.shot("samples");

  // С3: «Поставить цены» — the price sheet right here
  await tid("view-samples-action").getByRole("button").waitFor({ timeout: 5000 });
  await tid("view-samples-action").getByRole("button").click();
  await tid("qp-sheet").waitFor({ timeout: 8000 });
  h.expect(true, "С3: the price sheet of a sample is open on the measurement");
  await tid("sheet-close").click();
  await sheetGone(p);

  // С4: «Оставить так» keeps them; «Вернуть» asks again
  if (await p.getByTestId("view-samples-dismiss").locator("visible=true").count()) await tid("view-samples-dismiss").getByRole("button").click();
  else {
    await tid("view-samples-more").click();
    await tid("view-samples-dismiss").click();
  }
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="view-samples"]')].some((e) => e.getClientRects().length), null, { timeout: 8000 });
  h.expect(true, "С4: «Оставить так» — the banner is gone");
  await pressUndo(p);
  await tid("view-samples").waitFor({ timeout: 8000 });
  h.expect(true, "С4: «Вернуть» — it is back");
};
