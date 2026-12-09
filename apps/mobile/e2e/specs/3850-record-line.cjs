/**
 * e2e 3850 — the record's line over the name (#3850; DS §12.13 «Строка вида над именем»), every view, by testID:
 * - the job: «Работа · JOB-NNNN» over «Bathroom remodel» (the founder: «нигде не вижу что у меня открыто»);
 * - the client «CLT-…» and the lead «LEA-…» — the number only: «‹ Клиенты» / «‹ Лиды» already say the kind (#3023, the founder:
 *   «дублируется слово клиент»); no number — no line;
 * - the documents, вариант B (founder 09.12.2026, #3892, #3975): big — what it is about, the kind and number over it: the estimate
 *   «Смета · EST-…» over the work's title, the invoice «Счёт · INV-…» over the client, the visit «Выезд» over its day;
 *   «Доп. работы №N» still names its kind itself — no line;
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
  h.expect(jl === (j1.number ? `Работа · ${j1.number}` : "Работа"), `the job: «Работа · ${j1.number}» (${jl})`);
  await h.shot("job");

  const c = db.customers[0];
  await open(`/client/${c.id}`, "client-screen");
  if (c.number) {
    const cl = (await kicker().first().innerText()).trim();
    h.expect(cl === c.number, `the client: the number only «${c.number}» (${cl})`);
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
  h.expect((await line()) === `Смета · ${e.number}`, `the estimate: «Смета · ${e.number}» over it (${await line()})`);
  h.expect((await name()).startsWith(e.title.slice(0, 8)) && !/EST-/.test(await name()), `the estimate: the work's title big (${await name()})`);
  await h.shot("estimate");
  const inv = db.invoices.find((x) => x.number && x.customerId);
  const who = db.customers.find((x) => x.id === inv.customerId).name;
  await open(`/invoice/${inv.id}`, "invoice-screen");
  h.expect((await line()) === `Счёт · ${inv.number}`, `the invoice: «Счёт · ${inv.number}» over it (${await line()})`);
  h.expect((await name()).startsWith(who.slice(0, 8)), `the invoice: the client big (${await name()})`);
  await h.shot("invoice");
  const v = db.visits.find((x) => x.jobId === "j1") ?? db.visits[0];
  await open(`/visit/${v.id}`, "visit-screen");
  h.expect((await line()) === "Выезд", `the visit: «Выезд» over it (${await line()})`);
  h.expect(!/Выезд/.test(await name()), `the visit: the day big, the kind not twice (${await name()})`);
  await h.shot("visit");
  await open("/change-order/co-demo-1", "co-screen");
  h.expect((await kicker().count()) === 0, "«Доп. работы №1»: no line over it");

  // folded: the line is gone with the parent's word
  await open("/job/j1", "job-screen");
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
