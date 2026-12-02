/**
 * #865 В1-4а (audit X-01..X-03): a contract's invoices on the phone — the tax inside each invoice, Σ = the contract's tax, never
 * more than the contract. A job of its own lines (test prices): $400 labor + $100 taxable part, 10% → contract $510 with $10
 * tax. «Счёт на этап» 50% = $255 → $250 + $5 tax; «Выставить остаток» $255 → the rest of the tax $5; then nothing left to
 * bill (the phone bills nothing above the contract, engine canIssue). Revenue (the report's subtotal) is $500, without the
 * tax. The server splits the same (t41_invoice_contract, db T196).
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/job/j3");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  h.expect(raw?.db?.jobs?.some((j) => j.id === "j3"), "demo has job j3");
  const line = (id, position, name, quantity, unitPriceCents, taxable) => ({ id, jobId: "j3", position, name, quantity, unitPriceCents, taxable, totalCents: Number(quantity) * unitPriceCents });
  raw.db.jobLines = [...(raw.db.jobLines ?? []).filter((l) => l.jobId !== "j3"), line("e2e-283-1", 0, "Labor", "2", 20000, false), line("e2e-283-2", 1, "Part", "1", 10000, true)];
  raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j3" ? { ...j, amountCents: 51000, taxEnabled: true, taxRateBps: 1000, estimateId: undefined } : j));
  raw.db.invoices = raw.db.invoices.filter((i) => i.jobId !== "j3");
  await h.seed("octo.db.v5", raw);
  await h.go("/job/j3");
  await p.getByTestId("job-screen-sections-invoices").locator("visible=true").click();
  // v2 (#2350): the contract is the first figure of the «Сейчас» card's trio (said once — LAYOUT-RULES П7)
  const trio = (await p.getByTestId("job-now-trio").locator("visible=true").first().innerText()).split("\n");
  h.expect(trio[0] === "$510", `#3574 whole dollars on the overview: the contract with its tax, the first figure of the job's «Сейчас» (${trio.join(" | ")})`);

  await p.getByTestId("statement-progress").click();
  await h.sheet().getByTestId("statement-progress-issue").click();
  await h.expectText(/Выставлено \| \$255\.00/, "a stage invoice of 50%");
  // the store writes its copy a moment after the screen shows it: wait for the invoices themselves
  const pick = async (n) => {
    await p.waitForFunction((k) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.invoices ?? []).filter((i) => i.jobId === "j3").length >= k, n);
    return ((await h.db())?.invoices ?? []).filter((i) => i.jobId === "j3");
  };
  let mine = await pick(1);
  h.expect(mine.length === 1 && mine[0].totalCents === 25500 && mine[0].taxCents === 500 && mine[0].subtotalCents === 25000, `the stage invoice: $250.00 + $5.00 tax (${JSON.stringify(mine)})`);

  await p.getByTestId("statement-bill-balance").click();
  await h.expectText(/Выставлено \| \$510\.00/, "the rest billed");
  mine = await pick(2);
  const fin = mine.find((i) => i.kind === "final");
  h.expect(fin && fin.totalCents === 25500 && fin.taxCents === 500, `the balance takes the rest of the tax (${JSON.stringify(fin)})`);
  h.expect(mine.reduce((s, i) => s + i.taxCents, 0) === 1000 && mine.reduce((s, i) => s + i.subtotalCents, 0) === 50000, "Σ tax = $10, revenue = $500.00");
  // nothing left to bill: no button bills above the contract
  h.expect((await p.getByTestId("statement-bill-balance").count()) + (await p.getByTestId("statement-progress").count()) === 0, "nothing left to bill");
  await h.shot("billed");
};
