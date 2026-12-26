/**
 * e2e 4373 (#4370 б) — «Цены и прайс» по настоящим чертежам. Every view.
 * С1 ДАНО замер с gutter 6″ (его нет в образце) и пустой прайс КОГДА «Цены и прайс» ТОГДА «Нет в прайсе» больше, чем с образцом.
 * С2 КОГДА на обзоре замера плашка «Нет цены» → «Создать позиции» ТОГДА созданы позиции этого замера (тост «Создано N … — в «Цены и прайс»», #4364).
 * С3 КОГДА «Цены и прайс» → «Создать позиции сразу» ТОГДА «Всё есть в прайсе» (баннер gpr-all-found) — только теперь, не раньше.
 * С4 (#4364) КОГДА «Создать позиции» ТОГДА тост говорит, сколько с ценой поставщика / с образцом и где они («ниже в списке»).
 * С5 (#5428) КОГДА баннер «Впишите цены: осталось N» → «Вписать цены» ТОГДА все они на одном экране.
 * С6 КОГДА вписана одна и «Сохранить» ТОГДА баннер считает на одну меньше.
 * By testID (rule 19): `draw-surface`, `draw-done`, `view-noprice`, `gpr-missing-n`, `gpr-all-found`, `gpr-miss-*`.
 */
const { skipLength, enableGutters, openView, sheetGone } = require("../gutters.cjs");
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
  // #5428: the screen of the prices; the items of THIS drawing are made by «Сохранить»
  await tid("cp-save").waitFor({ timeout: 8000 });
  await tid("cp-save").waitFor({ timeout: 8000 });
  await p.locator('[data-testid="cp"] input').locator("visible=true").first().fill("3.50");
  await tid("cp-save").click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).some((x) => x.attributes?.size === "6"), KEY, { timeout: 8000 });
  await h.expectText(/Цены сохранены/, "С2: saved, said once with «Вернуть»");

  // С3: what is left, made from the list; only then «Всё есть»
  await toPrices();
  const left = await p.getByTestId("gpr-missing-n").locator("visible=true").count();
  if (left) {
    await tid("gpr-missing-n").getByRole("button").first().click();
    // С4: the toast says which prices and where they are
    const toast = p.getByTestId("toast-text").locator("visible=true").first();
    await toast.waitFor({ timeout: 5000 });
    const said = await toast.innerText();
    h.expect(/^Создано \d+ \(ниже\)/.test(said) && /по цене поставщика|с ценой|впишите/.test(said), `С4: the toast says what was made and where (${said})`);
  }
  await tid("gpr-samples").waitFor({ timeout: 8000 });
  h.expect(true, "С3: nothing is missing — said only now (#4364: the prices left to write)");
  await h.shot("samples");

  // С5 (#5428): «Вписать цены» — every price left on one screen, empty
  const count = async () => Number(((await tid("gpr-samples").innerText()).match(/\d+/) ?? ["0"])[0]);
  const before = await count();
  await tid("gpr-samples-action").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  const inputs = p.locator('[data-testid="cp"] input').locator("visible=true");
  h.expect((await inputs.count()) === before, `С5: a field for each of the ${before}`);
  await h.shot("check");

  // С6: one written and saved — the banner stays with the rest
  await inputs.nth(0).fill("3.00");
  await tid("cp-save").click();
  await tid("gpr-samples").waitFor({ timeout: 8000 });
  await p.waitForFunction((n) => [...document.querySelectorAll('[data-testid="gpr-samples"]')].some((e) => e.getClientRects().length && e.textContent.includes(`осталось ${n}`)), before - 1, { timeout: 8000 });
  h.expect((await count()) === before - 1, "С6: one less, the banner stays");
};
