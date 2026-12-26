/**
 * e2e 452 — «?» (DS 1.18.0 Б7, founder 16.11, #1843, #1853). Every view.
 * - in the showcase («Окна»): «?» stands right after its words (its left edge close to the words' right edge, on their line);
 *   inside — what it is, then the way: «Изменить в настройках» opens the company's settings, «Открыть поставщиков» — suppliers;
 * - Gutters «Просмотр замера»: «Детали» and their «?» left the overview with «Подробно» (#4331, founder 13.12) — none is left there; the
 *   way to the prices (#2118) is the banner's «Поставить цены (N)» (the demo has no Gutters prices): the price sheet right on the review (#4791).
 * Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { skipLength, openView, pressWhenStill, canvasAt, enableGutters } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  /** the «?» is next to the words before it: the same line, a gap of at most 16 */
  const besideWords = async (helpId, label) => {
    const hb = await tid(helpId).first().boundingBox();
    const words = tid(helpId).first().locator("xpath=preceding-sibling::*[1]");
    const wb = await words.boundingBox();
    h.expect(hb && wb && hb.x - (wb.x + wb.width) <= 16 && hb.x >= wb.x + wb.width - 1, `${label}: «?» right after its words (${wb && Math.round(wb.x + wb.width)} → ${hb && Math.round(hb.x)})`);
    h.expect(hb && wb && Math.abs(hb.y + hb.height / 2 - (wb.y + wb.height / 2)) <= 12, `${label}: «?» on the words' line`);
  };
  const follow = async (helpId, path) => {
    await tid(helpId).first().scrollIntoViewIfNeeded();
    await tid(helpId).first().click();
    await tid(`${helpId}-to`).waitFor({ timeout: 5000 });
    await tid(`${helpId}-to`).click();
    await p.waitForURL((u) => u.pathname.startsWith(path), { timeout: 8000 });
    h.expect(new URL(p.url()).pathname.startsWith(path), `${helpId} leads to ${path} (${p.url()})`);
  };

  await h.go("/settings/design-system/windows");
  await tid("showcase-help").waitFor({ timeout: 8000 });
  await besideWords("showcase-help-setting", "a setting");
  await besideWords("showcase-help-object", "an object");
  await follow("showcase-help-setting", "/company");
  await h.go("/settings/design-system/windows");
  await tid("showcase-help").waitFor({ timeout: 8000 });
  await follow("showcase-help-object", "/purchase-orders");

  // Gutters (#4331): no parts' «?» on the overview; «Назначить цены» — to the price list of the module
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4, x0 = b.x + b.width * 0.2, x1 = b.x + b.width * 0.7;
  await canvasAt(p, x0, y);
  await p.mouse.move(x0, y);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 10, y);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-done").waitFor({ timeout: 8000 });
  await openView(p);
  // #4373, #4791: the banner «Поставить цены (N)» makes the drawing's items and opens their price sheet one by one RIGHT HERE (no way to the whole
  // price list from the review any more: one place, one button — «Цены и прайс» is the module's own page)
  await tid("view-noprice").getByRole("button").first().click();
  await p.waitForFunction(() => ((JSON.parse(localStorage.getItem("octo.db.v5") || "null") || {}).db?.catalog || []).some((x) => x.attributes && x.attributes.part === "gutter"), null, { timeout: 8000 });
  // the demo's items come at the supplier's price (no sample): no price sheet — the review stays, the total's card has no button
  // the series opens once the toast «Создано … · Вернуть» is gone (rule 5): the drawing's labour is a sample, so it does
  if (await p.getByTestId("qp-sheet").locator("visible=true").first().waitFor({ timeout: 15000 }).then(() => true, () => false)) {
    await pressEscUntilClosed(p, p.getByTestId("qp-sheet").locator("visible=true").first());
  }
  h.expect(!new URL(p.url()).pathname.startsWith("/module/gutters/prices"), `«Поставить цены» stays on the review (${p.url()})`);
  for (const id of ["view-details", "view-parts-gutter-help", "view-parts-help", "view-total-prices"]) h.expect((await p.getByTestId(id).count()) === 0, `#4331, #4791 no ${id} on the overview`);
  await h.shot("help");
};
