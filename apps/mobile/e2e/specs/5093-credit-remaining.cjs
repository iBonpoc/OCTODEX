/**
 * e2e 5093 — «сумма · оплачено · кредит · остаток» of a job after a credit note is the same everywhere (spec 82 §15.9а), every view, by testID,
 * on demo j1 / c1: the job's head, the client's money card, the job's statement, the change order and the client's page of it.
 * - its own note (С23): $3,300.00, paid $3,000.00, a credit note of $500.00 waits — «Кредит выдан +$500», left $800, the client is owed $500;
 * - another job's note (С26): $2,500.00 paid by money, $500.00 by a credit of another job — «Кредит зачтён −$500», left $400.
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
  const cn = { id: "cn-5093", number: "CN-0093", customerId: "c1", jobId: own ? "j1" : "j8", changeOrderId: own ? "co-5093" : "co-other", amountCents: 50000, taxCents: 0, refundedCents: 0, appliedCents: own ? 0 : 50000, autoCredit: false, status: own ? "open" : "closed", createdAt: at }; // i18n-old: ok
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
    { which: "own", sum: "$3,300", paid: "$3,000", word: "Осталось вернуть", credit: "$500", left: "$800" },
    { which: "other", sum: "$3,400", paid: "$2,500", word: "Зачли с другой работы", credit: "$500", left: "$400" },
  ]) {
    const own = c.which === "own";
    await h.seed(KEY, seeded(await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY), c.which));

    // the job's head: whole dollars; what the client is owed stands beside what is left, not instead of it
    await h.go("/job/j1");
    const head = await flat("job-now");
    has(head, [c.sum, `Оплачено ${c.paid}`, `${c.word} ${c.credit}`, `Осталось получить ${c.left}`, ...(own ? ["Осталось вернуть $500"] : [])], `${c.which}, the job's head`);
    h.expect(own || !/осталось вернуть/i.test(head), `${c.which}: nothing owed to the client (${head})`);
    await h.shot(`${c.which}-head`);

    // the statement in its invoices
    await tid("job-screen-sections-money").scrollIntoViewIfNeeded();
    await tid("job-screen-sections-money").click();
    has(await flat("statement-paid"), [`${c.paid}.00`], `${c.which}, the statement`);
    has(await flat("statement-sum"), ["Сумма работы", `${c.sum}.00`], `${c.which}, the statement`);
    // #5161: its own words — money of another job; not given back yet — no line, only «Осталось вернуть»
    if (own) h.expect((await p.getByTestId("statement-credit").locator("visible=true").count()) === 0, "own, the statement: nothing given back yet");
    else {
      has(await flat("statement-credit"), ["Зачли с другой работы", "$500.00"], "other, the statement");
      // the sum stands on one line beside a long word («−» was left alone on 390)
      const sumH = await tid("statement-credit").getByText(new RegExp(`500\\.00$`)).last().evaluate((el) => el.getClientRects().length > 1 || el.getBoundingClientRect().height > 30);
      h.expect(!sumH, "other: the credit's sum is not broken into two lines");
    }
    // #5105: «Осталось получить» is said once on the job card — the sum's card above (checked in the head), not in the statement again
    h.expect((await p.getByTestId("statement-remaining").locator("visible=true").count()) === 0, `${c.which}: no «Остаток» row in the statement`);
    if (own) has(await flat("statement-owed"), ["Осталось вернуть", "$500.00"], "own, the statement");
    else h.expect((await p.getByTestId("statement-owed").count()) === 0, "other: nothing owed in the statement");
    await h.shot(`${c.which}-statement`);

    // the client's «Сейчас»: four figures, two by two on the phone, one row from 820
    await h.go("/client/c1");
    // #5105: on the client card these are one card — the figure «осталось получить», the rest at its right, what is owed under it
    has(await flat("client-sum-aside"), [`Новая цена ${c.sum}`, `Оплачено ${c.paid}`, ...(own ? [] : [`${c.word} ${c.credit}`])], `${c.which}, the client card`);
    has(await flat("client-sum-figure"), [c.left], `${c.which}, the client card`);
    const card = await flat("client-sum");
    if (own) has(card, ["Осталось вернуть $500"], "own, the client card");
    else h.expect(!/клиенту/i.test(card), `other: nothing owed on the client card (${card})`);
    await whole("client-sum", `${c.which}, the client card`);
    await h.shot(`${c.which}-client`);

    // the change order: the office's card, then the client's page in the client's language
    await h.go("/change-order/co-5093");
    has(await flat("co-job-paid"), [`${c.paid}.00`], `${c.which}, the change order`);
    // #5161: what became of the credit in its own words; not given back yet — no line of it, only «Осталось вернуть»
    if (own) h.expect((await p.getByTestId("co-job-credited").locator("visible=true").count()) === 0, "own, the change order: nothing given back yet");
    else has(await flat("co-job-credited"), ["Зачли с другой работы", "$500.00"], "other, the change order");
    has(await flat("co-job-left"), [`${c.left}.00`], `${c.which}, the change order`);
    if (own) has(await flat("co-job-credit"), ["Осталось вернуть", "$500.00"], "own, the change order");
    if (own) has(await flat("co-job-credit-then"), ["вернуть клиенту или зачесть"], "own, the change order: what becomes of the credit");
    else h.expect((await p.getByTestId("co-job-credit").locator("visible=true").count()) === 0, "another job's note: nothing due by this change order");
    await h.shot(`${c.which}-change-order`);

    await h.go("/p/demo-co-5093");
    has(await flat("cop-job-pay"), [`Paid ${c.paid}.00`, ...(own ? [] : ["Applied from another job $500.00"]), `Left to pay ${c.left}.00`], `${c.which}, the client's page`);
    // the credit memo's own card says the sum owed and what becomes of it — not twice
    if (own) has(await flat("cop-credit-owed"), ["$500.00"], "own, the credit memo's card");
    h.expect((await p.getByTestId("cop-job-due").locator("visible=true").count()) === 0, `${c.which}: the sum owed is not said twice`);
    h.expect((await p.getByTestId("cop-job-credit-then").locator("visible=true").count()) === 0, `${c.which}: no second line about the credit`);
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
  has(page, ["Refund to you $500.00", "Left to pay $800.00"], "refunded, the client's page");
  h.expect(!page.includes("Left to refund"), `refunded: nothing due (${page})`);
  await h.go("/p/demo-co-5093-w");
  // #5161: what became of the earlier note is told now: given back, then what would be left to give back
  has(await flat("cop-job-pay"), ["Paid $3,000.00", "Refund to you $500.00", "Left to refund to you, if approved $100.00"], "waiting, the client's page");
  await h.shot("waiting-page");
  await h.go("/change-order/co-5093-w");
  has(await flat("co-job-credit"), ["Останется вернуть, если согласуют", "$100.00"], "waiting, the office's card");
  await whole("co-job-credit", "waiting, the office's card");
  await h.go("/job/j1");
  const head = await flat("job-now");
  h.expect(head.includes("Осталось получить $800") && !/осталось вернуть/i.test(head), `refunded: the head (${head})`);

  // cents that whole dollars cannot say: all of the head to the cent, what the client is owed too
  const c = seeded(await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY), "own");
  c.db.jobs = c.db.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: 10049 } : j));
  c.db.invoices = c.db.invoices.map((i) => (i.id === "i5" ? { ...i, totalCents: 10050, paidCents: 10050 } : i));
  c.db.creditNotes = c.db.creditNotes.map((n) => ({ ...n, amountCents: 149 }));
  await h.seed(KEY, c);
  await h.go("/job/j1");
  has(await flat("job-now"), ["$100.49", "Оплачено $100.50", "Осталось получить $1.48", "Осталось вернуть $1.49"], "cents, the head");
  await h.shot("cents-head");

  // #5122 (money review): the job is paid off, the client owes on another invoice — the card turns to «К оплате» and still says
  // what the client is owed; a due invoice of a deal this person does not see is «—», never a sum
  const d = seeded(await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY), "own");
  d.db.jobs = d.db.jobs.map((j) => (j.id === "j1" ? { ...j, amountCents: 280000, moneyHidden: false } : j));
  d.db.invoices = d.db.invoices.map((i) => (i.id === "i5" ? { ...i, totalCents: 330000, paidCents: 330000 } : i));
  d.db.payments = d.db.payments.map((x) => (x.id === "pay5" ? { ...x, amountCents: 330000 } : x));
  const i5 = d.db.invoices.find((i) => i.id === "i5");
  d.db.invoices.push({ ...i5, id: "i-5122", number: "INV-5122", jobId: undefined, estimateId: undefined, totalCents: 20000, paidCents: 0, creditedCents: 0, dueDate: "2099-01-01", status: "sent" });
  await h.seed(KEY, d);
  await h.go("/client/c1");
  has(await flat("client-sum-figure"), ["$200"], "paid off job, another invoice due");
  has(await flat("client-sum"), ["К оплате", "Осталось вернуть $500"], "paid off job, another invoice due");
  await h.shot("due-owed-client");
  d.db.invoices = d.db.invoices.map((i) => (i.id === "i-5122" ? { ...i, jobId: "j8" } : i));
  d.db.jobs = d.db.jobs.map((j) => (j.id === "j8" ? { ...j, moneyHidden: true } : j));
  await h.seed(KEY, d);
  await h.seed("octo.role.v1", "sales");
  await h.go("/client/c1");
  const hiddenDue = await flat("client-sum");
  h.expect(hiddenDue.includes("—") && !hiddenDue.includes("$200"), `the due invoice of another's deal: no sum (${hiddenDue})`);
  await h.seed("octo.role.v1", "director");

  // the rights: the tech reads no credit notes — no statement on the approved estimate; another person's deal — no job money by a change order
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/e5");
  await p.waitForFunction(() => /EST-0005/.test(document.body.innerText), null, { timeout: 8000 });
  h.expect((await p.getByTestId("statement-invoiced").count()) === 0, "the tech: no statement of the job's money");
  const f = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  f.db.jobs = f.db.jobs.map((j) => (j.id === "j1" ? { ...j, moneyHidden: true } : j));
  await h.seed(KEY, f);
  await h.seed("octo.role.v1", "sales");
  await h.go("/change-order/co-5093");
  await tid("co-lines").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("co-job-total").count()) === 0 && !/\$\d/.test(await tid("co-screen").innerText()), "another person's deal: no sums on its change order");
  await h.seed("octo.role.v1", "director");
};

exports.seeded = seeded;
