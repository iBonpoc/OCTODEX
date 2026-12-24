/**
 * e2e 2799 (#2799, founder #2768 В5 (б), spec 68 С3; story map S9/S10 «Выезд», §5 computed signs) — a visit past its window.
 * Six views (h.layout). Was: one minute after the window «Пропущен», the main button still «В пути».
 * С3а ДАНО my visit, nobody started, its window ended a minute ago, the same company day, КОГДА I (the tech) open it, ТОГДА the pill
 *     «Опаздывает · 40 мин», a line «Не выехал», the main step «В пути»; no «Пропущен» / «Не состоялся».
 * С3б ДАНО the same visit of another person, КОГДА the office opens it, ТОГДА the main step «Перенести» opens the reschedule sheet;
 *     «В пути» (a tech who called) is an item of «⋯».
 * С3в ДАНО a visit of yesterday (the company's day) nobody started, КОГДА the office opens it, ТОГДА «Не состоялся» and «Перенести».
 * The clock: any E2E_NOW — «the same day» is 40 min back with the window ending 1 min ago, never before the company's midnight (then
 * it crosses it and belongs to today), «yesterday» is 9:00 AM of the company's day before (the last day of the month too: E2E_NOW=…-12-01T08:10Z).
 */
const { pressEscUntilClosed, sheetGone } = require("../sheet.cjs");
const { visitHas } = require("../visitScreen.cjs");
const { addDays, atMinute, todayKey } = require("../companyTime.cjs");

const vis = (p, id) => p.getByTestId(id).locator("visible=true").first();

exports.run = async (h) => {
  const p = h.page;
  await h.go("/more");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const db = raw.db;
  const job = db.jobs.find((j) => j.propertyId && db.properties.some((x) => x.id === j.propertyId && db.customers.some((c) => c.id === x.customerId)));
  h.expect(!!job, "the demo has a job of a client");
  const other = db.members.find((m) => m.id !== db.me && !m.pending);
  h.expect(!!other, "the demo has another person at work");
  job.status = "scheduled";
  const now = Date.now();
  const base = { jobId: job.id, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0 };
  // the window ends a minute ago — but never before the company's midnight (a run that starts at 12:00 AM: it ends at midnight)
  const start = now - 40 * 60_000;
  const toMidnight = Math.ceil((Date.parse(atMinute(todayKey(), 0)) - start) / 60_000);
  const sameDay = { start: new Date(start).toISOString(), durationMin: Math.max(39, toMidnight) };
  db.visits = [
    ...db.visits.filter((v) => v.jobId !== job.id),
    { ...base, ...sameDay, id: "e2e-2799-mine", techId: db.me, assigneeIds: [db.me] },
    { ...base, ...sameDay, id: "e2e-2799-theirs", techId: other.id, assigneeIds: [other.id] },
    { ...base, id: "e2e-2799-yesterday", start: atMinute(addDays(todayKey(), -1), 9 * 60), durationMin: 60, techId: other.id, assigneeIds: [other.id] },
  ];
  await h.seed("octo.db.v5", raw);
  const L = JSON.stringify(h.layout);

  // С3а: the tech on his own visit
  await h.seed("octo.role.v1", "tech");
  await h.go("/visit/e2e-2799-mine");
  const pill = vis(p, "visit-head-status");
  await pill.waitFor({ timeout: 8000 });
  const word = (await pill.textContent()) ?? "";
  // the clock runs while the page loads: 40, or 41–42 on a slow machine
  h.expect(/Опаздывает · 4[0-2] мин/.test(word), `С3а ${L}: the pill «Опаздывает · 40 мин» (${word})`);
  // #5105: on a phone the bar's hint says it, on a wide screen the line under the step
  if (h.layout.width === 390) h.expect(/ещё не выехал/.test((await vis(p, "visit-bar-hint").textContent()) ?? ""), `С3а ${L}: the bar «ещё не выехал»`);
  else await h.expectText(/Не выехал/, `С3а ${L}: «Не выехал» under the step`);
  await vis(p, "visit-main-en-route").waitFor({ timeout: 5000 });
  h.expect(!(await vis(p, "visit-main-reschedule").isVisible()), `С3а ${L}: the tech's main step is «В пути», not «Перенести»`);
  const body = await h.text();
  h.expect(!/Пропущен|Не состоялся/.test(body), `С3а ${L}: no «Пропущен» / «Не состоялся» the same day`);
  await h.shot("tech-late");

  // С3б: the office on another person's late visit — «Перенести», the Plan's sheet
  await h.seed("octo.role.v1", "director");
  await h.go("/visit/e2e-2799-theirs");
  await vis(p, "visit-main-reschedule").waitFor({ timeout: 8000 });
  h.expect(!(await vis(p, "visit-main-en-route").isVisible()), `С3б ${L}: no «В пути» for the office`);
  await vis(p, "visit-main-reschedule").click();
  const sheet = h.sheet();
  await sheet.getByTestId("vf-date").first().waitFor({ timeout: 5000 });
  await h.shot("office-reschedule");
  await pressEscUntilClosed(p);
  await sheetGone(p);
  // a tech who called «on my way»: «В пути» stays in «⋯» for the office
  h.expect(await visitHas(p, "visit-act-en-route"), `С3б ${L}: «В пути» is in «⋯»`);

  // С3в: yesterday's visit — «Не состоялся», the office reschedules
  await h.go("/visit/e2e-2799-yesterday");
  const pill2 = vis(p, "visit-head-status");
  await pill2.waitFor({ timeout: 8000 });
  const word2 = (await pill2.textContent()) ?? "";
  h.expect(/Не состоялся/.test(word2), `С3в ${L}: yesterday is «Не состоялся» (${word2})`);
  await vis(p, "visit-main-reschedule").waitFor({ timeout: 5000 });
  h.expect(!/Пропущен/.test(await h.text()), `С3в ${L}: the word «Пропущен» is gone`);
  await h.shot("office-missed");
};
