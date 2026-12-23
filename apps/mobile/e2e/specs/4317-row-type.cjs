/**
 * e2e 4317 — «Строка объекта» (#4317, DS §12.18; founder 13.12.2026: «Я хочу крупно тип и номер работы»), the director, every view,
 * by testID, on the client David Kim (c2):
 * - a missed visit (its day over, nobody started) is not in «Впереди»: it is in «Требует действия» with «Перенести», which opens it;
 * - a visit ahead says what it is: «Выезд · <день>», the job's name under it;
 * - «В работе»: «Работа JOB-…» is the title, the job's name in the line, the sum in whole dollars (rule 31: no «.00» on the overview).
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/client/c2");
  const raw = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
  const job = raw.db.jobs.find((j) => j.id === "j2");
  const base = raw.db.visits.find((v) => v.jobId === "j2");
  h.expect(!!job && !!base, "the demo client c2 has the job j2 with a visit");
  const DAY = 86_400_000;
  const now = await p.evaluate(() => Date.now());
  const at = (d) => new Date(now + d * DAY).toISOString();
  const fresh = (id, start) => ({
    ...base,
    id,
    start,
    step: "scheduled",
    closed: false,
    payment: undefined,
    checklist: (base.checklist ?? []).map((c) => ({ ...c, done: false, doneAt: undefined })),
  });
  const r = JSON.parse(JSON.stringify(raw));
  r.db.visits = [...r.db.visits.filter((v) => v.jobId !== "j2"), fresh("v-e2e-missed", at(-3)), fresh("v-e2e-ahead", at(2))];
  await h.seed("octo.db.v5", r);
  await h.go("/client/c2");

  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await vis("client-ahead").waitFor({ timeout: 8000 });
  // the missed visit: not ahead, in «Требует действия» with its step
  h.expect((await p.getByTestId("client-ahead-v-e2e-missed").count()) === 0, "a missed visit is not in «Впереди»");
  const missed = vis("client-need-step-v-e2e-missed");
  await missed.waitFor({ timeout: 8000 });
  const missedText = (await missed.innerText()).replace(/\s+/g, " ");
  h.expect(/^Выезд · /.test(missedText), `the missed visit's title is «Выезд · день» (${missedText})`);
  h.expect(/Не состоялся/.test(missedText), `the missed visit says «Не состоялся» (${missedText})`);
  // the visit ahead: its kind and day first, the job's name under it
  const ahead = vis("client-ahead-v-e2e-ahead");
  await ahead.waitFor({ timeout: 8000 });
  const aheadText = (await ahead.innerText()).replace(/\s+/g, " ");
  h.expect(/^Выезд · /.test(aheadText) && aheadText.includes(job.title), `the visit ahead: «Выезд · день», then the job (${aheadText})`);
  // «Работы»: «Работа JOB-…», the job's name in the line, whole dollars
  await vis("client-screen-sections-work").click();
  const work = vis(`client-job-${job.id}`);
  await work.scrollIntoViewIfNeeded();
  const workText = (await work.innerText()).replace(/\s+/g, " ");
  h.expect(workText.startsWith(`Работа ${job.number}`), `the job's row: «Работа ${job.number}» first (${workText})`);
  h.expect(workText.includes(job.title), `the job's name in its line (${workText})`);
  h.expect(/\$[\d,]+(?!\.\d)/.test(workText) && !/\$[\d,]+\.\d\d/.test(workText), `the overview's sum in whole dollars (${workText})`);
  await h.shot("rows");

  // the visit ahead: the time and the people before the job's name (on 390 the long name gives way, never the time)
  h.expect(/\d:\d\d/.test(aheadText.split(job.title)[0]), `the time comes before the job's name (${aheadText})`);

  // sales cannot move a visit (the visit screen has «Перенести» only for the director and the dispatcher): no verb, the row stays
  await h.seed("octo.role.v1", "sales");
  await h.go("/client/c2");
  await vis("client-need-step-v-e2e-missed").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("client-need-step-v-e2e-missed-reschedule").count()) === 0, "sales: no «Перенести» on the missed visit");
  await h.seed("octo.role.v1", "director");

  // «Перенести» opens the visit (its main step there is «Перенести»)
  await h.go("/client/c2");
  await vis("client-need-step-v-e2e-missed-reschedule").click();
  await p.waitForURL(/\/visit\/v-e2e-missed/, { timeout: 8000 });
  await vis("visit-main-reschedule").waitFor({ timeout: 8000 });
};
