/**
 * e2e 4085 — the job on the one head (DS §12.13.0, #4015 PR 6), every view, by testID. j2 (Bathroom remodel) with the director's
 * visit today, as spec 63:
 * - part 2 (#5105): «JOB-… · клиент» and the status over the name, ONE short line under it — how many visits and who;
 * - part 3: the client's row `job-contact` (the name, the job's address; ☎ · SMS · маршрут) — no row of icons, no «Клиент ›» link;
 * - part 4: the summary `job-now` — the contract once (whole dollars, an overview), «Оплачено … · Остаток …» on one quiet line, the
 *   step «Начать выезд» inside; 1280 — in the right column `job-screen-side`;
 * - «＋»: «Добавить фото» (it left the row of icons) — opens the next visit, where photos are taken;
 * - the technician: the same head, no sum in the summary — only the step; the title's tail stands before the fact.
 */
const { atMinute, todayKey } = require("../companyTime.cjs");
const { objCreate } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();

  await h.go("/visits");
  const db = await h.db();
  const job = db.jobs.find((j) => j.id === "j2");
  // the director's visit today on j2 — written from a page without the app (`h.seed`, CHECKS §9 №12)
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const v = { id: "e2e4085", jobId: job.id, propertyId: job.propertyId, kind: "install", techId: db.me, assigneeIds: [db.me], start: atMinute(todayKey(), 23 * 60), durationMin: 60, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0 };
  raw.db.visits = [...raw.db.visits.filter((x) => x.jobId !== v.jobId), v];
  await h.seed("octo.db.v5", raw);

  await h.seed("octo.role.v1", "director");
  await h.go(`/job/${job.id}`);
  await tid("job-screen").waitFor({ timeout: 8000 });
  await tid("job-now").waitFor({ timeout: 5000 });
  // 390: the card's bottom bar (#4692) holds the circles; 820/1280: the client's row
  await p.locator('[data-testid="job-contact"], [data-testid="job-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  const barOn = (await visCount("job-bar")) > 0;
  // part 2: the kind and number over the name; the status and one fact under it
  const cust = db.customers.find((c) => c.id === (job.customerId ?? db.properties.find((x) => x.id === job.propertyId)?.customerId));
  h.expect((await tid("screen-head-kicker").innerText()).trim() === `${job.number} · ${cust.name}`, `${w}: «${job.number} · ${cust.name}» over the name`);
  const sub = (await tid("job-screen-subtitle").innerText()).replace(/\n/g, " ");
  h.expect(/^1 выезд · \S+$/.test(sub.trim()), `${w}: the visits and who under the name (${sub})`);
  h.expect((await visCount("job-ov-next-e2e4085")) === 1, `${w}: «Ближайший выезд» is on «Обзор»`);
  // part 3: the client's row with its circles; no row of icons, no «Фото» there
  if (!barOn) h.expect((await tid("job-contact").innerText()).includes(cust.name), `${w}: the client's row names ${cust.name}`);
  for (const k of ["call", "sms", "map"]) h.expect((await visCount(`job-contact-${k}`)) === 1, `${w}: the row has «${k}»`);
  for (const id of ["job-call", "job-write", "job-route", "job-photo"]) h.expect((await visCount(id)) === 0, `${w}: no «${id}» on the page`);
  // part 4: the contract once, whole dollars; what came in and what is left on one line; the step inside
  const figure = (await tid("job-now-figure").innerText()).trim();
  h.expect(/^\$[\d,]+$/.test(figure), `${w}: the summary says the contract in whole dollars (${figure})`);
  h.expect(!sub.includes(figure), `${w}: the sum is not under the name`);
  const now = (await tid("job-now").innerText()).replace(/\s+/g, " ");
  h.expect(/(Оплачено \$[\d,]+|Не оплачено)/.test(now) && /Остаток \$[\d,]+/.test(now), `${w}: «Оплачено · Остаток» on the summary's line (${now})`);
  // #4102 п.6а: nothing came in — «Не оплачено», never «Оплачено $0»
  h.expect(!/Оплачено \$0(?![\d,])/.test(now), `${w}: no «Оплачено $0» in the summary (${now})`);
  const sum = await tid("job-now").boundingBox();
  const start = await tid("job-next-start").boundingBox();
  // 390 (#4692): the step is the bottom bar's button; 820/1280: in the summary
  if (barOn) h.expect(start.y >= (await tid("job-bar").boundingBox()).y - 1, `${w}: «шаг выезда» is the bottom bar's button`);
  else h.expect(start.y >= sum.y - 1 && start.y + start.height <= sum.y + sum.height + 1, `${w}: «шаг выезда» stands in the summary`);
  if (w >= 1280) {
    const side = await tid("job-screen-side").boundingBox();
    h.expect(sum.x >= side.x - 1 && sum.x + sum.width <= side.x + side.width + 1, "1280: the summary is in the right column");
    // #4114 п.1 (DS §12.12 «Десктоп»): the client's row moved to the right column too, over the summary — not on the left
    const row = await tid("job-contact").boundingBox();
    h.expect(row && row.x >= side.x - 1 && row.x + row.width <= side.x + side.width + 1 && row.y < sum.y, `1280: the client's row in the right column, over the summary (${JSON.stringify(row)})`);
    h.expect((await p.getByTestId("job-contact").locator("visible=true").count()) === 1, "1280: the client's row once");
  } else if (!barOn) {
    const row = await tid("job-contact").boundingBox();
    h.expect(row.y < sum.y, `${w}: the client's row, then the summary`);
  }
  await h.shot("director");

  // «＋ → Добавить фото»: the next visit, where the photos are taken
  await objCreate(p, "job-screen", "job-photo");
  await p.waitForURL(/\/visit\/e2e4085/, { timeout: 8000 });

  // the technician: the same head, no sum — only the step
  await h.seed("octo.role.v1", "tech");
  await h.go(`/job/${job.id}`);
  // #5105: with the bar the technician has no sum's card at all (no figure, the step is the bar's)
  await tid("job-next-start").waitFor({ timeout: 8000 });
  h.expect((await visCount("job-now-figure")) === 0, `${w}: tech — no sum in the summary`);
  h.expect((await visCount("job-now")) === 0 || !/\$\d/.test(await tid("job-now").innerText()), `${w}: tech — no dollars in the summary`);
  h.expect((await visCount("job-next-start")) === 1, `${w}: tech — «шаг выезда» (the summary, or the bottom bar on a phone)`);
  h.expect((await visCount("job-contact")) + (await visCount("job-bar")) === 1, `${w}: tech — the client's row (or the bottom bar on a phone)`);
  await h.shot("tech");
};
