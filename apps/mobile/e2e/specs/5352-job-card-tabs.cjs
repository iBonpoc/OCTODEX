/**
 * e2e 5352 — «Работа» on the card template (#5105, docs/design/2026-12-23-cards/SPEC.md), every view. j1 (Bathroom remodel, JOB-0001,
 * estimate EST-0005 approved) of the demo:
 * A) «JOB-0001 · клиент» over the name, «N выездов · имя» under it; the actions «Смета · Наряд»; the sum's card «Оплачено · Остаток»;
 * B) five tabs «Обзор · Выезды · Деньги · Файлы · История», no counts, all seen whole at 390;
 * C) «Обзор» — «Доступ», «Ближайший выезд» (the detailed row), «Прибыль сейчас» → «Деньги»;
 * D) «Деньги» — the estimate, the invoices, «＋ Расход», «Заказы поставщику»; no «Остаток» row in the statement;
 * E) an old `?tab=` opens the new place;
 * F) the technician: no sums of the job, no estimate, «Деньги» — only «К оплате» and his invoices.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  const tabs = ["overview", "visits", "money", "files", "history"];

  await h.go("/visits");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  Object.assign(raw.db.properties.find((x) => x.id === "p1"), { gateCode: "4512", accessNotes: "Во дворе собака, позвонить до входа" });
  await h.seed("octo.db.v5", raw);
  await h.seed("octo.role.v1", "director");
  await h.go("/job/j1");
  await tid("job-screen").waitFor({ timeout: 8000 });
  const db = await h.db();
  const job = db.jobs.find((j) => j.id === "j1");
  const client = db.customers.find((c) => c.id === job.customerId);
  const visit = db.visits.filter((v) => v.jobId === "j1" && v.step !== "done" && v.step !== "paid").sort((a, b) => a.start.localeCompare(b.start))[0];

  // A) the head
  const kicker = await tid("screen-head-kicker").innerText();
  h.expect(kicker.includes(job.number) && kicker.includes(client.name), `${w}: «${job.number} · ${client.name}» over the name (${kicker})`);
  const sub = await tid("job-screen-subtitle").innerText();
  h.expect(/\d+ выезд/.test(sub), `${w}: the visits and who under the name (${sub})`);
  h.expect((await vis("job-act-estimate").count()) === 1 && (await vis("job-pdf").count()) === 1, `${w}: the actions «Смета · Наряд»`);
  const sum = await tid("job-now").innerText();
  h.expect(/(Оплачено|Не оплачено)/.test(sum) && /Остаток \$/.test(sum), `${w}: «Оплачено · Остаток» in the sum's card (${sum.replace(/\n/g, " | ")})`);

  // B) five tabs, whole, with no counts
  for (const k of tabs) h.expect((await vis(`job-screen-sections-${k}`).count()) === 1, `${w}: tab «${k}»`);
  for (const k of ["estimates", "invoices", "expenses", "orders", "photos", "notes"]) h.expect((await p.getByTestId(`job-screen-sections-${k}`).count()) === 0, `${w}: no tab «${k}»`);
  h.expect(!/\d/.test((await Promise.all(tabs.map((k) => tid(`job-screen-sections-${k}`).innerText()))).join("")), `${w}: no counts on the tabs`);
  if (w === 390) {
    const last = await tid("job-screen-sections-history").boundingBox();
    h.expect(last.x + last.width <= 390, `390: «История» is seen whole (${Math.round(last.x + last.width)})`);
  }

  // C) «Обзор»
  h.expect((await vis("job-access").count()) === 1, `${w}: «Доступ»`);
  const next = await tid(`job-ov-next-${visit.id}`).innerText();
  h.expect(/Выезд/.test(next) && /\d:\d\d/.test(next), `${w}: «Ближайший выезд» says the day and the hours (${next.replace(/\n/g, " | ")})`);
  await h.shot("overview");
  await tid("job-profit").click();
  await tid("job-section-money").waitFor({ timeout: 5000 });

  // D) «Деньги»
  h.expect((await vis(`job-estimate-${job.estimateId}`).count()) === 1, `${w}: the estimate's row`);
  for (const inv of db.invoices.filter((i) => i.jobId === "j1")) h.expect((await vis(`statement-invoice-${inv.id}`).count()) === 1, `${w}: the invoice ${inv.number}`);
  h.expect((await vis("statement-remaining").count()) === 0, `${w}: «Остаток» is not said a third time`);
  h.expect((await vis("job-add-expense").count()) === 1 && (await vis("job-orders-make").count()) === 1, `${w}: «＋ Расход», «＋ Заказ поставщику»`);
  await h.shot("money");

  // E) an old address of a section
  for (const [old, now] of [["estimates", "money"], ["invoices", "money"], ["expenses", "money"], ["orders", "money"], ["photos", "files"], ["notes", "history"], ["visits", "visits"]]) {
    await h.go(`/job/j1?tab=${old}`);
    await tid(`job-section-${now}`).waitFor({ timeout: 8000 });
  }
  h.expect((await tid(`job-visit-${visit.id}`).innerText()).includes("Выезд"), `${w}: the detailed row on «Выезды»`);
  await h.shot("visits");

  // F) the technician
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1?tab=money");
  await tid("job-due").waitFor({ timeout: 8000 });
  h.expect((await vis("job-estimates").count()) + (await vis("job-add-expense").count()) + (await vis("job-act-estimate").count()) + (await vis("job-now-figure").count()) === 0, `${w}: tech — no estimate, expenses or sum of the job`);
  await h.shot("tech-money");
};
