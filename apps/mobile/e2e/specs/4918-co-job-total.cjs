/**
 * e2e 4918 — the card «Доп. работы №N»: «Из чего сумма работы» (#4918 PR Б; CA B&P §7159 — the change in price and its effect
 * on the payment schedule), every view, by testID:
 * - approved (the demo's co-demo-1 of j4): the estimate, this one +$180.00, «Новая сумма работы» = the estimate + this one;
 *   nothing paid — no «Оплачено / Осталось» (the new total twice); «Как оплачивается разница: …» under the group;
 * - a draft after it (seq 2): the approved one before it opens its own card; «Новая сумма работы, если согласуют», «Если
 *   согласуют, …» — the office's words, never the client's «согласуете»;
 * - the tech: no block (no sums).
 */
const KEY = "octo.db.v5";
const cents = (s) => Math.round(Number(String(s).replace(/[^\d.]/g, "")) * 100);

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const valueOf = async (id) => {
    const m = (await tid(id).innerText()).match(/[−+]?\$[\d,]+\.\d\d/g);
    return m ? m[m.length - 1] : "";
  };

  await h.go("/change-order/co-demo-1");
  await tid("co-job-total").waitFor({ timeout: 6000 });
  h.expect((await valueOf("co-job-total-this")) === "+$180.00", `this one: +$180.00 (${await valueOf("co-job-total-this")})`);
  const base = cents(await valueOf("co-job-total-base"));
  const total = cents(await valueOf("co-job-total-total"));
  h.expect(base > 0 && total === base + 18000, `the new total = the estimate + this one (${base} + 18000 = ${total})`);
  h.expect(/Новая сумма работы/.test(await tid("co-job-total-total").innerText()) && !/если/.test(await tid("co-job-total-total").innerText()), "approved: «Новая сумма работы», no «если»");
  // nothing paid yet: no «Оплачено / Осталось» — it would be the new total twice (design / crm review)
  for (const id of ["co-job-paid", "co-job-left", "co-job-credit"]) h.expect((await p.getByTestId(id).locator("visible=true").count()) === 0, `nothing paid: no ${id}`);
  h.expect(/^Как оплачивается разница: /.test(await tid("co-job-total-how").innerText()), `how the difference is paid (${await tid("co-job-total-how").innerText()})`);
  await h.shot("approved");

  // a draft after it — the store's state written from a page without the app (h.seed, CHECKS §9 №12)
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    // j4 is closed in the demo (a closed job takes no change order): open it again, so the draft can be agreed
    raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j4" ? { ...j, status: "scheduled" } : j));
    raw.db.changeOrders.push({ id: "co-e2e-4918", jobId: "j4", seq: 2, number: "CO-0002", lines: [{ id: "l", name: "Trim touch-up", quantity: "2", unitPriceCents: 4500 }], amountCents: 9000, taxCents: 0, status: "draft" });
    await h.seed(KEY, raw);
  }
  await h.go("/change-order/co-e2e-4918");
  await tid("co-job-total").waitFor({ timeout: 6000 });
  h.expect((await valueOf("co-job-total-co-co-demo-1")) === "+$180.00" && (await valueOf("co-job-total-this")) === "+$90.00", "the approved one before it, then this one");
  h.expect(cents(await valueOf("co-job-total-total")) === total + 9000, "the new total, if approved = the job's sum + this one");
  const totalText = await tid("co-job-total-total").innerText();
  h.expect(/если согласуют/.test(totalText) && !/согласуете/.test(totalText), `the office's words: «если согласуют» (${totalText})`);
  const how = await tid("co-job-total-how").innerText();
  h.expect(/^Если согласуют, разница оплачивается: /.test(how), `waiting: «Если согласуют, …» (${how})`);
  await h.shot("draft");
  // the approved one before it opens its own card (an earlier part, not this screen)
  await tid("co-job-total-co-co-demo-1").click();
  await p.waitForURL(/\/change-order\/co-demo-1/, { timeout: 6000 });
  await tid("co-job-total-this").waitFor({ timeout: 6000 });
  // its own card: as of its approval — this one +$180.00, the draft after it not counted, no row of an earlier one
  h.expect((await valueOf("co-job-total-this")) === "+$180.00" && cents(await valueOf("co-job-total-total")) === total, "the earlier one's own card, its own total");
  h.expect((await p.getByTestId("co-job-total-co-co-demo-1").locator("visible=true").count()) === 0, "no row of itself as an earlier part");

  // the tech: no sums — no block
  await h.seed("octo.role.v1", "tech");
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.changeOrders.push({ id: "co-e2e-4918-tech", jobId: "j1", seq: 1, number: "CO-0003", lines: [{ id: "l", name: "Outlet install", quantity: "3", unitPriceCents: 9000 }], amountCents: 27000, taxCents: 0, status: "approved", approvalMethod: "manual" });
    await h.seed(KEY, raw);
  }
  await h.go("/change-order/co-e2e-4918-tech");
  await tid("co-lines").waitFor({ timeout: 6000 });
  h.expect((await p.getByTestId("co-job-total").locator("visible=true").count()) === 0, "the tech: no «Из чего сумма работы»");
};
