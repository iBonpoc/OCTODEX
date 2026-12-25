const { objSection } = require("../objectScreen.cjs");
/**
 * e2e 3850 — the record's line over the name (#3850; DS §12.13 «Строка вида над именем»), every view, by testID:
 * - the job: «Работа · JOB-NNNN» over «Bathroom remodel» (the founder: «нигде не вижу что у меня открыто»);
 * - the client «CLT-…» and the lead «LEA-…» — the number only: «‹ Клиенты» / «‹ Лиды» already say the kind (#3023, the founder:
 *   «дублируется слово клиент»); no number — no line;
 * - the documents, вариант B (founder 09.12.2026, #3892, #3975): big — what it is about, the kind and number over it: the estimate
 *   «EST-…» over the work's title, the invoice «Счёт · INV-…» over the client, the visit «Выезд N из M» over the job's name;
 *   the extra work «Изменение заказа №N · CO-…» over its reason;
 * - the line goes with the parent's word as the page goes up (folded — not seen).
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const kicker = () => p.getByTestId("screen-head-kicker").locator("visible=true");
  const open = async (path, screen) => {
    await h.go(path);
    await tid(screen).waitFor({ timeout: 8000 });
    await tid("screen-title").waitFor({ timeout: 4000 });
  };

  await open("/job/j1", "job-screen");
  const db = await h.db();
  const j1 = db.jobs.find((j) => j.id === "j1");
  h.expect(await kicker().count() === 1, "the job: one line over its name");
  const jl = (await kicker().first().innerText()).trim();
  // #5105 (the card template): «JOB-0001» — the number, no kind word; the client is «‹ Sarah Mitchell» (opened otherwise — after it)
  h.expect(jl === j1.number, `the job: «${j1.number}» (${jl})`);
  await h.shot("job");

  const c = db.customers[0];
  await open(`/client/${c.id}`, "client-screen");
  if (c.number) {
    const cl = (await kicker().first().innerText()).trim();
    // #5105: «CLT-0001 · VIP» — the number and the first tag, still no kind word
    h.expect(cl.startsWith(c.number) && /^(\s·\s.+)?$/.test(cl.slice(c.number.length)), `the client: the number «${c.number}» first (${cl})`);
    h.expect(!/Клиент/.test(cl), "the client: the kind word is not said twice (#3023)");
  } else h.expect((await kicker().count()) === 0, "the client without a number: no line");
  await h.shot("client");

  const l = db.leads.find((x) => x.name);
  if (l) {
    await open(`/lead/${l.id}`, "lead-screen");
    if (l.number) {
      const ll = (await kicker().first().innerText()).trim();
      h.expect(ll === l.number && !/Лид/.test(ll), `the lead: the number only «${l.number}» (${ll})`);
    } else h.expect((await kicker().count()) === 0, "the lead without a number: no line");
  }

  // вариант B (#3975): the documents — big what it is about, the kind and number in the line over it
  const name = async () => (await tid("screen-title").innerText()).trim();
  const line = async () => ((await kicker().count()) ? (await kicker().first().innerText()).trim() : "");
  const e = db.estimates.find((x) => x.number && x.title);
  await open(`/estimate/${e.id}`, "estimate-screen");
  // #5105 (est1): the number without the kind word, as on the invoice
  h.expect((await line()) === e.number, `the estimate: «${e.number}» over it (${await line()})`);
  h.expect((await name()).startsWith(e.title.slice(0, 8)) && !/EST-/.test(await name()), `the estimate: the work's title big (${await name()})`);
  await h.shot("estimate");
  const inv = db.invoices.find((x) => x.number && x.customerId);
  const who = db.customers.find((x) => x.id === inv.customerId).name;
  await open(`/invoice/${inv.id}`, "invoice-screen");
  // #5105 (inv1): the number without the kind word, as on the client; big — the job (no job — the client)
  h.expect((await line()) === inv.number, `the invoice: «${inv.number}» over it (${await line()})`);
  const big = db.jobs.find((j) => j.id === inv.jobId)?.title || who;
  h.expect((await name()).startsWith(big.slice(0, 8)), `the invoice: the job big (${await name()})`);
  await h.shot("invoice");
  const v = db.visits.find((x) => x.jobId === "j1") ?? db.visits[0];
  await open(`/visit/${v.id}`, "visit-screen");
  h.expect(/^Выезд 1 из 2/.test(await line()), `the visit: «Выезд 1 из 2» over it (${await line()})`);
  h.expect(!/Выезд/.test(await name()), `the visit: the job big, the kind not twice (${await name()})`);
  await h.shot("visit");
  // the extra work (#3975, руководитель смены 26 — one rule for every document): its reason big, «Изменение заказа №1 · CO-…» over it
  const co = (await h.db()).changeOrders.find((x) => x.id === "co-demo-1");
  await open("/change-order/co-demo-1", "co-screen");
  const coWord = `Изменение заказа №${co.seq ?? 1}`;
  if (co.reason?.trim()) {
    h.expect((await line()) === [coWord, co.number].filter(Boolean).join(" · "), `the extra work: «${coWord} · ${co.number}» over it (${await line()})`);
    h.expect(!/Изменение заказа/.test(await name()), `the extra work: its reason big (${await name()})`);
  } else h.expect((await name()).startsWith(coWord), `the extra work without a reason: «${coWord}» big (${await name()})`);
  await h.shot("co");
  // the credit note and the receipt: the client big, «Возврат клиенту · CN-…» / «Квитанция · RCT-…» over it
  const db2 = await h.db();
  const cn = db2.creditNotes.find((x) => x.number && x.customerId);
  if (cn) {
    await open(`/credit-note/${cn.id}`, "cn-screen");
    const cw = db2.customers.find((x) => x.id === cn.customerId).name;
    h.expect((await line()) === `Возврат клиенту · ${cn.number}`, `the credit note: «Возврат клиенту · ${cn.number}» over it (${await line()})`);
    h.expect((await name()).startsWith(cw.slice(0, 8)), `the credit note: the client big (${await name()})`);
  }
  const pay = db2.payments.find((x) => x.receiptNumber && x.customerId);
  await open(`/receipt/${pay.id}`, "rcpt-more");
  const pw = db2.customers.find((x) => x.id === pay.customerId).name;
  h.expect((await line()) === `Квитанция · ${pay.receiptNumber}`, `the receipt: «Квитанция · ${pay.receiptNumber}» over it (${await line()})`);
  h.expect((await name()).startsWith(pw.slice(0, 8)), `the receipt: the client big (${await name()})`);
  await h.shot("receipt");

  // folded: the line is gone with the parent's word. On a long section (#5124 п.2: a short one ends with its content and the header
  // stays open) — made long here
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const one = raw.db.expenses.find((x) => x.jobId === "j1");
  for (let n = 0; n < 24; n++) raw.db.expenses.push({ ...one, id: `x3850-${n}` });
  await h.seed("octo.db.v5", raw);
  await open("/job/j1", "job-screen");
  await objSection(p, "job-screen", "money");
  await p.mouse.move(195, 500);
  await p.mouse.wheel(0, 400);
  await p.waitForFunction(() => {
    const k = [...document.querySelectorAll('[data-testid="screen-head-kicker"]')].find((n) => n.offsetParent);
    let o = 1;
    for (let n = k; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return !k || o < 0.05;
  }, null, { timeout: 4000 });
  h.expect(true, "folded: the line is not seen");
};
