/**
 * #3574 (audit #3565, rule 31, #3029): an overview shows whole dollars — «Требует действия» (the debt and the amount of a card),
 * the Plan's visit card (1280: «$3,078», not «$3,078.00») and the job's «Сейчас» (the trio «договор · оплачено · осталось» and
 * «Ожидаемая прибыль»). Cents stay only under a dollar («$0.45») and in documents. Before: `money` (with cents) in all three places.
 * Then the job's «Счета» (its rows; also «Расходы», history and «К оплате» on the job). Read by testID; any «$N.NN» of a dollar or more on these blocks is the old format.
 */
exports.run = async (h) => {
  const p = h.page;
  const cents = /\$(?!0\.)[\d,]+\.\d\d/; // a sum of a dollar or more with its cents
  const text = async (id) => (await p.getByTestId(id).locator("visible=true").allInnerTexts()).join(" | ");

  // «Требует действия» on «Главная»: the cards of the office
  await h.go("/today");
  await p.getByTestId("today-money").locator("visible=true").first().waitFor({ timeout: 8000 });
  const att = `${await text("today-attention")} | ${await text("today-money")}`;
  h.expect(/\$\d/.test(att), `«Требует действия» shows sums: ${att.slice(0, 200)}`);
  h.expect(!cents.test(att), `«Требует действия»: whole dollars, no cents: ${att.match(cents)?.[0]}`);

  // «Разобрать» (/triage): the top card and the cards of the queue (a refused money change keeps its cents — none in the demo)
  await h.go("/triage");
  await p.getByText(/\$\d/).locator("visible=true").first().waitFor({ timeout: 8000 });
  const tri = (await p.locator("body").innerText()).replace(/\n/g, " | ");
  h.expect(!cents.test(tri), `«Разобрать»: whole dollars on the cards: ${tri.match(cents)?.[0]}`);

  // the Plan: the visit cards (the board at 820/1280, the day list at 390)
  await h.go("/plan");
  await p.getByTestId("plan").locator("visible=true").first().waitFor({ timeout: 8000 });
  // the board of 1280 has the visit cards with their sums (the audit's «$3,078.00»)
  if (h.layout.width === 1280) await p.getByText(/\$\d/).locator("visible=true").first().waitFor({ timeout: 8000 });
  const plan = (await p.locator("body").innerText()).replace(/\n/g, " | ");
  h.expect(!cents.test(plan), `the Plan: whole dollars on the visit cards: ${plan.match(cents)?.[0]}`);

  // the job: the summary (#4015 PR 6: the contract once, «Оплачено · Остаток» on its line) and «Ожидаемая прибыль»
  await h.go("/job/j1");
  await p.getByTestId("job-now-figure").locator("visible=true").first().waitFor({ timeout: 8000 });
  const trio = await text("job-now");
  h.expect(/\$\d/.test(trio) && !cents.test(trio), `the job's summary in whole dollars: ${trio}`);
  if (await p.getByTestId("job-profit").locator("visible=true").count()) {
    const pr = await text("job-profit");
    h.expect(!cents.test(pr), `«Ожидаемая прибыль» in whole dollars: ${pr}`);
  }
  await h.shot("job");

  // the job's «Счета» of the technician (the office sees the contract statement — a document, with cents): a row of the list is
  // an overview too (design-reviewer of #3574: the rows kept their cents) — his job with an invoice owing a dollar or more
  const db = await h.db();
  const mine = (jobId) => db.visits.some((v) => v.jobId === jobId && (v.techId === db.me || (v.assigneeIds ?? []).includes(db.me)));
  const owing = db.invoices.find((i) => i.jobId && i.totalCents - i.paidCents >= 100 && mine(i.jobId));
  h.expect(!!owing, "the demo has a job of mine with an invoice owing a dollar or more");
  await h.seed("octo.role.v1", "tech"); // from a page without the app (CHECKS §9 №12), as spec 468
  await h.go(`/job/${owing.jobId}`);
  await p.getByTestId("job-screen-sections-money").locator("visible=true").click();
  const inv = p.locator('[data-testid^="job-invoice-"]').locator("visible=true");
  await inv.first().waitFor({ timeout: 8000 });
  const invText = (await inv.allInnerTexts()).join(" | ");
  h.expect(/\$\d/.test(invText) && !cents.test(invText), `the job's invoice rows in whole dollars: ${invText.slice(0, 200)}`);
};
