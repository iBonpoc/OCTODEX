/**
 * e2e 5139 — the credit notes of a job, every view, by testID (spec 82 §15.9а; #5139, #5144), on demo j1 / c1: $1,000.00 paid in full; change
 * order №1 −$300.00 left a note — $30.00 given back, $120.00 on its way, $150.00 left; №2 −$100.00 left its own note.
 * - the note's card and the client's page of №1: «Возвращено $30.00» and «Возврат в пути $120.00», what is left as before;
 * - the change order №2 and the client's page of it: its own $100.00 and, apart, $150.00 of the earlier one.
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => {
    await tid(id).waitFor({ timeout: 8000 });
    await tid(id).evaluate((e) => e.scrollIntoView({ block: "center" }));
    return (await tid(id).innerText()).replace(/\s+/g, " ");
  };
  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const { db } = raw;
  const at = (n) => new Date(Date.now() - n * 86400000).toISOString();
  db.jobs = db.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: 60000 } : j));
  db.invoices = db.invoices.map((i) => (i.id === "i5" ? { ...i, kind: "final", title: "Final", totalCents: 100000, paidCents: 100000, sentAt: at(20), paidAt: at(19) } : i));
  db.payments = db.payments.map((x) => (x.id === "pay5" ? { ...x, amountCents: 97000, refundedCents: 3000 } : x));
  const co = (n, cents, days) => ({ id: `co-5139-${n}`, jobId: "j1", seq: n, number: `CO-009${n}`, lines: [{ id: "l", name: "Vanity removed", quantity: "1", unitPriceCents: cents }], amountCents: cents, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: at(days) });
  db.changeOrders = [...(db.changeOrders ?? []).filter((c) => c.jobId !== "j1"), co(1, -30000, 10), co(2, -10000, 5)];
  const cn = (n, cents, x) => ({ id: `cn-5139-${n}`, number: `CN-009${n}`, customerId: "c1", jobId: "j1", changeOrderId: `co-5139-${n}`, amountCents: cents, taxCents: 0, refundedCents: 0, refundPendingCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: at(5), ...x });
  db.creditNotes = [cn(1, 30000, { refundedCents: 15000, refundPendingCents: 12000 }), cn(2, 10000)];
  db.creditApplications = [];
  await h.seed(KEY, raw);

  await h.go("/credit-note/cn-5139-1");
  // the id is on the sum: the word beside it is read with its row
  const row = async (id) => {
    await flat(id);
    return (await tid(id).locator("xpath=..").innerText()).replace(/\s+/g, " ");
  };
  h.expect(/Возвращено \$30\.00/.test(await row("cn-refunded")), "the note: given back $30.00");
  h.expect(/Возврат в пути \$120\.00/.test(await row("cn-on-way")), "the note: on its way $120.00");
  h.expect((await flat("cn-card-left")).includes("$150.00"), "the note: $150.00 left, as before");
  await h.shot("note");

  await h.go("/p/demo-co-5139-1");
  h.expect(/Credit total \$300\.00/.test(await flat("cop-credit-total")), "/p/ №1: the credit first");
  h.expect(/Refunded \$30\.00/.test(await flat("cop-credit-refunded")), "/p/ №1: refunded, in the client's language");
  h.expect(/Refund on its way \$120\.00/.test(await flat("cop-credit-on-way")), "/p/ №1: on its way");
  h.expect(/Still due to you \$150\.00/.test(await flat("cop-credit-owed")), "/p/ №1: what is still theirs — the last");
  await h.shot("page-refund");

  await h.go("/change-order/co-5139-2");
  h.expect((await flat("co-job-credit")).includes("$100.00"), "№2: its own $100.00");
  h.expect(/Уже возвращено или в пути \$150\.00/.test(await flat("co-job-credit-gone")), "№2: what is gone — $150 + $100 + $150 = $400");
  h.expect(/По прежним доп\. работам клиенту причитается \$150\.00/.test(await flat("co-job-credit-earlier")), "№2: $150.00 of the earlier one, apart");
  await h.shot("change-order");

  await h.go("/p/demo-co-5139-2");
  h.expect(/\$150\.00/.test(await flat("cop-job-credit-gone")) && /\$100\.00/.test(await flat("cop-job-due")), "/p/ №2: the lines add up to $400.00");
  h.expect(/Credit due to you for earlier extra work \$150\.00/.test(await flat("cop-job-due-earlier")), "/p/ №2: $150.00 of the earlier one");
  await h.shot("page-earlier");
};
