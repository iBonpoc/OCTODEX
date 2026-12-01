/**
 * #869: a sum typed with a decimal comma (an iPhone in a Spanish or Russian region has no «.» on its number keyboard) is that
 * sum, never a hundred times more. «Счёт на этап» in dollars: «12,50» → an invoice of $12.50 (before the fix — $1,250.00);
 * «-5» and a percent above 100 are an error under the field, the sum does not move and is not cut to 100 % quietly.
 * The same field (MoneyField / PctField) is the payment, the refund, the catalog price and cost, the lead's budget.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/job/j3");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  h.expect(raw?.db?.jobs?.some((j) => j.id === "j3"), "demo has job j3");
  const line = (id, position, name, quantity, unitPriceCents) => ({ id, jobId: "j3", position, name, quantity, unitPriceCents, taxable: false, totalCents: Number(quantity) * unitPriceCents });
  raw.db.jobLines = [...(raw.db.jobLines ?? []).filter((l) => l.jobId !== "j3"), line("e2e-869-1", 0, "Labor", "1", 300000)];
  raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j3" ? { ...j, amountCents: 300000, taxEnabled: false, taxRateBps: 0, estimateId: undefined } : j));
  raw.db.invoices = raw.db.invoices.filter((i) => i.jobId !== "j3");
  await h.seed("octo.db.v5", raw);
  await h.go("/job/j3");
  await p.getByTestId("job-screen-sections-invoices").locator("visible=true").click();

  await p.getByTestId("statement-progress").click();
  const sheet = h.sheet();
  await sheet.getByTestId("statement-progress-mode-fixed").click();
  const field = sheet.getByTestId("statement-progress-amount").locator("input");

  // a minus: an error under the field, the sum stays $0 (the button stays off)
  await field.fill("-5");
  await sheet.getByText(/Введите сумму, например 1,234\.50/).waitFor({ timeout: 5000 });
  h.expect(await sheet.getByTestId("statement-progress-issue").isDisabled(), "«-5»: nothing to bill, the sum did not become the balance");

  // a percent above 100: an error, not 100 %
  await sheet.getByTestId("statement-progress-mode-pct").click();
  const pct = sheet.getByTestId("statement-progress-amount").locator("input");
  await pct.fill("150");
  await sheet.getByText(/Введите процент, например 8\.25/).waitFor({ timeout: 5000 });
  const shown = await sheet.innerText();
  h.expect(!/\$3,000\.00/.test(shown), `150 % is not cut to the whole contract $3,000.00 (${shown.replace(/\n/g, " | ")})`);

  // the decimal comma: $12.50
  await sheet.getByTestId("statement-progress-mode-fixed").click();
  await sheet.getByTestId("statement-progress-amount").locator("input").fill("12,50");
  await sheet.getByText("$12.50").first().waitFor({ timeout: 5000 });
  await h.shot("comma");
  await sheet.getByTestId("statement-progress-issue").click();
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.invoices ?? []).some((i) => i.jobId === "j3"));
  const mine = ((await h.db())?.invoices ?? []).filter((i) => i.jobId === "j3");
  h.expect(mine.length === 1 && mine[0].totalCents === 1250, `«12,50» bills $12.50, not $1,250.00 (${JSON.stringify(mine.map((i) => i.totalCents))})`);
};
