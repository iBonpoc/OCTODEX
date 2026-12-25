/**
 * e2e 5265 (#5065, the money) — «Счёт на этап», «Принять оплату», «Вернуть деньги», «Вернуть или зачесть» (#5065, DS §11 п.3), every view, by
 * testID, key by key, with a real mouse: the button is on; with a wrong sum the press puts the cursor in the field and nothing goes — not
 * the sum that stood before, not the right beginning of the wrong text, also by a double press (120 / 300 / 500 ms between the two):
 * - the bill: «150» %, «12x», a sum or a share above what is left to bill, nothing; then a right sum by two presses at once is ONE invoice;
 * - the payment: «12x», nothing, «Другое…» without its name; a right one by two presses at once is ONE payment;
 * - the refund and the credit note: «12x», above the limit, nothing, «Другое» without the reason — the confirmation does not open.
 */
const { sheetGone } = require("../sheet.cjs");
const { rcptAct } = require("../receiptMenu.cjs");
const { numberFields, PAUSES } = require("../numberFields.cjs");
exports.run = async (h) => {
  const p = h.page;
  const { tid, field, typeOver, press, twice, both, after, focusIn, db, dbHas, seedDb } = numberFields(h);
  /** the press leads to the field each time, `same` holds after each */
  const stops = async (btn, id, texts, same, what) => {
    for (const text of texts) {
      await typeOver(id, text);
      await press(btn);
      await focusIn(id, `(${what}, «${text}»)`);
      await same(`${what}, «${text}»`);
    }
    for (const pause of PAUSES) {
      await typeOver(id, texts[0]);
      await twice(btn, pause);
      await focusIn(id, `(${what}, a double press, ${pause} ms)`);
      await after(300); // money that got through would be written by now
      await same(`${what}, a double press, ${pause} ms`);
    }
  };

  // the progress bill of a job of $3,000
  await h.go("/today");
  await seedDb((d) => {
    d.jobLines = [...(d.jobLines ?? []).filter((l) => l.jobId !== "j3"), { id: "e2e-5065", jobId: "j3", position: 0, name: "Labor", quantity: "1", unitPriceCents: 300000, taxable: false, totalCents: 300000 }];
    d.jobs = d.jobs.map((j) => (j.id === "j3" ? { ...j, amountCents: 300000, taxEnabled: false, taxRateBps: 0, estimateId: undefined } : j.id === "j1" ? { ...j, amountCents: 32000 } : j));
    d.invoices = d.invoices.filter((i) => i.jobId !== "j3");
    d.creditNotes = [...(d.creditNotes ?? []), { id: "cn-5065", number: "CN-5065", customerId: "c1", jobId: "j1", changeOrderId: "co-5065", amountCents: 2200, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: new Date().toISOString() }]; // i18n-old: ok
  });
  const bills = async () => (await db()).invoices.filter((i) => i.jobId === "j3");
  const noBill = async (what) => h.expect((await bills()).length === 0, `${what}: nothing is billed`);
  await h.go("/job/j3");
  await tid("job-screen-sections-money").click();
  await tid("statement-progress").click();
  await field("statement-progress-pct").waitFor({ timeout: 5000 });
  await stops("statement-progress-issue", "statement-progress-pct", ["150", "12x", "", "0"], noBill, "the bill, %");
  await tid("statement-progress-mode-fixed").click();
  await stops("statement-progress-issue", "statement-progress-usd", ["12x", "5000", ""], noBill, "the bill, $");
  await typeOver("statement-progress-usd", "5000");
  await tid("statement-progress-usd-error").getByText("Не больше $3,000.00 — столько осталось выставить", { exact: true }).waitFor({ timeout: 3000 });
  await h.shot("bill");
  const sum = async (want, what) => h.expect((await tid("statement-progress-sum").innerText()).trim() === want, `${what}: «Сумма счёта» is ${want} (${await tid("statement-progress-sum").innerText()})`);
  await sum("—", "a wrong sum");
  await typeOver("statement-progress-usd", "100");
  await sum("$100.00", "a right sum");
  await both("statement-progress-issue");
  await sheetGone(p);
  await dbHas((d) => d.invoices.some((i) => i.jobId === "j3"));
  await after(500);
  h.expect((await bills()).map((i) => i.totalCents).join() === "10000", `a right sum, a double press: ONE invoice of $100 (${(await bills()).map((i) => i.totalCents)})`);

  // the payment of it
  const inv = (await bills())[0];
  const pays = async () => ((await db()).payments ?? []).filter((x) => x.invoiceId === inv.id);
  const noPay = async (what) => h.expect((await pays()).length === 0 && (await p.getByTestId("pay-receipt").count()) === 0, `${what}: nothing is recorded`);
  await h.go(`/invoice/${inv.id}`);
  await p.locator('[data-testid="invoice-take-payment"], [data-testid="invoice-act-pay"]').locator("visible=true").first().click();
  await field("pay-amount").waitFor({ timeout: 5000 });
  await tid("pay-quick-frame").waitFor({ timeout: 3000 });
  await stops("pay-record", "pay-amount", ["12x", "", "0"], noPay, "the payment");
  // «Весь остаток» does not stay chosen over a wrong text or a sum of one's own; a press on it chooses it again
  const noQuick = async (what) => {
    await p.getByTestId("pay-quick-frame").waitFor({ state: "detached", timeout: 3000 });
    h.expect((await tid("pay-quick-all").getAttribute("aria-checked")) !== "true", `${what}: «Весь остаток» is not chosen`);
  };
  await noQuick("a wrong text");
  await typeOver("pay-amount", "40");
  await noQuick("$40");
  await tid("pay-quick-all").click();
  await tid("pay-quick-frame").waitFor({ timeout: 3000 });
  h.expect((await tid("pay-quick-frame").boundingBox()).width > 60, "the frame is around «Весь остаток» again");
  await typeOver("pay-amount", "12x");
  await noQuick("a wrong text again");
  await h.shot("pay");
  await typeOver("pay-amount", "40");
  await tid("pay-method").click();
  await tid("pay-method-other-new").click();
  await press("pay-record");
  await focusIn("pay-method-other", "(«Другое…» without its name)");
  await noPay("«Другое…» without its name");
  await field("pay-method-other").fill("Barter (test)");
  await both("pay-record");
  await dbHas((d, id) => (d.payments ?? []).some((x) => x.invoiceId === id), inv.id);
  await after(500);
  h.expect((await pays()).map((x) => x.amountCents).join() === "4000", `a right sum, a double press: ONE payment of $40 (${(await pays()).map((x) => x.amountCents)})`);

  // the bill as a share: $1,500 of $3,000 is billed — 80 % is more than the rest: an error, not a bill of $1,500; 50 % is the rest itself
  await h.go("/today");
  await seedDb((d) => {
    d.invoices = d.invoices.map((i) => (i.jobId === "j3" ? { ...i, totalCents: 150000, subtotalCents: 150000, taxCents: 0 } : i));
  });
  await h.go("/job/j3");
  await tid("job-screen-sections-money").click();
  await tid("statement-progress").click();
  await field("statement-progress-pct").waitFor({ timeout: 5000 });
  const one = async (what) => h.expect((await bills()).length === 1, `${what}: nothing is billed`);
  await stops("statement-progress-issue", "statement-progress-pct", ["80", "100"], one, "the bill above the rest, %");
  await tid("statement-progress-pct-error").getByText("Не больше $1,500.00 — столько осталось выставить", { exact: true }).waitFor({ timeout: 3000 });
  await sum("—", "80 %");
  await h.shot("bill-pct");
  await typeOver("statement-progress-pct", "50");
  await sum("$1,500.00", "50 %");
  await twice("statement-progress-issue", 120);
  await sheetGone(p);
  await dbHas((d) => d.invoices.filter((i) => i.jobId === "j3").length === 2);
  h.expect((await bills()).every((i) => i.totalCents === 150000), "50 % is the rest: $1,500");

  // less than half is left ($1,000 of $3,000): the sheet opens on the sum of the rest, with no error at a number nobody typed
  await h.go("/today");
  await seedDb((d) => {
    const first = d.invoices.find((i) => i.jobId === "j3");
    d.invoices = d.invoices.filter((i) => i.jobId !== "j3" || i.id === first.id).map((i) => (i.id === first.id ? { ...i, totalCents: 200000, subtotalCents: 200000, taxCents: 0 } : i));
  });
  await h.go("/job/j3");
  await tid("job-screen-sections-money").click();
  await tid("statement-progress").click();
  await field("statement-progress-usd").waitFor({ timeout: 5000 });
  await sum("$1,000.00", "the rest");
  h.expect((await tid("statement-progress-usd-error").count()) === 0, "the sheet opens with no error");
  await tid("statement-progress-issue").click();
  await sheetGone(p);
  await dbHas((d) => d.invoices.filter((i) => i.jobId === "j3").some((i) => i.totalCents === 100000));

  // the refund of a payment
  const pay = (await db()).payments.find((x) => x.id === "pay4");
  await h.go(`/receipt/${pay.id}`);
  await rcptAct(p, "refund");
  await tid("refund-form").waitFor({ timeout: 5000 });
  const noRefund = async (what) => {
    h.expect((await p.getByTestId("refund-confirm").count()) === 0, `${what}: the confirmation does not open`);
    h.expect(!(await db()).payments.find((x) => x.id === pay.id).refundedCents, `${what}: nothing is refunded`);
  };
  await stops("refund-next", "refund-amount", ["12x", String(pay.amountCents / 100 + 1), ""], noRefund, "the refund");
  await h.shot("refund");
  await typeOver("refund-amount", "10");
  await tid("refund-form").getByRole("radio", { name: "Другое" }).click();
  await press("refund-next");
  await tid("field-refund-reason-error").getByText("Впишите причину возврата", { exact: true }).waitFor({ timeout: 3000 });
  await noRefund("«Другое» without the reason");
  await tid("field-refund-reason").locator("textarea, input").first().fill("Wrong colour (test)");
  await press("refund-next");
  await tid("refund-confirm").getByText(/\$10\.00/).first().waitFor({ timeout: 3000 });

  // the credit note
  await h.go("/credit-note/cn-5065");
  await tid("cn-main").waitFor({ timeout: 8000 });
  await tid("cn-main").click();
  await tid("cn-form").waitFor({ timeout: 4000 });
  if (await p.getByTestId("cn-way-refund").locator("visible=true").count()) await tid("cn-way-refund").click();
  const noCredit = async (what) => {
    h.expect((await p.getByTestId("cn-confirm").count()) === 0, `${what}: the confirmation does not open`);
    h.expect((await db()).creditNotes.find((x) => x.id === "cn-5065").status === "open", `${what}: the note is as it was`);
  };
  await typeOver("cn-amount", "12x");
  await tid("cn-next").getByText("Вернуть деньги", { exact: true }).waitFor({ timeout: 3000 });
  await stops("cn-next", "cn-amount", ["12x", "23", ""], noCredit, "the credit note");
  await h.shot("credit");
  await typeOver("cn-amount", "12,50");
  await press("cn-next");
  await tid("cn-confirm").getByText(/\$12\.50/).first().waitFor({ timeout: 3000 });
};
