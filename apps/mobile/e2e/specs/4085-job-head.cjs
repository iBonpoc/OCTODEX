/**
 * e2e 4085 — the job on the one head (DS §12.13.0, #4015 PR 6), every view, by testID. j2 (Bathroom remodel) with the director's
 * visit today, as spec 63:
 * - part 2: «Работа · JOB-…» over the name, the status and ONE fact under it — the next visit and who («Ближайший выезд: …»);
 * - part 3: the client's row `job-contact` (the name, the job's address; ☎ · SMS · маршрут) — no row of icons, no «Клиент ›» link;
 * - part 4: the summary `job-now` — the contract once (whole dollars, an overview), «Оплачено … · Остаток …» on one quiet line, the
 *   step «Начать выезд» inside; 1280 — in the right column `job-screen-side`;
 * - «＋»: «Добавить фото» (it left the row of icons) — opens the next visit, where photos are taken;
 * - the technician: the same head, no sum in the summary — only the step; the title's tail stands before the fact.
 */
const { atMinute, todayKey } = require("../companyTime.cjs");
const { objCreate } = require("../objectScreen.cjs");

const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);

exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();

  await h.go("/visits");
  const db = await h.db();
  const job = db.jobs.find((j) => j.id === "j2");
  await p.evaluate((v) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.visits = [...raw.db.visits.filter((x) => x.jobId !== v.jobId), v];
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, { id: "e2e4085", jobId: job.id, propertyId: job.propertyId, kind: "install", techId: db.me, assigneeIds: [db.me], start: atMinute(todayKey(), 23 * 60), durationMin: 60, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0 });

  await setRole(h, "director");
  await h.go(`/job/${job.id}`);
  await tid("job-screen").waitFor({ timeout: 8000 });
  await tid("job-now").waitFor({ timeout: 5000 });
  await tid("job-contact").waitFor({ timeout: 5000 });
  // part 2: the kind and number over the name; the status and one fact under it
  h.expect(new RegExp(`Работа · ${job.number}`).test(await tid("screen-head-kicker").innerText()), `${w}: «Работа · ${job.number}» over the name`);
  const sub = (await tid("job-screen-subtitle").innerText()).replace(/\n/g, " ");
  h.expect(/Ближайший выезд/.test(sub), `${w}: the fact under the name is the next visit (${sub})`);
  // part 3: the client's row with its circles; no row of icons, no «Фото» there
  const cust = db.customers.find((c) => c.id === (job.customerId ?? db.properties.find((x) => x.id === job.propertyId)?.customerId));
  h.expect((await tid("job-contact").innerText()).includes(cust.name), `${w}: the client's row names ${cust.name}`);
  for (const k of ["call", "sms", "map"]) h.expect((await visCount(`job-contact-${k}`)) === 1, `${w}: the row has «${k}»`);
  for (const id of ["job-call", "job-write", "job-route", "job-photo"]) h.expect((await visCount(id)) === 0, `${w}: no «${id}» on the page`);
  // part 4: the contract once, whole dollars; what came in and what is left on one line; the step inside
  const figure = (await tid("job-now-figure").innerText()).trim();
  h.expect(/^\$[\d,]+$/.test(figure), `${w}: the summary says the contract in whole dollars (${figure})`);
  h.expect(!sub.includes(figure), `${w}: the sum is not under the name`);
  const now = (await tid("job-now").innerText()).replace(/\n/g, " ");
  h.expect(/Оплачено \$[\d,]+/.test(now) && /(Остаток|Клиенту) \$[\d,]+/.test(now), `${w}: «Оплачено · Остаток» on the summary's line (${now})`);
  const sum = await tid("job-now").boundingBox();
  const start = await tid("job-next-start").boundingBox();
  h.expect(start.y >= sum.y - 1 && start.y + start.height <= sum.y + sum.height + 1, `${w}: «Начать выезд» stands in the summary`);
  if (w >= 1280) {
    const side = await tid("job-screen-side").boundingBox();
    h.expect(sum.x >= side.x - 1 && sum.x + sum.width <= side.x + side.width + 1, "1280: the summary is in the right column");
  } else {
    const row = await tid("job-contact").boundingBox();
    h.expect(row.y < sum.y, `${w}: the client's row, then the summary`);
  }
  await h.shot("director");

  // «＋ → Добавить фото»: the next visit, where the photos are taken
  await objCreate(p, "job-screen", "job-photo");
  await p.waitForURL(/\/visit\/e2e4085/, { timeout: 8000 });

  // the technician: the same head, no sum — only the step
  await setRole(h, "tech");
  await h.go(`/job/${job.id}`);
  await tid("job-now").waitFor({ timeout: 8000 });
  h.expect((await visCount("job-now-figure")) === 0, `${w}: tech — no sum in the summary`);
  h.expect(!/\$\d/.test(await tid("job-now").innerText()), `${w}: tech — no dollars in the summary`);
  h.expect((await visCount("job-next-start")) === 1, `${w}: tech — «Начать выезд» in the summary`);
  h.expect((await visCount("job-contact")) === 1, `${w}: tech — the client's row`);
  await h.shot("tech");
};
