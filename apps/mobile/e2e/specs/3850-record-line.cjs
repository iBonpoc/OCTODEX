/**
 * e2e 3850 — the record's line over the name (#3850; DS §12.13 «Строка вида над именем»), every view, by testID:
 * - the job: «Работа · JOB-NNNN» over «Bathroom remodel» (the founder: «нигде не вижу что у меня открыто»);
 * - the client «CLT-…» and the lead «LEA-…» — the number only: «‹ Клиенты» / «‹ Лиды» already say the kind (#3023, the founder:
 *   «дублируется слово клиент»); no number — no line;
 * - the kind is never said twice: «Смета EST-…», «Счёт INV-…», «Выезд · …», «Доп. работы №N» get no line (Д-шапка-8);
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

  // the kind never twice: the documents named by their kind and number
  const e = db.estimates.find((x) => x.number);
  await open(`/estimate/${e.id}`, "estimate-screen");
  h.expect((await kicker().count()) === 0, "«Смета EST-…»: no line over it");
  const inv = db.invoices.find((x) => x.number);
  await open(`/invoice/${inv.id}`, "invoice-screen");
  h.expect((await kicker().count()) === 0, "«Счёт INV-…»: no line over it");
  const v = db.visits.find((x) => x.jobId === "j1") ?? db.visits[0];
  await open(`/visit/${v.id}`, "visit-screen");
  h.expect((await kicker().count()) === 0, "«Выезд · …»: no line over it");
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
