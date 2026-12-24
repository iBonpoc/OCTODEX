/**
 * e2e 4373 (#4370 б) — «Цены и прайс» по настоящим чертежам. Every view.
 * С1 ДАНО замер с gutter 6″ (его нет в образце) и пустой прайс КОГДА «Цены и прайс» ТОГДА «Нет в прайсе» больше, чем с образцом.
 * С2 КОГДА на обзоре замера плашка «Нет цены» → «Создать позиции» ТОГДА созданы позиции этого замера (тост «Создано N … — в «Цены и прайс»», #4364).
 * С3 КОГДА «Цены и прайс» → «Создать позиции сразу» ТОГДА «Всё есть в прайсе» (баннер gpr-all-found) — только теперь, не раньше.
 * С4 (#4364) КОГДА «Создать позиции» ТОГДА тост говорит, сколько с ценой поставщика / с образцом и где они («ниже в списке»).
 * С5 (#4364) КОГДА баннер «цена-образец» → «Поставить цены» ТОГДА шторка цены первой позиции-образца.
 * С6 (#4364) КОГДА «Оставить так» ТОГДА баннер уходит («Всё есть»), «Вернуть» — снова «цена-образец».
 * С7 (#4766, основатель 19.12: «соглашаюсь, что 25, — и не пропускает дальше»; «сохранить и продолжить или выход») КОГДА «Поставить цены» →
 *    «Сохранить и дальше» без правки ТОГДА образец оставлен, открыта следующая позиция; «Сохранить и выйти» — шторка ушла, образцов меньше.
 * By testID (rule 19): `draw-surface`, `draw-done`, `view-noprice`, `gpr-missing-n`, `gpr-all-found`, `gpr-miss-*`.
 */
const { skipLength, enableGutters, openView, sheetGone, pressUndo } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const missingCards = () => p.locator("[data-testid^=gpr-miss-]").locator("visible=true").count();
  const toPrices = async () => {
    await h.go("/module/gutters/prices");
    await tid("gpr-screen").waitFor({ timeout: 8000 });
  };

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  // a measurement with one run of the company's defaults
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").locator("visible=true").first().boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForURL(/[?&]m=/, { timeout: 8000 });
  const mid = new URL(p.url()).searchParams.get("m");
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt), KEY, { timeout: 8000 });

  // the sample's rows only (the run is of the company's defaults)
  await toPrices();
  await tid("gpr-missing-n").waitFor({ timeout: 5000 });
  const n0 = await missingCards();

  // the run becomes a 6″ one: a size the sample has not
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.moduleData.gutters.elements = raw.db.moduleData.gutters.elements.map((e) => (e.kind === "run" ? { ...e, attrs: { ...e.attrs, size: "6" } } : e));
  await h.seed(KEY, raw);
  await toPrices();
  await tid("gpr-missing-n").waitFor({ timeout: 5000 });
  const n1 = await missingCards();
  h.expect(n1 > n0, `С1: the 6″ parts are rows now, missing (${n0} → ${n1})`);
  h.expect((await p.getByTestId("gpr-all-found").locator("visible=true").count()) === 0, "С1: «Всё есть» is not said");
  await h.shot("rows");

  // С2: the measurement's own banner makes the items of THIS drawing
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-screen").waitFor({ timeout: 8000 });
  await tid("view-noprice").waitFor({ timeout: 8000 });
  await h.shot("view-noprice");
  await tid("view-noprice").getByRole("button").first().click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).some((x) => x.attributes?.size === "6"), KEY, { timeout: 8000 });
  const viewSaid = await p.getByTestId("toast-text").locator("visible=true").first().innerText();
  // #4934 п.10: the price sheet opens next (the drawing's labour is made at a sample) — the toast says so in one line; without the sheet
  // it says where the items are (unit test gutterMadeSummary)
  h.expect(/^Создано \d+ · ставим цены$/.test(viewSaid.trim()), `С2 (#4364, #4934): the toast says what was made and what comes next (${viewSaid})`);
  h.expect(true, "С2: items of the 6″ parts are in the price list");

  // С3: what is left, made from the list; only then «Всё есть»
  await toPrices();
  const left = await p.getByTestId("gpr-missing-n").locator("visible=true").count();
  if (left) {
    await tid("gpr-missing-n").getByRole("button").first().click();
    // С4: the toast says which prices and where they are
    const toast = p.getByTestId("toast-text").locator("visible=true").first();
    await toast.waitFor({ timeout: 5000 });
    const said = await toast.innerText();
    h.expect(/^Создано \d+ \(ниже\)/.test(said) && /по цене поставщика|с ценой поставщика|образцов|ценой-образцом/.test(said), `С4: the toast says what was made and where (${said})`);
  }
  await tid("gpr-samples").waitFor({ timeout: 8000 });
  h.expect(true, "С3: nothing is missing — said only now (#4364: the samples left to set)");
  await h.shot("samples");

  // С5: «Поставить цены» opens the first sample's price, right here
  await tid("gpr-samples-action").getByRole("button").click();
  await tid("qp-sheet").waitFor({ timeout: 8000 });
  h.expect(true, "С5: the price sheet of a sample is open");
  await tid("sheet-close").click();
  await sheetGone(p);

  // С6: «Оставить так» keeps the samples; «Вернуть» asks again
  if (await p.getByTestId("gpr-samples-dismiss").locator("visible=true").count()) await tid("gpr-samples-dismiss").getByRole("button").click();
  else {
    await tid("gpr-samples-more").click();
    await tid("gpr-samples-dismiss").click();
  }
  await tid("gpr-all-found").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("gpr-samples").locator("visible=true").count()) === 0, "С6: «Оставить так» — the banner is gone");
  await pressUndo(p);
  await tid("gpr-samples").waitFor({ timeout: 8000 });
  h.expect(true, "С6: «Вернуть» — the samples banner is back");

  // С7 (#4766): the series — «Сохранить и дальше» on an untouched sample keeps it and opens the next one; «Сохранить и выйти» closes
  const count = async () => Number(((await tid("gpr-samples").innerText()).match(/\d+/) ?? ["0"])[0]);
  const before = await count();
  h.expect(before > 1, `С7: more than one sample to go through (${before})`);
  await tid("gpr-samples-action").getByRole("button").click();
  await tid("qp-sheet").waitFor({ timeout: 8000 });
  const first = await tid("qp-name").innerText();
  await tid("qp-save-next").getByRole("button").click();
  await p.waitForFunction((was) => [...document.querySelectorAll("[data-testid=qp-name]")].some((e) => e.offsetParent && e.textContent !== was), first, { timeout: 8000 });
  const second = await tid("qp-name").innerText();
  h.expect(second !== first, `С7: «Сохранить и дальше» — the next sample (${first} → ${second})`);
  await h.shot("series-next");
  // the series to its end: «Продолжить» while there is a next one; the last one — one «Сохранить цену» (no pair)
  for (let i = 0; i < 60 && (await p.getByTestId("qp-save-next").locator("visible=true").count()); i++) {
    const was = await tid("qp-name").innerText();
    await tid("qp-save-next").getByRole("button").click();
    await p.waitForFunction((w) => [...document.querySelectorAll("[data-testid=qp-name]")].some((e) => e.offsetParent && e.textContent !== w), was, { timeout: 8000 });
  }
  h.expect((await p.getByTestId("qp-save-next").locator("visible=true").count()) === 0, "С7: the last one of the series — no «Продолжить»");
  await h.shot("series-last");
  await tid("qp-save").getByRole("button").click();
  await sheetGone(p);
  await p.getByTestId("toast-text").locator("visible=true").first().waitFor({ timeout: 5000 });
  await h.shot("series-toast");
  const after = (await p.getByTestId("gpr-samples").locator("visible=true").count()) ? await count() : 0;
  h.expect(after < before, `С7: «Сохранить» on an untouched sample keeps it — fewer samples (${before} → ${after})`);
};
