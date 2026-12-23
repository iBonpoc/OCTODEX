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
  const issue = sheet.getByTestId("statement-progress-issue");

  // a percent above 100 (the sheet starts at 50 % = $1,500): an error under the field, not 100 %, and nothing to bill on the 50 %
  /** #5065 (DS §11 п.3): the button is on — the press puts the cursor in the field, nothing is billed */
  const refused = async (field, what) => {
    await issue.click();
    const el = await field.elementHandle();
    await p.waitForFunction((n) => document.activeElement === n, el, { timeout: 4000 });
    h.expect(!((await h.db())?.invoices ?? []).some((i) => i.jobId === "j3"), what);
  };
  await sheet.getByTestId("statement-progress-amount").locator("input").fill("150");
  await sheet.getByTestId("statement-progress-pct-error").waitFor({ timeout: 5000 });
  await refused(sheet.getByTestId("statement-progress-amount").locator("input"), "«150 %»: the press leads to the field — the 50 % that stood before is not billed");
  const shown = await sheet.innerText();
  h.expect(!/\$3,000\.00/.test(shown), `150 % is not cut to the whole contract $3,000.00 (${shown.replace(/\n/g, " | ")})`);

  // dollars: $100 can be billed; then a minus is an error and the $100 is not billed
  await sheet.getByTestId("statement-progress-mode-fixed").click();
  const usd = sheet.getByTestId("statement-progress-amount").locator("input");
  await usd.fill("100");
  await sheet.getByText("$100.00").first().waitFor({ timeout: 5000 });
  await usd.fill("-5");
  await sheet.getByTestId("statement-progress-usd-error").waitFor({ timeout: 5000 });
  await refused(usd, "«-5»: neither $100 nor the balance is billed");

  // the decimal comma: $12.50
  await usd.fill("12,50");
  await sheet.getByText("$12.50").first().waitFor({ timeout: 5000 });
  await h.shot("comma");
  await sheet.getByTestId("statement-progress-issue").click();
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.invoices ?? []).some((i) => i.jobId === "j3"));
  const mine = ((await h.db())?.invoices ?? []).filter((i) => i.jobId === "j3");
  h.expect(mine.length === 1 && mine[0].totalCents === 1250, `«12,50» bills $12.50, not $1,250.00 (${JSON.stringify(mine.map((i) => i.totalCents))})`);
};
