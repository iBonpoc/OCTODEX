/**
 * e2e 4260 — «Наряд»: the job's PDF for the crew, without prices (#4260; DS §12.13.0 — the «PDF» circle, as the estimate's and the
 * invoice's). Every view.
 * - the job JOB-0001: the round «PDF» button `job-pdf` beside the step, VoiceOver «Наряд — PDF без цен»;
 * - pressed (web: the print frame): the paper says «Наряд JOB-0001», the address, «Без цен — для бригады», and no $ at all;
 * - the technician on the job: the same circle, the same paper without a $.
 * - #4295: «Наряд» by its name in the job's «⋯» (`job-act-work-order`); the visit's «⋯» (`visit-act-work-order`) makes THAT visit's
 *   paper — V7 (tomorrow) shows its own checklist item, not V1's; the paper ends with «Выполнено — подпись» and «Дата»; no $.
 * Finds things by testID; waits on what it checks (the print frame's text).
 */
const { visitAct } = require("../visitScreen.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // the print frame lives a moment (saveEstimatePdf, web): keep its text when it is written
  const paper = async (press = () => tid("job-pdf").click()) => {
    await p.evaluate(() => {
      window.__paper = null;
      new MutationObserver((_, o) => {
        const f = document.querySelector("iframe");
        if (!f) return;
        const read = () => { const b = f.contentDocument && f.contentDocument.body; if (b && b.innerText.trim()) { window.__paper = b.innerText; o.disconnect(); } else setTimeout(read, 20); };
        read();
      }).observe(document.body, { childList: true, subtree: true });
    });
    await press();
    await p.waitForFunction(() => !!window.__paper, null, { timeout: 5000 });
    return p.evaluate(() => window.__paper);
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

  // #4295: the visit's «⋯» — THAT visit's paper (V7 tomorrow: its own checklist item, not V1's)
  const raw = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
  raw.db.visits = raw.db.visits.map((v) => (v.id === "v7" ? { ...v, checklist: [{ id: "k7", label: "Second day: downspouts", done: false }] } : v));
  await h.seed("octo.db.v5", raw);
  await h.go("/visit/v7");
  const visitPaper = await paper(() => visitAct(p, "visit-act-work-order"));
  h.expect(/Наряд JOB-0001/.test(visitPaper) && /Second day: downspouts/.test(visitPaper), `the visit's «Наряд»: its own checklist (${visitPaper.slice(0, 200)})`);
  h.expect(!/\$/.test(visitPaper), "the visit's paper: no $");

  // the technician on the job (the demo's me, on V1 today)
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  await tid("job-pdf").waitFor({ timeout: 8000 });
  const tech = await paper();
  h.expect(/Наряд JOB-0001/.test(tech) && !/\$/.test(tech), "the technician's paper: the same, no $");
};
