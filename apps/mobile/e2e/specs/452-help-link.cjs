/**
 * e2e 452 — «?» (DS 1.18.0 Б7, founder 16.11, #1843, #1853). Every view.
 * - in the showcase («Окна»): «?» stands right after its words (its left edge close to the words' right edge, on their line);
 *   inside — what it is, then the way: «Изменить в настройках» opens the company's settings, «Открыть поставщиков» — suppliers;
 * - Gutters «Просмотр замера»: «Детали» and their «?» left the overview with «Подробно» (#4331, founder 13.12) — none is left there; the
 *   way to «Цены и прайс» (#2118) is now the total's «Назначить цены» (the demo has no Gutters prices), it leads to /module/gutters/prices.
 * Finds things by testID; waits on what it checks.
 */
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
  await follow("showcase-help-object", "/suppliers");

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
  // #4373: the banner «Создать позиции» makes the drawing's items first; a part still at $0 afterwards keeps the total's «Назначить цены» — the way on
  await tid("view-noprice").getByRole("button").first().click();
  await p.waitForFunction(() => ((JSON.parse(localStorage.getItem("octo.db.v5") || "null") || {}).db?.catalog || []).some((x) => x.attributes && x.attributes.part === "gutter"), null, { timeout: 8000 });
  await tid("view-total-prices").waitFor({ timeout: 5000 });
  for (const id of ["view-details", "view-parts-gutter-help", "view-parts-help"]) h.expect((await p.getByTestId(id).count()) === 0, `#4331 no ${id} on the overview`);
  await h.shot("help");
  await pressWhenStill(tid("view-total-prices").getByRole("button"));
  await p.waitForURL((u) => u.pathname.startsWith("/module/gutters/prices"), { timeout: 8000 });
  h.expect(new URL(p.url()).pathname.startsWith("/module/gutters/prices"), `«Назначить цены» leads to the price list (${p.url()})`);
};
