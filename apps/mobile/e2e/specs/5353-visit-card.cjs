/**
 * e2e 5353 — «Выезд» on the card template (#5105, approved pictures shots/5105-approved vis*), every view. v1 of the demo (job j1,
 * late at noon) and v6 (an inspection with no tech):
 * A) «Выезд 1 из 2» over the job's name leads to the job; the day and the hours, then the tech and the client, under the name;
 * B) the checklist «Чек-лист · 0 из N», «Позиции», «Что сделать»; no work card, no «Заметки» square;
 * C) a phone: the bottom bar (hint · Call · Text · Route · one step), no app tabs, no contact row; wider: the person's row, the
 *    step in the content, no bar;
 * D) no tech: «Без мастера никто не поедет», the step «Назначить» opens the sheet, «Выезжаю» stays in «⋯»;
 * E) «⌄» — a sheet with the contacts.
 */
exports.run = async (h) => {
  const p = h.page;
  const phone = h.layout.width === 390;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();

  await h.go("/visit/v1");
  await tid("visit-screen").waitFor({ timeout: 8000 });
  const db = await h.db();
  const v = db.visits.find((x) => x.id === "v1");
  const job = db.jobs.find((x) => x.id === v.jobId);
  h.expect((await tid("screen-title").innerText()).trim() === job.title.split(":")[0].trim() || (await tid("screen-title").innerText()).includes(job.title.split(":")[0]), "the job's name is the title");
  h.expect((await tid("visit-job").innerText()).includes("Выезд 1 из 2"), "«Выезд 1 из 2» over the name");
  const facts = await tid("visit-screen-subtitle-text").innerText();
  h.expect(/8:30/.test(facts) && /Alex Petrov · Sarah Mitchell/.test(facts), `the day, the hours and the people under the name: ${facts}`);
  h.expect((await tid("chk-left").innerText()).includes(`Чек-лист · 0 из ${v.checklist.length}`), "«Чек-лист · 0 из N»");
  await tid("visit-lines").waitFor();
  await tid("visit-scope").waitFor();
  h.expect((await vis("visit-work-progress").count()) === 0 && (await vis("visit-notes").count()) === 0, "no work card, no notes square");

  if (phone) {
    await tid("visit-bar").waitFor();
    h.expect((await tid("visit-bar-hint").innerText()).includes("ещё не выехал"), "the hint says where and «ещё не выехал»");
    for (const id of ["visit-contact-call", "visit-contact-sms", "visit-contact-map", "visit-main-en-route"]) await tid(id).waitFor({ timeout: 4000 });
    h.expect((await p.getByRole("tab", { name: "Главная", exact: true }).count()) === 0, "no app tabs on the card");
    h.expect((await vis("visit-contact").count()) === 0, "no contact row on a phone: the bar has Call · Text · Route");
  } else {
    await tid("visit-contact").waitFor({ timeout: 4000 });
    await tid("visit-main-en-route").waitFor({ timeout: 4000 });
    h.expect((await vis("visit-bar").count()) === 0, "no bar on a wide screen");
  }

  await tid("visit-head-toggle").click();
  await tid("visit-head-details").waitFor({ timeout: 5000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("visit-head-details"));
  if (phone) {
    // a row of «Связано» leaves the sheet behind; the client is reachable from a phone
    await tid("visit-head-toggle").click();
    await tid("related-customer").click();
    await p.waitForURL(/\/client\//, { timeout: 8000 });
    await p.getByTestId("visit-head-details").locator("visible=true").first().waitFor({ state: "hidden", timeout: 5000 });
    await h.go("/visit/v1");
  }

  await tid("visit-job").click();
  await tid("job-screen").waitFor({ timeout: 8000 });

  // D) no tech
  await h.go("/visit/v6");
  await tid("visit-screen").waitFor({ timeout: 8000 });
  await tid("visit-main-assign").waitFor({ timeout: 4000 });
  if (phone) h.expect((await tid("visit-bar-hint").innerText()).includes("Без мастера никто не поедет"), "the bar says why");
  await tid("visit-screen-more").getByRole("button").first().click();
  await tid("visit-act-en-route").waitFor({ timeout: 4000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("menu-items"));
  await tid("visit-main-assign").click();
  await h.sheet().getByText("Alex Petrov").first().waitFor({ timeout: 5000 });
  await h.shot("visit-card");

  // F) «Завершить» from anywhere on the page brings the signature pad into sight (crm review)
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  Object.assign(raw.db.visits.find((x) => x.id === "v1"), { step: "working", checklist: [] });
  await h.seed("octo.db.v5", raw);
  await h.go("/visit/v1");
  // on site the bar no longer says the street — the line under the name does (a phone)
  h.expect(!phone || (await tid("visit-screen-subtitle-text").innerText()).includes("1420 Oak Grove Ave"), "the street stays on the screen at work");
  await tid("visit-scope").scrollIntoViewIfNeeded();
  await tid("visit-main-finish").click();
  const pad = tid("signature-pad");
  await pad.waitFor({ timeout: 5000 });
  await p.waitForFunction(() => {
    const e = [...document.querySelectorAll('[data-testid="signature-pad"]')].find((x) => x.getClientRects().length);
    const r = e.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight;
  }, null, { timeout: 5000 }).catch(() => h.expect(false, "the signature pad is in sight"));
};
