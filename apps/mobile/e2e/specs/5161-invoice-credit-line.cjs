/**
 * e2e 5161 — after a credit note the sums add up (spec 82 §15.9а, #5161), every view, by testID. The job $3,300.00 (the estimate $3,800.00,
 * change order №1 −$500.00), invoiced $3,000.00, the credit note $500.00, the final $800.00:
 * - the invoice's screen: the parts, «Минус INV-…» −$3,000.00 (opens that invoice), «Снято с прежних счетов» +$500.00 — together $800.00;
 * - the tech sees no sums of the job: neither the parts nor the credit (#5146);
 * - the client's page (/p/): under the job's sum «Reduced after invoicing» +$500.00 — $3,800.00, as the invoices below.
 */
const { waited } = require("../sheet.cjs");

const cents = (s) => {
  const m = s.match(/([−+]?)\$([\d,]+(?:\.\d\d)?)/);
  return m ? (m[1] === "−" ? -1 : 1) * Math.round(Number(m[2].replace(/,/g, "")) * 100) : NaN;
};

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const TOKEN = "demo0handyman0estimate0000000001";

  await h.go("/invoice/i2");
  await h.seed("octo.e2e.noop", 1);
  await p.evaluate((tok) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const d = raw.db;
    const e = d.estimates.find((x) => x.token === tok);
    const at = (n) => new Date(Date.now() - n * 86400000).toISOString();
    e.status = "approved";
    e.approval = { optionId: e.doc.options[0].id, addonIds: [], signerName: "Client", signature: "", at: at(40), channel: "portal", totalCents: 380000, depositCents: 0 };
    d.jobs = [...d.jobs.filter((j) => j.id !== "e2e-j"), { id: "e2e-j", customerId: e.customerId, propertyId: e.propertyId, title: e.title, status: "scheduled", amountCents: 330000, estimateId: e.id }];
    d.changeOrders = [...(d.changeOrders ?? []), { id: "e2e-co", jobId: "e2e-j", seq: 1, number: "CO-0009", lines: [], amountCents: -50000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: at(10) }];
    d.creditNotes = [...(d.creditNotes ?? []), { id: "e2e-cn", number: "CN-0009", customerId: e.customerId, jobId: "e2e-j", changeOrderId: "e2e-co", amountCents: 50000, taxCents: 0, refundedCents: 50000, appliedCents: 0, autoCredit: false, status: "closed", createdAt: at(10) }]; // i18n-old: ok
    const inv = (x) => ({ customerId: e.customerId, jobId: "e2e-j", dueDate: at(-10).slice(0, 10), ...x });
    d.invoices = [
      ...d.invoices,
      inv({ id: "e2e-p1", kind: "progress", number: "INV-0901", title: "Progress", totalCents: 300000, paidCents: 300000, sentAt: at(30), paidAt: at(29) }),
      inv({ id: "e2e-fin", kind: "final", number: "INV-0902", title: "Final", totalCents: 80000, paidCents: 0, sentAt: at(1) }),
    ];
    // his visit on the job: the tech opens its invoice
    d.visits = [...d.visits, { id: "e2e-v", jobId: "e2e-j", techId: d.me, assigneeIds: [d.me], start: at(-2), durationMin: 60, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0 }];
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, TOKEN);

  await h.go("/invoice/e2e-fin");
  await tid("invoice-parts").waitFor({ timeout: 8000 });
  // the whole block above the bottom bar
  await tid("invoice-parts-total").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await h.shot("invoice");
  let sum = 0;
  for (const id of ["invoice-part-base", "invoice-part-co-e2e-co", "invoice-less-e2e-p1", "invoice-credit"]) sum += cents(await tid(id).innerText());
  h.expect(sum === 80000, `the rows give the invoice's $800.00 (${sum})`);
  h.expect(cents(await tid("invoice-parts-total").innerText()) === 80000, "their total — the invoice's sum");
  const credit = await tid("invoice-credit").innerText();
  h.expect(/Снято с прежних счетов/.test(credit) && credit.includes("+$500.00"), `the credit's word and sign (${credit})`);
  h.expect(/Минус INV-0901/.test(await tid("invoice-less-e2e-p1").innerText()), "the invoice before it, by its number");
  await tid("invoice-less-e2e-p1").click();
  h.expect(await waited(p.waitForURL(/\/invoice\/e2e-p1/, { timeout: 4000 })), "its row opens that invoice");
  await tid("invoice-parts").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("invoice-credit").locator("visible=true").count()) === 0, "a progress invoice has no such line");

  await h.go(`/p/${TOKEN}`);
  await tid("portal-contract-parts").waitFor({ timeout: 8000 });
  await tid("portal-contract-parts").scrollIntoViewIfNeeded();
  await h.shot("portal");
  const line = await tid("portal-part-credit").innerText();
  h.expect(/Reduced after invoicing/.test(line) && line.includes("+$500.00"), `/p/: in the client's words (${line})`);
  h.expect(cents(await tid("portal-part-total").innerText()) + cents(line) === 380000, "/p/: the job's sum + the credit = the invoices $3,800.00");
  h.expect(cents(await tid("portal-part-invoiced").innerText()) === 380000, "/p/: and it is said");

  // the rows would not give the invoice ($900.00 against at most $800.00), or sales on another's deal: the parts alone, no made-up sum
  const change = async (fn) => {
    const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    fn(raw.db);
    await h.seed("octo.db.v5", raw);
  };
  const partsAlone = async (what) => {
    await h.go("/invoice/e2e-fin");
    await tid("invoice-parts").waitFor({ timeout: 8000 });
    for (const id of ["invoice-credit", "invoice-less-e2e-p1", "invoice-parts-total"]) h.expect((await p.getByTestId(id).count()) === 0, `${what}: no ${id}`);
  };
  await change((d) => { d.invoices.find((i) => i.id === "e2e-fin").totalCents = 90000; });
  await partsAlone("the rows do not add up");
  await change((d) => { d.invoices.find((i) => i.id === "e2e-fin").totalCents = 80000; d.jobs.find((j) => j.id === "e2e-j").moneyHidden = true; });
  await h.seed("octo.role.v1", "sales");
  await partsAlone("sales, another's deal");

  // the tech sees no sums of the job (#5146): neither the parts nor the credit
  await h.seed("octo.role.v1", "tech");
  await h.go("/invoice/e2e-fin");
  h.expect(await waited(tid("invoice-balance").waitFor({ timeout: 8000 })), "the tech opens the invoice");
  for (const id of ["invoice-parts", "invoice-credit", "invoice-less-e2e-p1", "invoice-parts-total"]) h.expect((await p.getByTestId(id).count()) === 0, `the tech: no ${id}`);
};
