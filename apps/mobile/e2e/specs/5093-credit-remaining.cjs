/**
 * e2e 5093 — «сумма · оплачено · кредит · остаток» of a job after a credit note is the same everywhere (spec 82 §15.9а), every view, by testID,
 * on demo j1 / c1: the job's head, the client's «Сейчас», the job's statement, the change order and the client's page of it.
 * - its own note (С23): $3,300.00, paid $3,000.00, a credit note of $500.00 waits — «Кредит −$500», left $800, the client is owed $500;
 * - another job's note (С26): $2,500.00 paid by money, $500.00 by a credit of another job — «Кредит $500» with no minus, left $400.
 */
const KEY = "octo.db.v5";

/** the job's money of one case, on the demo's data */
function seeded(raw, which) {
  const own = which === "own";
  const { db } = raw;
  const at = new Date(Date.now() - 86400000).toISOString();
  db.jobs = db.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: own ? 330000 : 340000 } : j));
  db.invoices = db.invoices.map((i) => (i.id === "i5" ? { ...i, kind: "progress", title: "Progress", totalCents: 300000, paidCents: 300000, creditedCents: own ? 0 : 50000 } : i));
  db.payments = db.payments.map((x) => (x.id === "pay5" ? { ...x, amountCents: own ? 300000 : 250000 } : x));
  db.changeOrders = [
    ...(db.changeOrders ?? []).filter((c) => c.jobId !== "j1"),
    { id: "co-5093", jobId: "j1", seq: 1, number: "CO-0093", reason: own ? "Client keeps the old vanity" : "One more outlet", lines: [{ id: "l", name: own ? "Vanity removed" : "Outlet", quantity: "1", unitPriceCents: own ? -80000 : 10000 }], amountCents: own ? -80000 : 10000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: at },
  ];
  const cn = { id: "cn-5093", number: "CN-0093", customerId: "c1", jobId: own ? "j1" : "j8", changeOrderId: own ? "co-5093" : "co-other", amountCents: 50000, taxCents: 0, refundedCents: 0, appliedCents: own ? 0 : 50000, autoCredit: false, status: own ? "open" : "closed", createdAt: at };
  db.creditNotes = [cn];
  db.creditApplications = own ? [] : [{ id: "ca-5093", creditNoteId: cn.id, invoiceId: "i5", amountCents: 50000, createdAt: at }];
  return raw;
}

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => {
    await tid(id).waitFor({ timeout: 8000 });
    await tid(id).scrollIntoViewIfNeeded();
    return (await tid(id).innerText()).replace(/\s+/g, " ");
  };
  const has = (text, parts, where) => {
    for (const x of parts) h.expect(text.includes(x), `${where}: «${x}» (${text})`);
  };
  // nothing of the figures is cut by its cell
  const whole = async (id, where) => {
    const cut = await tid(id).evaluate((el) => [...el.querySelectorAll("*")].filter((x) => !x.children.length && x.textContent && (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 2) && getComputedStyle(x).overflow !== "visible").map((x) => x.textContent));
    h.expect(cut.length === 0, `${where}: nothing is cut (${cut.join(" | ")})`);
  };

  await h.go("/today");
  for (const c of [
    { which: "own", sum: "$3,300", paid: "$3,000", credit: "−$500", left: "$800" },
    { which: "other", sum: "$3,400", paid: "$2,500", credit: "$500", left: "$400" },
  ]) {
    const own = c.which === "own";
    await h.seed(KEY, seeded(await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY), c.which));

    // the job's head: whole dollars; what the client is owed stands beside «Остаток», not instead of it
    await h.go("/job/j1");
    const head = await flat("job-now");
    has(head, [c.sum, `Оплачено ${c.paid}`, `Кредит ${c.credit}`, `Остаток ${c.left}`, ...(own ? ["Клиенту $500"] : [])], `${c.which}, the job's head`);
    h.expect(own || !head.includes("Клиенту"), `${c.which}: nothing owed to the client (${head})`);
    await h.shot(`${c.which}-head`);

    // the statement in its invoices
    await tid("job-screen-sections-invoices").scrollIntoViewIfNeeded();
    await tid("job-screen-sections-invoices").click();
    has(await flat("statement-paid"), [`${c.paid}.00`], `${c.which}, the statement`);
    has(await flat("statement-credit"), ["Кредит", `${c.credit}.00`], `${c.which}, the statement`);
    has(await flat("statement-remaining"), [`${c.left}.00`], `${c.which}, the statement`);
    await h.shot(`${c.which}-statement`);

    // the client's «Сейчас»: four figures, two by two
    await h.go("/client/c1");
    has(await flat("client-now-trio"), [c.sum, `Оплачено ${c.paid}`, `Кредит ${c.credit}`, `Остаток ${c.left}`], `${c.which}, the client card`);
    await whole("client-now-trio", `${c.which}, the client card`);
    await h.shot(`${c.which}-client`);

    // the change order: the office's card, then the client's page in the client's language
    await h.go("/change-order/co-5093");
    has(await flat("co-job-paid"), [`${c.paid}.00`], `${c.which}, the change order`);
    has(await flat("co-job-credited"), ["Кредит", `${c.credit}.00`], `${c.which}, the change order`);
    has(await flat("co-job-left"), [`${c.left}.00`], `${c.which}, the change order`);
    if (own) has(await flat("co-job-credit"), ["Клиенту причитается", "$500.00"], "own, the change order");
    else h.expect((await p.getByTestId("co-job-credit").locator("visible=true").count()) === 0, "another job's note: nothing due by this change order");
    await h.shot(`${c.which}-change-order`);

    await h.go("/p/demo-co-5093");
    has(await flat("cop-job-pay"), [`Paid ${c.paid}.00`, `Credit ${c.credit}.00`, `Left to pay ${c.left}.00`, ...(own ? ["Credit due to you $500.00"] : [])], `${c.which}, the client's page`);
    await h.shot(`${c.which}-page`);
  }

  // refunded: the figures stay, nothing is due any more (С24)
  const raw = seeded(await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY), "own");
  // and one more minus waits for the answer (С29): only its own part is promised, not the earlier note again
  raw.db.changeOrders.push({ id: "co-5093-w", jobId: "j1", seq: 2, number: "CO-0094", lines: [{ id: "l", name: "Tile removed", quantity: "1", unitPriceCents: -90000 }], amountCents: -90000, taxCents: 0, status: "sent" });
  raw.db.creditNotes = raw.db.creditNotes.map((n) => ({ ...n, refundedCents: 50000, status: "closed" }));
  await h.seed(KEY, raw);
  await h.go("/p/demo-co-5093");
  const page = await flat("cop-job-pay");
  has(page, ["Credit −$500.00", "Left to pay $800.00"], "refunded, the client's page");
  h.expect(!page.includes("Credit due"), `refunded: nothing due (${page})`);
  await h.go("/p/demo-co-5093-w");
  has(await flat("cop-job-pay"), ["Paid $3,000.00", "Credit −$600.00", "Left to pay, if approved $0.00", "Credit due to you for this extra work, if approved $100.00"], "waiting, the client's page");
  await h.shot("waiting-page");
  await h.go("/change-order/co-5093-w");
  has(await flat("co-job-credit"), ["Причитается за эти доп. работы, если согласуют", "$100.00"], "waiting, the office's card");
  await whole("co-job-credit", "waiting, the office's card");
  await h.go("/job/j1");
  const head = await flat("job-now");
  h.expect(head.includes("Остаток $800") && !head.includes("Клиенту"), `refunded: the head (${head})`);
};

exports.seeded = seeded;
