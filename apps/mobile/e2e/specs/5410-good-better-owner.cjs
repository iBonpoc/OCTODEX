/**
 * e2e 5410 — Good / Better, the owner's side (#5146, the approved picture pr2-owner-v3; DS §8.10), every view, by testID:
 * - «Добавить вариант» from the bottom of a long estimate brings the variants into view;
 * - an untouched copy says «Пока как Good: измените позиции»; a changed line takes it away, the difference stands in whole dollars;
 * - «Рекомендуем» and the difference are two lines under the name;
 * - «Как увидит клиент» of a draft: a line with no price says so in «Изменено», never «$0.00»;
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
  // the person is at the end of the list when he asks for a variant
  await vis('[data-testid^="est-line-"]').last().scrollIntoViewIfNeeded();
  await tid("est-add-new").scrollIntoViewIfNeeded();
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
  h.expect(/Changed/.test(card) && /Gutter 6 in: No price instead of \$100\.00/.test(card), `«Changed» says «No price» (${card})`);
  h.expect(!/\$0\.00/.test(card), "no «$0.00» in the variant's card");
  await tid("est-client-view").getByTestId("sheet-close").click();
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });

  // the same price again — the two are equal: «Отправить» says it and leads to the second
  await vis('[data-testid^="est-line-"]').first().click();
  await vis('[data-testid^="est-price-"]').first().locator("input").fill("100");
  await line.fold(h);
  await tid(`est-var-same-${better}`).waitFor({ timeout: 3000 });
  await line.saveSend(h);
  await tid("send-same").waitFor({ timeout: 8000 });
  h.expect(/Good и Better одинаковые: клиенту нечего выбирать/.test(await flat("send-same")), "the send says the two are equal");
  await h.shot("send");
  await tid("send-same-edit").click();
  await tid("est-variants").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => (document.querySelector('[data-testid="est-items-head"]')?.textContent || "").includes("· Better"), null, { timeout: 5000 });
};
