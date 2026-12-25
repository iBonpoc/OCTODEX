/**
 * e2e 4260 — «Наряд»: the job's PDF for the crew, without prices (#4260; DS §12.13.0 — the «PDF» circle, as the estimate's and the
 * invoice's). Every view.
 * - the job JOB-0001: the round «PDF» button `job-pdf` beside the step, VoiceOver «Наряд — PDF без цен»;
 * - pressed (web: the document view, #4821): the paper says «Наряд JOB-0001», the address, «Без цен — для бригады», and no $ at all;
 * - the technician on the job: the same circle, the same paper without a $.
 * - #4295, #5305: the visit's button `visit-work-order` — the same word and icon as the job's, not in «⋯» — makes THAT visit's
 *   paper: V7 (tomorrow) shows its own checklist item, not V1's; no $. A cancelled visit has no «Наряд» — no button, no «⋯».
 * - #4901 (rule 7): the visit's crew is Dmitry, whose app is in Spanish (the demo's m-dima) — the paper is in Spanish
 *   («Orden de trabajo JOB-0001»), though the one who prints it works in Russian.
 * Finds things by testID; waits on what it checks (the document view's text).
 */
const { visitHas } = require("../visitScreen.cjs");
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // the paper opens in the document view (#4821, web): its text; nothing printed by itself; the view closed again
  const paper = async (press = () => tid("job-pdf").click()) => {
    await watchPrint(p);
    await press();
    await openedDoc(p);
    const text = await p.evaluate(() => document.querySelector('[data-testid="doc-view-frame"]').contentDocument.body.innerText);
    h.expect((await printCount(p)) === 0, "the paper: nothing printed by itself");
    await closeDoc(p);
    return text;
  };

  await h.go("/job/j1");
  await tid("job-pdf").waitFor({ timeout: 8000 });
  // 390 (#4692): no step left in the summary — the PDF is the one button, the whole width (its words)
  const pdfText = (await tid("job-pdf").innerText()).trim();
  h.expect(pdfText === "" || /Наряд/.test(pdfText), `the job: the button says «Наряд» (390) or is the doc icon alone (820 / 1280): «${pdfText}»`);
  h.expect((await tid("job-pdf").getAttribute("aria-label")) === "Наряд", "VoiceOver: «Наряд» — one word on every width (review #4812)");
  const office = await paper();
  h.expect(/Наряд JOB-0001/.test(office), "the paper: «Наряд JOB-0001»");
  h.expect(/1420 Oak Grove Ave/.test(office), "the paper: the address");
  h.expect(/Без цен — для бригады/.test(office), "the paper says it has no prices");
  h.expect(!/\$/.test(office), "the office's paper: no $ at all");
  h.expect(/Бригада — работа выполнена/.test(office) && /Клиент — работа принята/.test(office) && /Дата/.test(office), "#4319: the paper ends with two signatures — the crew's and the client's, each with «Дата»");
  await h.shot("job");

  // #4810 (design review 19.12): «Наряд» is the summary's button only — not twice, not in «⋯»
  await tid("job-screen-more").getByRole("button").first().click();
  h.expect((await p.getByTestId("job-act-work-order").count()) === 0, "the job's «⋯» has no second «Наряд»");
  await pressEscUntilClosed(p);

  // #4295: the visit's button — THAT visit's paper (V7 tomorrow: its own checklist item, not V1's)
  const raw = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
  raw.db.visits = raw.db.visits.map((v) => (v.id === "v7" ? { ...v, checklist: [{ id: "k7", label: "Second day: downspouts", done: false }] } : v));
  await h.seed("octo.db.v5", raw);
  await h.go("/visit/v7");
  // #5305: «Наряд» is a button on the visit as on the job — the same word, and not in «⋯»
  await tid("visit-work-order").waitFor({ timeout: 8000 });
  h.expect((await tid("visit-work-order").getAttribute("aria-label")) === "Наряд", "the visit: the button says «Наряд», as the job's");
  h.expect(!(await visitHas(p, "visit-act-work-order")), "the visit's «⋯» has no second «Наряд»");
  await h.shot("visit");
  const visitPaper = await paper(() => tid("visit-work-order").click());
  h.expect(/Наряд JOB-0001/.test(visitPaper) && /Second day: downspouts/.test(visitPaper), `the visit's «Наряд»: its own checklist (${visitPaper.slice(0, 200)})`);
  h.expect(!/\$/.test(visitPaper), "the visit's paper: no $");

  // #4901: the visit's crew speaks Spanish — the paper is in Spanish (the app stays Russian)
  const raw2 = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
  raw2.db.visits = raw2.db.visits.map((v) => (v.id === "v7" ? { ...v, techId: "m-dima", assigneeIds: ["m-dima"] } : v));
  await h.seed("octo.db.v5", raw2);
  await h.go("/visit/v7");
  const esPaper = await paper(() => tid("visit-work-order").click());
  h.expect(/Orden de trabajo JOB-0001/.test(esPaper) && !/Наряд JOB-0001/.test(esPaper), `#4901: the Spanish crew's paper is in Spanish (${esPaper.slice(0, 120)})`);

  // #5305: a cancelled visit — no paper: it leaves `visits` (as store.cancelVisit and the cloud read do), no button and no «⋯»
  const raw3 = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
  const gone = raw3.db.visits.find((v) => v.id === "v7");
  raw3.db.visits = raw3.db.visits.filter((v) => v.id !== "v7");
  raw3.db.cancelledVisits = [...(raw3.db.cancelledVisits ?? []), { ...gone, cancelReason: "client_cancelled", cancelledAt: new Date().toISOString() }];
  await h.seed("octo.db.v5", raw3);
  await h.go("/visit/v7");
  await p.getByText("Ничего не найдено").or(p.getByTestId("visit-screen")).first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("visit-work-order").count()) === 0 && (await p.getByTestId("visit-screen-more").count()) === 0, "a cancelled visit: no «Наряд», no «⋯»");

  // the technician on the job (the demo's me, on V1 today)
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  await tid("job-pdf").waitFor({ timeout: 8000 });
  const tech = await paper();
  h.expect(/Наряд JOB-0001/.test(tech) && !/\$/.test(tech), "the technician's paper: the same, no $");
};
