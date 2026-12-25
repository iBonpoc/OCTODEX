/**
 * e2e 5410 — Good / Better, the owner's side (#5146, the approved picture pr2-owner-v3; DS §8.10), every view, by testID:
 * - «Добавить вариант» from the bottom of a long estimate brings the variants into view, the bottom panel stays whole and says
 *   «Итого · Better» (a long name is cut with «…»);
 * - an untouched copy says «Пока как Good: измените позиции»; a changed line takes it away, the difference stands in whole dollars;
 * - «Рекомендуем» and the difference are two lines under the name;
 * - «Как увидит клиент» of a draft: a line with no price says so in «Изменено», never «$0.00», and no «X less» is counted from it;
 * - «Отправить» with two equal variants warns; «Изменить Better» opens the editor on that variant.
 */
const { sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  await line.addCustom(h, "Gutter 6 in", 100);
  for (let i = 1; i < 8; i++) await line.addCustom(h, `Line ${i}`, 10);
  // from the top of the page the way to the variants is DOWN — the scroll that folds the panel under a finger
  const settled = () => p.waitForFunction(() => new Promise((r) => {
    let last = null, same = 0;
    const tick = () => {
      const e = [...document.querySelectorAll('[data-testid="est-var-title"]')].find((x) => x.offsetParent);
      const y = e && Math.round(e.getBoundingClientRect().y);
      same = y === last ? same + 1 : 0;
      last = y;
      same >= 30 ? r(true) : requestAnimationFrame(tick);
    };
    tick();
  }), null, { timeout: 6000 });
  await line.wholeBar(h);
  await line.addOption(h);
  await tid("est-variants").waitFor({ timeout: 3000 });
  await settled();
  h.expect((await vis('[data-testid="est-bar-total"]').count()) === ((p.viewportSize()?.width ?? 0) < 600 ? 1 : 0), "the scroll to the variants leaves the panel as it was");
  // back to one variant
  const [, first2] = await vis('[data-testid^="est-var-total-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace("est-var-total-", "")));
  await tid(`est-var-more-${first2}`).click();
  await tid("est-var-act-delete").click();
  await p.getByTestId("est-variants").waitFor({ state: "detached", timeout: 3000 });

  // the person is at the end of the list when he asks for a variant
  await vis('[data-testid^="est-line-"]').last().scrollIntoViewIfNeeded();
  await tid("est-totals").scrollIntoViewIfNeeded();
  await line.addOption(h);
  await tid("est-variants").waitFor({ timeout: 3000 });
  const seen = await p
    .waitForFunction(() => {
      const e = [...document.querySelectorAll('[data-testid="est-var-title"]')].find((x) => x.offsetParent);
      const r = e && e.getBoundingClientRect();
      return !!r && r.top >= 0 && r.bottom < window.innerHeight * 0.6;
    }, null, { timeout: 4000 })
    .then(() => true, () => false);
  h.expect(seen, "«Добавить вариант» brings the variants into view");
  // the bottom panel with «Итого» is the phone's; from 820 the totals stand beside the list
  const phone = h.layout.width < 820;
  if (phone) h.expect(/Итого · Better/.test(await flat("est-bar-total")), `the panel names the variant (${await flat("est-bar-total")})`);

  const ids = await vis('[data-testid^="est-var-total-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid").replace("est-var-total-", "")));
  const [good, better] = ids;
  await tid(`est-var-same-${better}`).waitFor({ timeout: 3000 });
  h.expect(/Пока как Good: измените позиции/.test(await flat(`est-var-same-${better}`)), "the untouched copy says so");
  h.expect((await vis(`[data-testid="est-var-same-${good}"]`).count()) === 0, "the first variant says nothing");
  await h.shot("copy");

  // one line of the copy gets dearer: the warning goes, the difference stands under the name
  await vis('[data-testid^="est-line-"]').first().click();
  await vis('[data-testid^="est-price-"]').first().locator("input").fill("150");
  await line.fold(h);
  await tid(`est-var-gap-${better}`).waitFor({ timeout: 3000 });
  h.expect((await vis(`[data-testid="est-var-same-${better}"]`).count()) === 0, "a changed copy has no warning");
  h.expect((await flat(`est-var-gap-${better}`)) === "на $50 дороже Good", `the difference in whole dollars (${await flat(`est-var-gap-${better}`)})`);

  await tid(`est-var-more-${better}`).click();
  await tid("est-var-act-recommend").click();
  await sheetGone(p);
  await tid(`est-var-rec-${better}`).waitFor({ timeout: 3000 });
  h.expect((await flat(`est-var-rec-${better}`)) === "Рекомендуем", `«Рекомендуем» is its own line (${await flat(`est-var-rec-${better}`)})`);
  h.expect((await flat(`est-var-gap-${better}`)) === "на $50 дороже Good", "…and the difference the next one");
  await tid("est-variants").scrollIntoViewIfNeeded();
  await h.shot("differ");

  // the price is taken away: the client's view of the draft says «No price», never «$0.00»
  await vis('[data-testid^="est-line-"]').first().click();
  await vis('[data-testid^="est-price-"]').first().locator("input").fill("");
  await line.fold(h);
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").waitFor({ timeout: 5000 });
  const card = await flat(`est-client-option-${better}`);
  h.expect(/Changed/.test(card) && /Gutter 6 in: no price yet \(in Good: \$100\.00\)/.test(card), `«Changed» says there is no price yet (${card})`);
  h.expect(!/(less|more) than|Same price/i.test(card), `no difference counted from a missing price (${card})`);
  h.expect(!/\$0\.00/.test(card), "no «$0.00» in the variant's card");
  await tid("est-client-view").getByTestId("sheet-close").click();
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });
  h.expect((await vis(`[data-testid="est-var-gap-${better}"]`).count()) === 0, "the owner's card counts no difference either");

  // the same price again — the two are equal: «Отправить» says it and leads to the second
  await vis('[data-testid^="est-line-"]').first().click();
  await vis('[data-testid^="est-price-"]').first().locator("input").fill("100");
  await line.fold(h);
  await tid(`est-var-same-${better}`).waitFor({ timeout: 3000 });
  await line.saveSend(h);
  await tid("send-same").waitFor({ timeout: 8000 });
  h.expect(/Good и Better одинаковые: клиенту нечего выбирать/.test(await flat("send-same")), "the send says the two are equal");
  h.expect((await flat("send-same-edit")) === "Изменить", `the button is one short word (${await flat("send-same-edit")})`);
  await h.shot("send");
  await tid("send-same-edit").click();
  await tid("est-variants").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => (document.querySelector('[data-testid="est-items-head"]')?.textContent || "").includes("· Better"), null, { timeout: 5000 });

  // a long name: the panel cuts it
  await tid(`est-var-more-${better}`).click();
  await tid("est-var-act-rename").click();
  await tid("est-var-rename").locator("input").fill("Premium with leaf guards and heat cable");
  await tid("est-var-rename-done").getByRole("button").click();
  await sheetGone(p);
  if (!phone) return;
  await line.wholeBar(h);
  h.expect(/Итого · Premium with…/.test(await flat("est-bar-total")), `a long name is cut (${await flat("est-bar-total")})`);
};
