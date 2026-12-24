/**
 * e2e 5358 — #5146 А8, А12, А13 (founder 23.12.2026), every view, by testID:
 * - А8: in the supplier picker «Без поставщика» and «Новый поставщик» stand in one row; the supplier saved from there is picked at once
 *   in the item; leaving «Новый поставщик» without saving picks nothing;
 * - А13: «Без раздела» has «⋯ → Назвать раздел»: the title typed there makes a section and its lines go into it;
 * - А12: the frame of a hidden line is light (the text colour), the mark «Скрыто от клиента» stands on its own ground.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const tap = (id) => tid(id).locator('[role="button"]').first().click();

  // ---- А8
  await h.go("/catalog/cat-bracket");
  await tid("catalog-supplier").waitFor({ timeout: 8000 });
  await tap("catalog-supplier");
  const none = await tid("sup-pick-none").boundingBox();
  const add = await tid("sup-pick-new").boundingBox();
  h.expect(Math.abs(none.y - add.y) < 2 && add.x >= none.x + none.width - 1, `one row: «Без поставщика», «Новый поставщик» (${none.x},${none.y} / ${add.x},${add.y})`);
  // the words are whole, not «Новый пост…»
  const cut = await p.evaluate(() => ["sup-pick-none", "sup-pick-new"].flatMap((id) => [...document.querySelectorAll(`[data-testid="${id}"] *`)]
    .filter((e) => !e.children.length && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)));
  h.expect(cut.length === 0, `both labels are whole (${cut.join(", ")})`);
  await h.shot("picker");
  // left «Новый поставщик» without saving — nothing picked
  await tap("sup-pick-new");
  await tid("sup-name").waitFor({ timeout: 8000 });
  await p.goBack();
  await tid("catalog-supplier").waitFor({ timeout: 8000 });
  h.expect(/Home Depot/.test(await tid("catalog-supplier").innerText()), "left without saving: the supplier stays as it was");
  await tap("catalog-supplier");
  await tap("sup-pick-new");
  await tid("sup-name").waitFor({ timeout: 8000 });
  await tid("sup-name").locator("input").fill("Made Here Supply (test)");
  await tap("sup-save");
  await tid("catalog-supplier").getByText("Made Here Supply (test)").waitFor({ timeout: 8000 });
  h.expect(true, "the supplier made from the picker is picked");
  // «Вернуть» of the supplier's save: the item does not keep a supplier that is gone
  await line.undo(h);
  await tid("catalog-supplier").getByText("Home Depot").waitFor({ timeout: 8000 });
  h.expect(!/Made Here/.test(await tid("catalog-supplier").innerText()), "the save taken back: the item is with its former supplier");

  // ---- А13
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Alpha work", 10);
  await line.addSection(h);
  const first = vis('[data-testid^="est-sec-name-"]').first().locator("input");
  await first.waitFor({ timeout: 5000 });
  await first.fill("Крыша");
  await first.press("Enter");
  await tid("est-sec-loose").waitFor({ timeout: 5000 });
  await tid("est-sec-menu-loose").getByRole("button").click();
  await tid("est-sec-act-name-loose").click();
  const name = tid("est-sec-name-loose").locator("input");
  await name.waitFor({ timeout: 5000 });
  await name.fill("Фасад");
  await name.press("Enter");
  await p.waitForFunction(() => !document.querySelector('[data-testid="est-sec-loose"]'), null, { timeout: 5000 });
  const titles = await vis('[data-testid^="est-section-"]').allInnerTexts();
  h.expect(titles.length === 2 && /Фасад/.test(titles[1]) && /\$10\.00/.test(titles[1]), `the loose line is in «Фасад» (${JSON.stringify(titles)})`);
  await h.shot("named");

  // ---- А12
  await line.addCustom(h, "Free haul (test)", 0);
  const id = (await vis('[data-testid^="est-line-"]').filter({ hasText: "Free haul (test)" }).first().getAttribute("data-testid")).replace("est-line-", "");
  await tid(`est-line-${id}`).click();
  await line.menu(h, id);
  await tid(`est-act-hide-${id}`).click();
  await line.fold(h);
  await tid(`sort-frame-l:${id}`).waitFor({ timeout: 5000 });
  const frame = await tid(`sort-frame-l:${id}`).evaluate((e) => getComputedStyle(e).borderTopColor);
  const mark = tid(`est-hidden-${id}`);
  const word = await mark.getByText("Скрыто от клиента").evaluate((e) => getComputedStyle(e).color);
  const ground = await mark.evaluate((e) => getComputedStyle(e).backgroundColor);
  h.expect(frame === word, `the frame is the text's own light colour, not the grey of fields (${frame} / ${word})`);
  h.expect(ground !== "rgba(0, 0, 0, 0)", `the mark has its own ground (${ground})`);
  await h.shot("hidden");
};
