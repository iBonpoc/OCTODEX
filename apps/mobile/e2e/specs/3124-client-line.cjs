const { objMore } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");
/**
 * #3124 В1 (spec 74 §16): the second look of the client card and the job — «Линия работы», switched in «⋯ → Вид», by testID:
 * - «Обычный» is the default: the client's sections strip is there, no line;
 * - «⋯ → Вид: линия работы»: no strip, «Идут» with the job j1 as a row (its current step «шаг N из M»), the look stays after a reload;
 * - the row opens the job in the same look: the money line, the steps (the estimate passed), no sections strip; «‹» back to the client;
 * - «⋯ → Вид: обычный» on the client: the strip again, the line gone — the plain card unchanged.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();

  await h.go("/client/c1");
  await vis("client-header-status").waitFor({ timeout: 8000 });
  h.expect((await count("client-screen-sections")) === 1, "«Обычный» by default: the sections strip");
  h.expect((await count("client-line")) === 0, "«Обычный» by default: no line");
  await settle(p);
  await h.shot(0);

  // «⋯ → Вид: линия работы»
  await objMore(p, "client-screen", "client-look-line");
  await vis("client-line").waitFor({ timeout: 5000 });
  h.expect((await count("client-screen-sections")) === 0, "the line look: no sections strip");
  const row = vis("client-line-job-j1");
  await row.waitFor({ timeout: 5000 });
  h.expect(/Bathroom remodel/.test(await row.innerText()), `«Идут» has the job j1: ${await row.innerText()}`);
  h.expect(/шаг\s\d+\sиз\s\d+|Все шаги закрыты/.test(await row.innerText()), `the row says its step: ${await row.innerText()}`);
  h.expect((await count("client-line-going")) === 1, "the group «Идут»");
  h.expect((await count("client-now")) === 0, "the line look: no «Сейчас» card (its job is a row of «Идут»)");
  h.expect(/Оплачено \$[\d,.]+ · (должен|долга нет)/.test(await vis("client-line-money").innerText()), `the client's money in one line: ${await vis("client-line-money").innerText()}`);
  await settle(p);
  await h.shot(1);

  // the device remembers the look
  h.expect(await p.evaluate(() => localStorage.getItem("octo.client.look.v1")) === "line", "the look is stored on the device");
  await h.go("/client/c1");
  await vis("client-line").waitFor({ timeout: 8000 });
  h.expect((await count("client-screen-sections")) === 0, "after a reload: still the line");

  // the row opens the job in the same look
  await vis("client-line-job-j1").click();
  await p.waitForURL(/\/job\/j1/);
  await vis("job-line").waitFor({ timeout: 8000 });
  h.expect((await count("job-screen-sections")) === 0, "the job in the line look: no sections strip");
  h.expect((await count("job-line-steps")) === 1, "the job's steps");
  h.expect((await count("line-step-estimate-e5")) === 1, "the signed estimate is a step");
  h.expect(/Оплачено \$[\d,.]+ из \$3,420\.00/.test(await vis("job-line-money").innerText()), `the money in one line: ${await vis("job-line-money").innerText()}`);
  await settle(p);
  await h.shot(2);

  // #5130: $42 of the $342 deposit went back — the payment is kept net of it (as the refund writes it): «Оплачено» loses it once
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const j1 = new Set(raw.db.invoices.filter((i) => i.jobId === "j1" && i.status !== "void").map((i) => i.id));
  const paid = raw.db.payments.filter((x) => j1.has(x.invoiceId)).reduce((n, x) => n + x.amountCents, 0);
  const one = raw.db.payments.find((x) => j1.has(x.invoiceId) && x.amountCents > 4200);
  h.expect(!!one, "the demo's job j1 has a payment");
  const came = one.amountCents;
  Object.assign(one, { amountCents: came - 4200, refundedCents: 4200 });
  await h.seed("octo.db.v5", raw);
  await h.go("/job/j1");
  await vis("job-line-money").waitFor({ timeout: 8000 });
  const usd = (c) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  h.expect((await vis("job-line-money").innerText()).includes(`Оплачено ${usd(paid - 4200)} из`), `the refund is taken off once: ${await vis("job-line-money").innerText()}`);
  h.expect((await vis(`line-step-payment-${one.id}`).innerText()).includes(usd(came)), "the payment's step says what came");
  h.expect((await vis(`line-step-refund-${one.id}`).innerText()).includes("$42.00"), "the refund is a step of its own");
  await h.shot("refund");

  // «‹» back to the client (a phone: `hdr-back`; from 820 the trail's crumb of the client), still the line
  await p.locator('[data-testid="hdr-back"], [data-testid="crumb-/client/c1"]').locator("visible=true").first().click();
  await p.waitForURL(/\/client\/c1/);
  await vis("client-line").waitFor({ timeout: 8000 });

  // «⋯ → Вид: обычный»: the plain card again
  await objMore(p, "client-screen", "client-look-line"); // one item: a second press turns the line look off
  await vis("client-screen-sections").waitFor({ timeout: 5000 });
  h.expect((await count("client-line")) === 0, "«Обычный» again: no line");
  h.expect(await p.evaluate(() => localStorage.getItem("octo.client.look.v1")) === "plain", "«Обычный» stored");
};
