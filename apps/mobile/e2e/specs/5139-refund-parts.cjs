/**
 * e2e 5139 — a refund given back in parts (spec 82 §15.9а С67; #5139, #5161 part 3), every view, by testID, on demo j1 / c1: $1,000.00 paid by
 * card; change order №1 −$300.00 left a credit note — $30.00 handed over in cash, $120.00 sent to the card, $150.00 left.
 * - the note's card: «Надо вернуть» $300.00, «Отдали наличными», «Отправили на карту» with the bank's days, «Осталось вернуть» $150.00;
 * - «Вернём деньгами»: the status «Ждёт возврата», the main step is «Вернуть $150.00» and the sheet is the refund alone;
 * - the client's page: returned and sent apart, the company will pay the rest back.
 */
const { MODAL, pressEscUntilClosed, sheetGone, waited } = require("../sheet.cjs");

const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => {
    await tid(id).waitFor({ timeout: 8000 });
    return (await tid(id).innerText()).replace(/\s+/g, " ");
  };
  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const { db } = raw;
  const at = (n) => new Date(Date.now() - n * 86400000).toISOString();
  db.jobs = db.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: 70000 } : j));
  db.invoices = db.invoices.map((i) => (i.id === "i5" ? { ...i, kind: "final", title: "Final", totalCents: 100000, paidCents: 100000, sentAt: at(20), paidAt: at(19) } : i));
  db.payments = db.payments.map((x) => (x.id === "pay5" ? { ...x, method: "card", reference: "pi_e2e5161", amountCents: 85000, refundedCents: 15000 } : x));
  db.changeOrders = [...(db.changeOrders ?? []).filter((c) => c.jobId !== "j1"), { id: "co-5161", jobId: "j1", seq: 1, number: "CO-0091", lines: [{ id: "l", name: "Vanity removed", quantity: "1", unitPriceCents: -30000 }], amountCents: -30000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: at(5) }];
  db.creditNotes = [{ id: "cn-5161", number: "CN-0091", customerId: "c1", jobId: "j1", changeOrderId: "co-5161", amountCents: 30000, taxCents: 0, refundedCents: 15000, refundSentCents: 12000, payBack: false, appliedCents: 0, autoCredit: false, status: "open", createdAt: at(5) }]; // i18n-old: ok
  db.creditApplications = [];
  db.creditRefunds = [
    { id: "r-cash", creditNoteId: "cn-5161", amountCents: 3000, method: "cash", sent: false, at: at(4), createdBy: db.me },
    { id: "r-card", creditNoteId: "cn-5161", amountCents: 12000, method: "card", sent: true, at: at(3), createdBy: db.me },
  ];
  await h.seed(KEY, raw);

  await h.go("/credit-note/cn-5161");
  h.expect((await flat("cn-due")).includes("$300.00"), "С67 «Надо вернуть» $300.00");
  const cash = await flat("cn-refund-r-cash");
  h.expect(/Отдали наличными/.test(cash) && cash.includes("$30.00") && /отметили вы/.test(cash), `С67 handed over in cash (${cash})`);
  const card = await flat("cn-refund-r-card");
  h.expect(/Отправили на карту/.test(card) && card.includes("$120.00") && /5–10 рабочих дней/.test(card), `С67 sent to the card, the bank's days (${card})`);
  h.expect((await flat("cn-card-left")).includes("$150.00"), "С67 «Осталось вернуть» $150.00");
  h.expect(!/Вернули|Возвращено/.test(await flat("cn-screen")), "С67 never «returned» of money sent by Stripe");
  await h.shot("card");

  await tid("cn-payback").click();
  const marked = () => p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k))?.db?.creditNotes ?? []).some((n) => n.id === "cn-5161" && n.payBack === true && n.autoCredit === false), KEY, { timeout: 4000 });
  h.expect(await waited(marked()), "С67 «Вернём деньгами» is kept");
  h.expect(await waited(tid("cn-screen").getByText("Ждёт возврата").waitFor({ timeout: 4000 })), "С67 the status: «Ждёт возврата»");
  h.expect((await flat("cn-main")).includes("Вернуть $150.00"), "С67 the main step: «Вернуть $150.00»");
  await tid("cn-main").click();
  h.expect(await waited(tid("cn-source").waitFor({ timeout: 6000 })), "С67 the sheet opens on the refund");
  h.expect((await p.getByTestId("cn-way").locator("visible=true").count()) === 0, "С67 the refund alone — the credit is in «⋯»");
  await pressEscUntilClosed(p, p.locator(MODAL).last());
  await sheetGone(p);

  await h.go("/p/demo-co-5161");
  const table = await flat("cop-job-pay");
  h.expect(/Returned to you \$30\.00/.test(table) && /Sent to your card or account \$120\.00/.test(table), `С67 /p/: returned and sent apart (${table})`);
  h.expect(!/Left to pay/.test(table), `С67 /p/: no «left to pay $0.00» beside the money owed (${table})`);
  const memo = await flat("cop-credit");
  h.expect(/\$150\.00 — the company will pay it back to you/.test(memo) && !/\$30\.00|\$120\.00/.test(memo), `С67 /p/: the card says only what is left (${memo})`);
  h.expect((await p.getByTestId("cop-job-how").locator("visible=true").count()) === 0, "С67 /p/: nothing about invoices");
  await tid("cop-credit").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await h.shot("page");
};
