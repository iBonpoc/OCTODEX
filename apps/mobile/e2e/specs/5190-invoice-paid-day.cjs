/**
 * e2e 5190 — the day an invoice was paid in full counts the credit (spec 82 §15.9а С46, С47), every view, by testID, on demo j1 / c1:
 * - С46: $2,500.00 of money ten days ago, then «Зачесть» $500.00 from a credit note today: the invoice's card and the list say today, not the money's day;
 * - С47: extra work the final took is told «with the final invoice» on the client's page; an invoice of its own — «a separate invoice».
 */
const { sheetGone } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();

function seeded(raw) {
  const { db } = raw;
  db.jobs = db.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: 300000 } : j));
  db.invoices = db.invoices.filter((i) => i.id === "i5" || i.jobId !== "j1").map((i) => (i.id === "i5" ? { ...i, kind: "final", title: "Final", sentAt: ago(20), totalCents: 300000, paidCents: 250000, creditedCents: 0, paidAt: undefined } : i));
  db.payments = db.payments.map((x) => (x.id === "pay5" ? { ...x, amountCents: 250000, at: ago(10) } : x));
  db.changeOrders = [
    ...(db.changeOrders ?? []).filter((c) => c.jobId !== "j1"),
    { id: "co-5190", jobId: "j1", seq: 1, number: "CO-0090", reason: "One more outlet", lines: [{ id: "l", name: "Outlet", quantity: "1", unitPriceCents: 20000 }], amountCents: 20000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: ago(5), billedInvoiceId: "i5" },
  ];
  db.creditNotes = [{ id: "cn-5190", number: "CN-0090", customerId: "c1", jobId: "j8", changeOrderId: "co-other", amountCents: 50000, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: ago(6) }]; // i18n-old: ok
  db.creditApplications = [];
  // #5406: a note pays another job's invoice within the money received on its own job — j8 brought $1,000.00
  db.invoices.push({ id: "i-5190", number: "INV-5190", customerId: "c1", jobId: "j8", kind: "progress", title: "Stage", totalCents: 100000, subtotalCents: 100000, taxCents: 0, paidCents: 100000, dueDate: ago(15), sentAt: ago(20), paidAt: ago(12) });
  db.payments.push({ id: "p-5190", invoiceId: "i-5190", customerId: "c1", amountCents: 100000, method: "cash", at: ago(12) });
  return raw;
}

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const raw = async () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  await h.go("/today");
  await h.seed(KEY, seeded(await raw()));

  // С46: the credit closes the invoice — by the person's own steps
  await h.go("/credit-note/cn-5190");
  await tid("cn-main").waitFor({ timeout: 8000 });
  await tid("cn-main").click();
  await tid("cn-form").waitFor({ timeout: 4000 });
  if (await p.getByTestId("cn-way-apply").locator("visible=true").count()) await tid("cn-way-apply").click();
  await tid("cn-target").waitFor({ timeout: 3000 });
  await tid("cn-next").getByRole("button").first().click();
  await tid("cn-confirm").waitFor({ timeout: 3000 });
  await tid("cn-do").getByRole("button").first().click();
  await sheetGone(p);
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k)).db.invoices.find((i) => i.id === "i5") || {}).paidCents === 300000, KEY, { timeout: 4000 });
  const { db } = await raw();
  const inv = db.invoices.find((i) => i.id === "i5");
  h.expect(inv.paidAt === db.creditApplications[0].createdAt, `С46 paid on the credit's day (${inv.paidAt})`);

  const words = await p.evaluate(([a, b]) => [a, b].map((x) => new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "America/Los_Angeles" }).format(new Date(x)).replace(/\./g, "")), [inv.paidAt, ago(10)]);
  const day = (w) => new RegExp(`(^|\\D)${w.replace(" ", "\\s")}`);
  await h.go("/invoice/i5");
  await tid("invoice-balance").waitFor({ timeout: 8000 });
  // the days said on the card, the payments' own rows (with their receipt's number) aside
  const head = await p.evaluate(() => [...document.querySelectorAll("*")].filter((e) => !e.children.length && e.getClientRects().length && /\d\s\S+/.test(e.textContent) && !/RCT-/.test(e.textContent)).map((e) => e.textContent).join(" | "));
  h.expect(day(words[0]).test(head) && !day(words[1]).test(head), `С46 the card says ${words[0]}, not ${words[1]}`);
  await h.shot("card");
  await h.go("/invoice");
  await tid("invoice-row-i5").waitFor({ timeout: 8000 });
  await tid("invoice-row-i5").scrollIntoViewIfNeeded();
  const row = await tid("invoice-row-i5").innerText();
  h.expect(day(words[0]).test(row) && !day(words[1]).test(row), `С46 the list says the same day (${row.replace(/\s+/g, " ")})`);
  await h.shot("list");

  // С47: the final took it — the page and the office's card say so
  await h.go("/p/demo-co-5190");
  await tid("cop-job-pay").waitFor({ timeout: 8000 });
  const page = await p.evaluate(() => document.body.innerText);
  h.expect(/with the final invoice/i.test(page) && !/separate invoice/i.test(page), "С47 the client's page: with the final invoice");
  await tid("cop-job-pay").scrollIntoViewIfNeeded();
  await h.shot("page");
  const r = await raw();
  r.db.changeOrders = r.db.changeOrders.map((c) => (c.id === "co-5190" ? { ...c, billedInvoiceId: "gone" } : c));
  await h.seed(KEY, r);
  await h.go("/p/demo-co-5190");
  await tid("cop-job-pay").waitFor({ timeout: 8000 });
  h.expect(/separate invoice/i.test(await p.evaluate(() => document.body.innerText)), "С47 its own invoice, void since: a separate one still");
};
