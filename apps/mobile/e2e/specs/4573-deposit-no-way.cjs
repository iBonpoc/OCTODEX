/**
 * e2e 4573 — #4573: the deposit on the estimate — no way of payment is picked beforehand (it was «card»: one press wrote a card payment
 * that never happened). «Записать депозит» without a way records nothing and leads to «Способ»; with a card the screen says that the app
 * charges nothing; the deposit is recorded the way that was picked. The card with «Записать депозит» is the panel beside the list (1280);
 * on 390 / 820 the estimate's own screen has none — nothing there records a deposit by itself. The invoice's sheet — e2e 80, the visit — e2e 230.
 */
const DB_KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  // the demo's signed estimate, its deposit not taken, no job yet (test prices)
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const e = raw.db.estimates.find((x) => x.id === "e5");
  delete e.depositPaidAt;
  e.depositCents = e.depositCents || 5000;
  raw.db.jobs = raw.db.jobs.filter((j) => j.estimateId !== "e5");
  await h.seed(DB_KEY, raw);
  const est = async () => (await h.db()).estimates.find((x) => x.id === "e5");

  await h.go("/estimates?open=e5");
  if (h.layout.width < 1280) {
    await p.waitForURL(/\/estimate\/e5/, { timeout: 8000 });
    await tid("est-plan").or(p.getByText("Bathroom remodel").locator("visible=true").first()).first().waitFor({ timeout: 8000 });
    h.expect((await p.getByTestId("est-record-deposit").count()) === 0 && !(await est()).depositPaidAt, "the estimate's own screen: no deposit is recorded");
    return;
  }
  await tid("est-deposit-method-button").waitFor({ timeout: 8000 });
  h.expect(!/Карта/.test(await tid("est-deposit-method-button").innerText()), "no way is picked beforehand");
  await tid("est-record-deposit").click();
  await p.getByText("Выберите способ оплаты", { exact: true }).locator("visible=true").first().waitFor({ timeout: 3000 });
  h.expect(!(await est()).depositPaidAt, "without a way nothing is recorded");
  await h.shot("no-way");

  await tid("est-deposit-method-button").click();
  await tid("est-deposit-method-card").click();
  await tid("est-deposit-method-card-note").waitFor({ timeout: 3000 });
  h.expect(/деньги не списывает/.test(await tid("est-deposit-method-card-note").innerText()), "a card: the app charges nothing");
  h.expect((await p.getByText("Выберите способ оплаты", { exact: true }).locator("visible=true").count()) === 0, "the error goes with the choice");
  await h.shot("card");
  await tid("est-record-deposit").click();
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates?.find((x) => x.id === "e5")?.depositPaidAt, DB_KEY, { timeout: 5000 });
};
