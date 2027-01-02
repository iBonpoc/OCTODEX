/**
 * e2e 306 — налог в смете (РС-7a, спека Р6, #1097 #1229), every view; by testID (rule 19):
 * - #5154: the company charges 10.25 % (seeded) — a new estimate starts with it, there are no switches «by kind»; one rate typed
 *   by hand (8.875 %, three decimals), the tax on the whole amount ($100.00 × 8.875 % = $8.88, once);
 * - #5154: the next estimate takes the company's rate, not the last estimate's; «%» of an estimate with no rate puts the company's;
 * - an old estimate with the tax only on some kinds says so; «Считать на всю сумму…» asks «Было … станет …»:
 *   «Не менять» keeps it, «Пересчитать» makes it the whole amount;
 * - a text that is not a rate («abc») changes nothing and says what to write; leaving the field shows the saved rate;
 * - with a 10 % discount the tax is on the amount after it ($90.00 × 8.875 % = $7.99, total $97.99);
 * - a signed estimate: the tax row is read only (the estimate does not change).
 * DS §8.7а (#2454): the tax is set right in its row — a switch and the rate field (only while on), no sheet; the one sheet left is the question.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const totals = require("../estimateTotals.cjs");
  const chosen = (k) => totals.isAt(h, "est-tax-row", k);
  await totals.companyCharges(h, 102500);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await line.addCustom(h, "Taxed work", 100);

  // a new estimate: the company's tax, no «by kind» switches
  h.expect(await chosen("pct"), "#5154: the company charges — the tax is on in a new estimate");
  h.expect((await p.getByRole("switch", { name: /^Налог с продаж: / }).count()) === 0, "no switches by kind");
  h.expect((await p.getByTestId("est-tax-row-mode-fixed").count()) === 0, "no tax as a sum yet (#2404)");
  const rate = tid("est-tax-rate").locator("input");
  await rate.waitFor({ timeout: 3000 });
  await p.waitForFunction(() => document.querySelector('[data-testid="est-tax-rate"] input')?.value === "10.25", null, { timeout: 3000 });
  h.expect((await totals.sumIs(h, "est-tax-row", "$10.25")) === "$10.25", "the company's rate: $100.00 × 10.25 % = $10.25");
  await rate.fill("8.875");
  h.expect((await rate.inputValue()) === "8.875", "the rate keeps three decimals (8.875)");
  // not a rate: nothing changes, the field says what to write; leaving it shows the rate that is saved
  await rate.fill("abc");
  await tid("est-tax-bad").getByText("Осталось 8.875 %. От 0 до 100 %").waitFor({ timeout: 3000 }); // DS §8.7а: under the row
  await rate.blur();
  await p.waitForFunction(() => document.querySelector('[data-testid="est-tax-rate"] input')?.value === "8.875", null, { timeout: 3000 });
  h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, "no sheet: the tax is set in its row");
  h.expect((await totals.sumIs(h, "est-tax-row", "$8.88")) === "$8.88", "the tax on the whole amount: $100.00 × 8.875 % = $8.88");
  // a 10 % discount: the tax is on the amount after it
  await totals.mode(h, "est-discount-row", "pct");
  await totals.fill(h, "est-discount-pct", "10");
  h.expect((await totals.sumIs(h, "est-discount-row", "−$10.00")) === "−$10.00", "the discount: −$10.00");
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="est-tax-row-sum"]')].some((e) => e.offsetParent !== null && e.innerText.trim() === "$7.99"), null, { timeout: 3000 });
  h.expect((await totals.sumOf(h, "est-tax-row")) === "$7.99", "the tax after the discount: $90.00 × 8.875 % = $7.99");
  await line.wholeBar(h); // #4403: a chip on the line makes the page longer — the capsule shows only the sum, not «Итого»
  await h.expectText(/Итого[ |]*(?:· налог \$[\d,.]+[ |]*)?\$97\.99/, "the total agrees");

  // saved: its rate is its own, the next estimate does not take it
  await line.save(h);
  // #5051: «abc» of the rate was left and never looked at again — the first press leads there and says what is kept, the next one saves
  await p.waitForFunction(() => !!document.activeElement?.closest('[data-testid="est-tax-rate"]'), null, { timeout: 4000 });
  h.expect(/\/estimate\/new/.test(p.url()), "the press stops once: the rate that was not taken is shown first");
  // a press sooner than 0.7 s after the cursor came is a double press, not an answer
  const cameAt = await p.evaluate(() => performance.now());
  await p.waitForFunction((t) => performance.now() - t >= 800, cameAt, { timeout: 4000 });
  await line.save(h);
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates ?? []).some((e) => e.customerId === "c2" && e.doc?.settings?.tax?.ratePpm === 88750), DB_KEY, { timeout: 8000 });
  const saved = (await h.db()).estimates.filter((e) => e.customerId === "c2" && e.doc).at(-1);
  h.expect(saved?.doc.settings.tax.enabled === true && saved.doc.settings.tax.ratePpm === 88750, `saved with the rate in ppm (88750): ${JSON.stringify(saved?.doc.settings.tax)}`);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await line.addCustom(h, "Second", 50);
  // #5154: the company's 10.25 % (seen, editable), not the 8.875 % of the last estimate
  h.expect(await chosen("pct"), "the tax is on in the next estimate too");
  await p.waitForFunction(() => document.querySelector('[data-testid="est-tax-rate"] input')?.value === "10.25", null, { timeout: 3000 });
  // a rate of this estimate stays through the switch off and on
  await rate.fill("9.5");
  await totals.mode(h, "est-tax-row", "off");
  await totals.mode(h, "est-tax-row", "pct");
  await p.waitForFunction(() => document.querySelector('[data-testid="est-tax-rate"] input')?.value === "9.5", null, { timeout: 3000 });
  h.expect(true, "the rate typed in this estimate stays after the switch off and on");
  await h.shot("tax-prefilled");
  h.expect((await p.getByTestId("est-tax-last").count()) === 0, "no «Как в прошлой смете» button");

  // #2456, #5154: an estimate saved without a tax (no rate): «%» puts the company's rate at once
  await h.go("/");
  const raw0 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw0.db.estimates.find((x) => x.id === saved.id).doc.settings.tax = { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } };
  await h.seed(DB_KEY, raw0);
  await line.open(h, saved.id);
  await require("../estimateLine.cjs").ready(h);
  h.expect(await chosen("off"), "a saved estimate without a tax stays without it");
  await totals.mode(h, "est-tax-row", "pct");
  await p.waitForFunction(() => document.querySelector('[data-testid="est-tax-rate"] input')?.value === "10.25", null, { timeout: 3000 });
  h.expect(true, "«%» puts the company's rate");
  // drop that unfinished edit: it would come back over the setting seeded next
  await h.go("/");
  await h.seed("octo.drafts.v1.demo", []);
  await line.open(h, saved.id);

  // an old estimate: the tax only on materials (written by an older phone)
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw.db.estimates.find((x) => x.id === saved.id).doc.settings.tax = { enabled: true, rateBps: 1000, groups: { service: false, labor: false, material: true } };
  await h.seed(DB_KEY, raw);
  await line.open(h, saved.id);
  await require("../estimateLine.cjs").ready(h);
  await tid("est-tax-partial").waitFor({ timeout: 3000 });
  h.expect(/Налог только на часть позиций/.test(await tid("est-tax-partial").innerText()), "the old setting is named");
  await tid("est-tax-partial").getByRole("button").click();
  const ask = tid("est-tax-ask");
  await ask.waitFor({ timeout: 3000 });
  // the question is the one sheet of the totals (one window at a time: a second Modal does not show on iOS)
  h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 1, "one sheet open while the question stands");
  h.expect(/Было \$/.test(await ask.innerText()) && /станет \$/.test(await ask.innerText()), `the question has «было / станет» (${(await ask.innerText()).replace(/\n/g, " ")})`);
  await tid("est-tax-ask-no").getByRole("button").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="est-tax-ask"]').length === 0, null, { timeout: 3000 });
  h.expect((await tid("est-tax-partial").count()) === 1, "«Не менять»: still the old setting");
  // #4416 (crm-review, decision of the lead's shift 39): the tax's toggle is a switch — a press on the switch turns it OFF and asks nothing (was:
  // a press on the chosen «%» changed nothing); an old «по видам» setting cannot be turned on as it was, so its off says «Вернуть» (rule 5)
  await totals.taxSwitch(p).click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="est-tax-row-mode"] [role="switch"]')].some((e) => e.offsetParent !== null && e.getAttribute("aria-checked") === "false"), null, { timeout: 3000 });
  h.expect((await p.getByTestId("est-tax-ask").locator("visible=true").count()) === 0, "a press on the switch turns the tax off and asks nothing");
  await h.shot("tax-off-toast");
  h.expect(await line.undo(h), "«Вернуть» on the toast of the old setting's off");
  await tid("est-tax-partial").waitFor({ timeout: 3000 });
  h.expect(true, "«Вернуть»: the old setting by kind is back, on");
  await tid("est-tax-partial").getByRole("button").click();
  await tid("est-tax-ask-yes").getByRole("button").click();
  await tid("est-tax-rate").waitFor({ timeout: 3000 });
  h.expect((await tid("est-tax-partial").count()) === 0, "«Пересчитать»: the whole amount now");

  // the old setting with the tax OFF: «%» asks the same question (DS §8.7); leave the editor first — its own save must not land
  // over the seeded setting
  await h.go("/");
  const raw3 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  raw3.db.estimates.find((x) => x.id === saved.id).doc.settings.tax = { enabled: false, rateBps: 1000, groups: { service: false, labor: false, material: true } };
  await h.seed(DB_KEY, raw3);
  // the editor kept «Пересчитать» as an unfinished edit (`edit|<id>`, k1): drop it — else it comes back over the seeded setting
  const DRAFTS = "octo.drafts.v1.demo";
  const kept = await p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "[]"), DRAFTS);
  await h.seed(DRAFTS, kept.filter((d) => d.ctx !== `edit|${saved.id}`));
  await line.open(h, saved.id);
  await require("../estimateLine.cjs").ready(h);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="est-tax-row-mode"] [role="switch"]')].some((e) => e.offsetParent !== null && e.getAttribute("aria-checked") === "false"), null, { timeout: 3000 });
  h.expect(true, "the old setting is back: the tax is off");
  await totals.taxSwitch(p).click();
  await tid("est-tax-ask").waitFor({ timeout: 3000 });
  h.expect(true, "«%» on an old tax by kind asks «было / станет»");
  await tid("est-tax-ask-no").getByRole("button").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="est-tax-ask"]').length === 0, null, { timeout: 3000 });

  // a signed estimate (awaiting the company's signature, and signed by both): the totals rows are read only, and say why
  for (const status of ["awaiting_countersign", "approved"]) {
    const raw2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
    raw2.db.estimates.find((x) => x.id === saved.id).status = status;
    await h.seed(DB_KEY, raw2);
    await line.open(h, saved.id);
    await tid("ue-save").waitFor({ timeout: 8000 });
    const switches = [totals.taxSwitch(p), ...["est-discount-row", "est-deposit-row"].flatMap((row) => [tid(`${row}-mode-pct`), tid(`${row}-mode-fixed`)])];
    for (const [i, x] of switches.entries()) h.expect((await x.getAttribute("aria-disabled")) === "true", `a signed estimate (${status}): the totals' choice ${i} is read only`);
    const rateIn = p.getByTestId("est-tax-rate").locator("visible=true").locator("input");
    if (await rateIn.count()) h.expect(!(await rateIn.first().isEditable()), `a signed estimate (${status}): the rate does not take text`);
    await tid("est-totals-signed").waitFor({ timeout: 3000 });
    if (status === "approved") await h.shot("signed");
    h.expect(/не меняется/.test(await tid("est-totals-signed").innerText()), `a signed estimate (${status}): says why`);
  }
};
