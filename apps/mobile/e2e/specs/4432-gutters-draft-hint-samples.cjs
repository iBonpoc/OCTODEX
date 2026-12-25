/**
 * e2e 4432 (#4364 PR-В) — черновик замера говорит, как сделать смету; образцы цен этого чертежа — на обзоре. Every view.
 * С1 ДАНО черновик без клиента КОГДА обзор ТОГДА «Сейчас»: «Чтобы сделать смету, выберите клиента» и «Выбрать клиента»;
 *    КОГДА «Выбрать клиента» ТОГДА окно привязки сразу на «Клиенты» («＋ Новый клиент» виден).
 * С2 ДАНО на обзоре «Без цены в смете» КОГДА двойное нажатие «Проверить цены» ТОГДА открыт один экран, ничего не создано (#5428).
 *    КОГДА всё создано ТОГДА на обзоре — «Проверьте N цен» этого чертежа.
 * С3 КОГДА «Проверить цены» ТОГДА тот же экран. С4 КОГДА «Сохранить» без правок ТОГДА баннер ушёл; «Вернуть» — вернул.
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

  // С2 (#5428): a double press of «Проверить цены» opens one screen and makes nothing
  await tid("view-noprice").waitFor({ timeout: 8000 });
  const before = await p.evaluate((k) => (JSON.parse(localStorage.getItem(k)).db.catalog || []).length, KEY);
  const make = tid("view-noprice-action").getByRole("button");
  const box = await make.boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await tid("cp-save").waitFor({ timeout: 8000 });
  h.expect((await p.evaluate((k) => (JSON.parse(localStorage.getItem(k)).db.catalog || []).length, KEY)) === before, "С2: nothing is made before «Сохранить»");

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
  h.expect(/Проверьте \d+ цен/.test(said), `С2: the samples of this drawing are said (${said})`);
  h.expect((await tid("view-samples").getByRole("button").count()) === 1, "С3: one button, no «Оставить так»");
  await h.shot("samples");

  // С3: the same screen; С4: «Сохранить» untouched takes them, «Вернуть» asks again
  await tid("view-samples-action").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  await tid("cp-save").click();
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="view-samples"]')].some((e) => e.getClientRects().length), null, { timeout: 8000 });
  await pressUndo(p);
  await tid("view-samples").waitFor({ timeout: 8000 });
  h.expect(true, "С4: «Вернуть» — it is back");
};
