// #5406 (spec 82 §15.9а): the phone offers no more than the server takes. $3,000.00 came on the job, $2,700.00 went back, $500.00 is to give
// back: another job's invoice may take $300.00, and the sheet says why; a sum above it is an error at the field and stays typed. Then nothing
// is free: the invoice is not in the list, the payment's receipt says why there is no «Вернуть». $500.00 credited elsewhere — a refund up to $2,500.00
const { pressEscUntilClosed, sheetGone } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");
const { rcptAct } = require("../receiptMenu.cjs");
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");
  const input = (id) => p.locator(`[data-testid="${id}"] input:visible, input[data-testid="${id}"]:visible`).first();
  // the sheet has come to its place
  const shot = async (name) => { await settle(p); await h.shot(name); };
  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const { db } = raw;
  const at = (n) => new Date(Date.now() - n * 86400000).toISOString();
  const left = { ...db.payments.find((x) => x.id === "pay5"), amountCents: 30000, refundedCents: 270000 };
  db.jobs = db.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: 330000, estimateId: undefined, taxEnabled: false } : j));
  db.invoices = db.invoices.filter((i) => i.customerId !== "c1" || i.id === "i5").map((i) => (i.id === "i5" ? { ...i, kind: "progress", title: "Stage", totalCents: 300000, paidCents: 300000, sentAt: at(20), paidAt: at(19) } : i));
  db.invoices.push({ id: "i-5480", number: "INV-5480", customerId: "c1", jobId: "j-other", kind: "standalone", title: "Repair", totalCents: 50000, subtotalCents: 50000, taxCents: 0, paidCents: 0, dueDate: at(-10), sentAt: at(1) });
  db.payments = db.payments.map((x) => (x.id === "pay5" ? left : x));
  db.creditNotes = [{ id: "cn-t", number: "CN-0091", customerId: "c1", jobId: "j1", changeOrderId: "co-t", amountCents: 50000, taxCents: 0, refundedCents: 0, refundSentCents: 0, payBack: false, appliedCents: 0, autoCredit: false, status: "open", createdAt: at(2) }];
  db.creditApplications = [];
  db.creditRefunds = [];
  await h.seed(KEY, raw);

  await h.go("/credit-note/cn-t");
  await tid("cn-main").click();
  await tid("cn-form").waitFor({ timeout: 5000 });
  const form = await flat("cn-form");
  h.expect(/Можно зачесть \$300\.00/.test(form) && /Сумма \(до \$300\.00\)/.test(form), `no more than the job's money (${form})`);
  h.expect(/Не больше \$300\.00/.test(await flat("cn-free")), "the sheet says why");
  await shot("limit");
  await input("cn-amount").fill("300.01");
  await tid("cn-next").getByRole("button").click();
  await p.getByText("Больше нельзя: до $300.00").first().waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("cn-confirm").count()) === 0, "a cent more: the confirmation does not open");
  h.expect(/300\.01/.test(await input("cn-amount").inputValue()), "the typed sum stays");
  await input("cn-amount").fill("300");
  await tid("cn-next").getByRole("button").click();
  await tid("cn-do").getByRole("button").click();
  await sheetGone(p);
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.invoices.find((i) => i.id === "i-5480").creditedCents === 30000, KEY);
  h.expect((await h.db()).creditNotes[0].appliedCents === 30000, "$300.00 is credited, $200.00 waits");

  // nothing is free any more: the invoice still owes $200.00 and is not offered
  await tid("cn-main").click();
  await tid("cn-form").waitFor({ timeout: 5000 });
  const none = await flat("cn-form");
  h.expect(!/INV-5480/.test(none) && /Свободных денег по этой работе нет/.test(await flat("cn-free")), `not offered, said why (${none})`);
  await shot("none");
  await pressEscUntilClosed(p);
  await h.go("/receipt/pay5");
  await tid("rcpt-no-refund").waitFor({ timeout: 5000 });
  h.expect(/уже зачтены в другой счёт/.test(await flat("rcpt-no-refund")), "the receipt says why it is not refunded");
  await shot("receipt");

  // $3,000.00 came, the note of $500.00 is credited elsewhere: an ordinary refund — $2,500.00 at most
  await h.go("/today");
  const next = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  next.db.payments = next.db.payments.map((x) => (x.id === "pay5" ? { ...x, amountCents: 300000, refundedCents: undefined } : x));
  next.db.creditNotes = [{ ...next.db.creditNotes[0], appliedCents: 50000, status: "closed" }];
  await h.seed(KEY, next);
  await h.go("/receipt/pay5");
  await rcptAct(p, "refund");
  await tid("refund-form").waitFor({ timeout: 5000 });
  h.expect(/2,?500\.00/.test(await flat("refund-form")) && /уже зачтены в другой счёт/.test(await flat("refund-why")), `the refund: $2,500.00 at most, said why (${await flat("refund-form")})`);
  await shot("refund");
};
