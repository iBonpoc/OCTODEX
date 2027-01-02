/**
 * e2e 5051 — a wrong number of the estimate stops «Отправить» and «Готово» (#5051), every view, by testID. The press itself takes the
 * focus out of the field: the kept value comes back a moment BEFORE the button is pressed — the estimate went out with the old discount
 * without a word. Real mouse presses (down, up), the field in focus:
 * - discount 10 %, typed over with «150» → «Отправить»: the screen stays, nothing is saved, the cursor is in the discount, the words say
 *   what is kept («Осталось 10 %. Не больше 100 %»), the line over them says what did not happen and names the field («Не отправлено — проверьте скидку»); the second press, after a look, sends it with 10 %;
 * - a DOUBLE press is not that second press: the stop puts the cursor in the field by itself — 120 / 300 / 500 ms between the two, on both
 *   buttons, with the reduced motion and without: nothing is written, no send sheet;
 * - seen and gone on: the words are not red any more;
 * - a saved estimate whose value came back whole (no edits at all): «Готово» and «Отправить» stop the same way (#5571: a saved draft is its
 *   own screen with «Отправить» only; «Готово» is of what the client has — the estimate is then seeded as sent);
 * - the tax, the deposit, «.» in the deposit's «$», the price of the open line — the same rule;
 * - the comma of a percent is the decimal: «8,875» in the tax is 8.875 %, «0,500» in the discount is 0.5 %;
 * - a line with a wrong price that was removed holds nothing;
 * - the draft keeps the right values all along;
 * - a progress bill of «150» %: the press on «Выставить» bills nothing (it issued the old percent in that same press);
 * - a payment of «12x»: nothing is recorded, a quick amount of the same sum puts the field right;
 * - the catalog item: «Сохранить» with a supplier tax of «150» goes to the field.
 */
const DB = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const totals = require("../estimateTotals.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const input = (id) => tid(id).locator("input").first();
  const estimates = async () => ((await h.db())?.estimates ?? []).filter((e) => e.customerId === "c2" && e.doc);
  const typeOver = async (id, text) => {
    await input(id).click();
    await input(id).press("ControlOrMeta+a");
    await input(id).pressSequentially(text, { delay: 30 });
  };
  /** down and up of a real mouse on the button as it stands: the focus leaves the field between them */
  const press = async (id) => {
    await tid(id).scrollIntoViewIfNeeded();
    const b = await tid(id).boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down();
    await p.waitForFunction(() => document.activeElement?.tagName !== "INPUT", null, { timeout: 3000 });
    await p.mouse.up();
  };
  const focusIn = (id) => p.waitForFunction((f) => !!document.activeElement?.closest(`[data-testid="${f}"]`), id, { timeout: 4000 });
  /** `ms` on the page's own clock: how long the person looks (or the pause of a double press) */
  const after = async (ms) => {
    const t0 = await p.evaluate(() => performance.now());
    await p.waitForFunction(([t, d]) => performance.now() - t >= d, [t0, ms], { timeout: ms + 3000, polling: 20 });
  };
  const says = (id, words) => tid(id).getByText(words, { exact: true }).waitFor({ timeout: 3000 });
  const inEditor = () => /\/estimate\/new/.test(p.url());
  /** the press is refused: the cursor is in the field, the kept value in it, the words under the row */
  const stopped = async (btn, field, bad, words, value, what) => {
    await press(btn);
    await focusIn(field);
    await tid(bad).getByText(words).first().waitFor({ timeout: 3000 });
    h.expect((await input(field).inputValue()) === value, `${what}: the field shows ${value}`);
    h.expect(inEditor(), `${what}: the screen stays`);
  };

  await totals.companyCharges(h, 102500);
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  const before = (await estimates()).length;
  await line.addCustom(h, "Roof work", 200);
  await totals.mode(h, "est-tax-row", "off"); // #5154: the company charges — the estimate starts with its tax; this spec starts without it
  await totals.mode(h, "est-discount-row", "pct");
  await totals.fill(h, "est-discount-pct", "10");

  await typeOver("est-discount-pct", "150");
  await tid("est-discount-bad").getByText("Осталось 10 %. Не больше 100 %", { exact: true }).waitFor({ timeout: 3000 });
  await stopped("est-bar-send", "est-discount-pct", "est-discount-bad", "Осталось 10 %", "10", "«150» in the discount, «Отправить»");
  h.expect((await estimates()).length === before, "nothing is saved by the stopped press");
  h.expect((await totals.sumOf(h, "est-discount-row")) === "−$20.00", "the discount is still 10 % of $200");
  await says("est-discount-bad-stop", "Не отправлено — проверьте скидку");
  await h.shot("stopped");
  // a look at what is kept, then on to another row: the words stay, not red (their icon is «info», the row does not jump)
  await after(800);
  const place = await tid("est-tax-row").boundingBox();
  await input("est-discount-pct").blur();
  await p.waitForFunction(() => {
    const e = [...document.querySelectorAll('[data-testid="est-discount-bad"]')].find((x) => x.offsetParent !== null);
    return e?.getAttribute("data-quiet") === "true";
  }, null, { timeout: 3000 });
  h.expect(Math.abs((await tid("est-tax-row").boundingBox()).y - place.y) < 1, "leaving moves nothing under the finger");
  h.expect((await p.getByTestId("est-discount-bad-stop").count()) === 0, "nothing red is left");
  await h.shot("passed");

  // «Готово» — the same rule; the tax and the deposit
  await totals.setTax(h, "8");
  await typeOver("est-tax-rate", "8.12345");
  await stopped("ue-save", "est-tax-rate", "est-tax-bad", "Осталось 8 %. От 0 до 100 %, не больше четырёх знаков", "8", "five decimals in the tax, «Готово»");
  await says("est-tax-bad-stop", "Не сохранено — проверьте налог");
  await after(800);
  await totals.mode(h, "est-deposit-row", "fixed");
  await totals.fill(h, "est-deposit-fixed", "50");
  await typeOver("est-deposit-fixed", ".");
  h.expect((await p.getByTestId("est-deposit-bad").count()) === 0, "«.» is unfinished: no words while it is typed");
  await stopped("est-bar-send", "est-deposit-fixed", "est-deposit-bad", "Осталось $50.00", "50", "«.» in the deposit, «Отправить»");
  await after(800);
  // the comma of a percent is the decimal (an iPhone in RU / ES has no «.»)
  await totals.fill(h, "est-discount-pct", "0,500");
  h.expect((await totals.sumIs(h, "est-discount-row", "−$1.00")) === "−$1.00", "«0,500» % of $200 is $1.00");
  await totals.fill(h, "est-discount-pct", "10");
  await totals.fill(h, "est-tax-rate", "8,875");

  // the price of the open line: the row stays open with its error
  const id = (await tid(/^est-line-/).getAttribute("data-testid")).replace("est-line-", "");
  await tid(`est-line-${id}`).click();
  await tid(`est-price-${id}`).waitFor({ timeout: 3000 });
  await typeOver(`est-price-${id}`, ".");
  await press("ue-save");
  await focusIn(`est-price-${id}`);
  await tid(`est-price-${id}-error`).waitFor({ timeout: 3000 });
  h.expect(inEditor() && (await estimates()).length === before, "«.» in the price: nothing is saved with the old price");
  await input(`est-price-${id}`).fill("200");

  // the draft on the phone has the right values
  const draft = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts")).map((k) => localStorage.getItem(k)).join(" "));
  h.expect(/"discount":\{"kind":"pct","value":"0\.1"\}/.test(draft) && !/"value":"0\.15"/.test(draft), "the draft keeps 10 %");

  // the kept values have been seen: this press goes, with 10 %, 8.875 % and $50
  await press("ue-save");
  await p.waitForURL((u) => !/\/estimate\/new/.test(u.pathname), { timeout: 8000 });
  await p.waitForFunction(([k, n]) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates ?? []).filter((e) => e.customerId === "c2" && e.doc).length > n, [DB, before], { timeout: 8000 });
  const saved = (await estimates()).at(-1);
  const st = saved.doc.settings;
  h.expect(st.discount.value === "0.1" && st.tax.ratePpm === 88750 && st.deposit.cents === 5000, `saved with what the screen said: ${JSON.stringify(st)}`);

  // a saved estimate, the value comes back whole — no edits: «Отправить» used to go on at once. The draft's own screen first
  await line.open(h, saved.id);
  await tid("est-discount-pct").waitFor({ timeout: 8000 });
  await typeOver("est-discount-pct", "150");
  await press("est-bar-send");
  await focusIn("est-discount-pct");
  await tid("est-discount-bad").getByText("Осталось 10 %").first().waitFor({ timeout: 3000 });
  h.expect((await input("est-discount-pct").inputValue()) === "10" && new URL(p.url()).pathname === `/estimate/${saved.id}` && (await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, "a saved draft, «Отправить»: the field shows 10, the screen stays, no send sheet");
  // the client has it: «Готово» and «Отправить»
  {
    await h.go("/today");
    const raw2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
    Object.assign(raw2.db.estimates.find((e) => e.id === saved.id), { status: "sent", sentAt: new Date().toISOString() });
    await h.seed(DB, raw2);
  }
  await line.open(h, saved.id);
  await tid("est-discount-pct").waitFor({ timeout: 8000 });
  await typeOver("est-discount-pct", "150");
  await stopped("ue-save", "est-discount-pct", "est-discount-bad", "Осталось 10 %", "10", "a saved estimate, «Готово»");
  await typeOver("est-discount-pct", "150");
  await stopped("est-bar-send", "est-discount-pct", "est-discount-bad", "Осталось 10 %", "10", "a saved estimate, «Отправить»");

  // a double press: the cursor the stop itself put in the field is not «I have seen it»
  const stored = async () => JSON.stringify(((await h.db())?.estimates ?? []).find((e) => e.id === saved.id));
  const asItWas = await stored();
  for (const reducedMotion of ["reduce", "no-preference"]) {
    await p.emulateMedia({ reducedMotion });
    await line.open(h, saved.id); // the app reads the motion setting when it starts
    await tid("est-discount-pct").waitFor({ timeout: 8000 });
    for (const btn of ["est-bar-send", "ue-save"]) {
      for (const pause of [120, 300, 500]) {
        await typeOver("est-discount-pct", "150");
        await tid("est-discount-bad").waitFor({ timeout: 3000 });
        // from 820 the buttons stand in the page: the whole button on the screen first, or the stop scrolls to the field and the second tap of
        // the SAME place falls beside the button (#5516: the totals' card is taller)
        await tid(btn).evaluate((e) => e.scrollIntoView({ block: "center" }));
        const b = await tid(btn).boundingBox();
        await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await p.mouse.down();
        await p.mouse.up();
        await after(pause);
        await p.mouse.down();
        await p.mouse.up();
        await focusIn("est-discount-pct");
        await after(400); // a send that got through would be on its way by now
        const what = `${reducedMotion}, ${btn}, ${pause} ms`;
        h.expect(inEditor() && (await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, `a double press (${what}): the editor stays, no send sheet`);
        h.expect((await stored()) === asItWas, `a double press (${what}): nothing is written`);
      }
    }
  }
  await p.emulateMedia({ reducedMotion: "reduce" });

  // a line with a wrong price that was removed holds nothing; the kept value was looked at — this press goes
  await line.addCustom(h, "Extra 5051", 30);
  const extra = (await p.locator('[data-testid^="est-line-"]').filter({ hasText: "Extra 5051" }).locator("visible=true").first().getAttribute("data-testid")).replace("est-line-", "");
  await tid(`est-line-${extra}`).click();
  await tid(`est-price-${extra}`).waitFor({ timeout: 3000 });
  await typeOver(`est-price-${extra}`, "12.345");
  await press("est-bar-send");
  await says(`est-stop-${extra}`, "Не отправлено — проверьте цену");
  h.expect(inEditor(), "the wrong price of the open line stops the send");
  await tid(`est-trash-${extra}`).click();
  await p.getByTestId(`est-price-${extra}`).waitFor({ state: "detached", timeout: 3000 });
  await input("est-discount-pct").click();
  // from 820 the buttons stand in the page: «Позиция удалена» lies over them for a while
  await p.getByTestId("toast").locator("visible=true").first().waitFor({ state: "detached", timeout: 12000 });
  await press("est-bar-send");
  await p.waitForURL((u) => !/\/estimate\/new/.test(u.pathname), { timeout: 8000 });

  // a progress bill: the press on «Выставить» with «150» in the field
  await h.go("/job/j3");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  raw.db.jobLines = [...(raw.db.jobLines ?? []).filter((l) => l.jobId !== "j3"), { id: "e2e-5051", jobId: "j3", position: 0, name: "Labor", quantity: "1", unitPriceCents: 300000, taxable: false, totalCents: 300000 }];
  raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j3" ? { ...j, amountCents: 300000, taxEnabled: false, taxRateBps: 0, estimateId: undefined } : j));
  raw.db.invoices = raw.db.invoices.filter((i) => i.jobId !== "j3");
  await h.seed(DB, raw);
  await h.go("/job/j3");
  await tid("job-screen-sections-money").click();
  await p.getByTestId("statement-progress").click();
  await tid("statement-progress-amount").waitFor({ timeout: 5000 });
  await typeOver("statement-progress-amount", "150");
  await tid("statement-progress-pct-error").getByText("Не больше 100 %").waitFor({ timeout: 3000 });
  await press("statement-progress-issue");
  await focusIn("statement-progress-amount"); // #5065: the button is on, the press leads to the field
  h.expect((await input("statement-progress-amount").inputValue()) === "150", "the wrong text stays, its error under it");
  h.expect(!((await h.db()).invoices ?? []).some((i) => i.jobId === "j3"), "nothing is billed by that press");

  // the payment: a wrong text, then a quick amount of the SAME sum — the field starts again with it, nothing is recorded meanwhile
  const inv = ((await h.db()).invoices ?? []).find((i) => i.paidCents < i.totalCents && i.kind !== "deposit");
  await h.go(`/invoice/${inv.id}`);
  const paid = ((await h.db()).payments ?? []).length;
  await p.locator('[data-testid="invoice-take-payment"], [data-testid="invoice-act-pay"]').locator("visible=true").first().click();
  await tid("pay-quick-all").waitFor({ timeout: 5000 });
  const sum = await input("pay-amount").inputValue();
  await typeOver("pay-amount", "12x");
  await tid("pay-amount-error").waitFor({ timeout: 3000 });
  await press("pay-record");
  h.expect((await input("pay-amount").inputValue()) === "12x", "the wrong sum stays in the field");
  h.expect(((await h.db()).payments ?? []).length === paid && (await p.getByTestId("pay-receipt").count()) === 0, "no payment is recorded by that press");
  await tid("pay-quick-all").click();
  await p.getByTestId("pay-amount-error").waitFor({ state: "detached", timeout: 3000 });
  h.expect((await input("pay-amount").inputValue()) === sum, `«Весь остаток» puts ${sum} back`);

  // the catalog item: «150» key by key is not 15 %, «Сохранить» goes to the field
  await h.go("/catalog/new?kind=material");
  await tid("catalog-name").waitFor({ timeout: 8000 });
  await input("catalog-name").fill("Coil 5051 (test)");
  await input("catalog-cost").fill("10");
  await input("catalog-vendor-tax").fill("8");
  await typeOver("catalog-vendor-tax", "150");
  await tid("catalog-vendorTax-bad").waitFor({ timeout: 3000 });
  await h.expectText(/\$10\.80/, "the cost with the tax is still with 8 %, not 15 %");
  await h.shot("catalog-tax");
  await press("catalog-save");
  await focusIn("catalog-vendor-tax");
  h.expect(/\/catalog\/new/.test(p.url()) && !((await h.db()).catalog ?? []).some((x) => x.name === "Coil 5051 (test)"), "the item is not saved");
  await input("catalog-vendor-tax").fill("8,25");
  await press("catalog-save");
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.catalog ?? []).some((x) => x.name === "Coil 5051 (test)" && x.vendorTaxBps === 825), DB, { timeout: 5000 });
};
