/**
 * e2e 4260 — «Наряд»: the job's PDF for the crew, without prices (#4260; DS §12.13.0 — the «PDF» circle, as the estimate's and the
 * invoice's). Every view.
 * - the job JOB-0001: the round «PDF» button `job-pdf` beside the step, VoiceOver «Наряд — PDF без цен»;
 * - pressed (web: the print frame): the paper says «Наряд JOB-0001», the address, «Без цен — для бригады», and no $ at all;
 * - the technician on the job: the same circle, the same paper without a $.
 * Finds things by testID; waits on what it checks (the print frame's text).
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // the print frame lives a moment (saveEstimatePdf, web): keep its text when it is written
  const paper = async () => {
    await p.evaluate(() => {
      window.__paper = null;
      new MutationObserver((_, o) => {
        const f = document.querySelector("iframe");
        if (!f) return;
        const read = () => { const b = f.contentDocument && f.contentDocument.body; if (b && b.innerText.trim()) { window.__paper = b.innerText; o.disconnect(); } else setTimeout(read, 20); };
        read();
      }).observe(document.body, { childList: true, subtree: true });
    });
    await tid("job-pdf").click();
    await p.waitForFunction(() => !!window.__paper, null, { timeout: 5000 });
    return p.evaluate(() => window.__paper);
  };

  await h.go("/job/j1");
  await tid("job-pdf").waitFor({ timeout: 8000 });
  h.expect((await tid("job-pdf").innerText()).trim() === "PDF", "the job: the round button says «PDF»");
  h.expect((await tid("job-pdf").getAttribute("aria-label")) === "Наряд — PDF без цен", "VoiceOver: «Наряд — PDF без цен»");
  const office = await paper();
  h.expect(/Наряд JOB-0001/.test(office), "the paper: «Наряд JOB-0001»");
  h.expect(/1420 Oak Grove Ave/.test(office), "the paper: the address");
  h.expect(/Без цен — для бригады/.test(office), "the paper says it has no prices");
  h.expect(!/\$/.test(office), "the office's paper: no $ at all");
  await h.shot("job");

  // the technician on the job (the demo's me, on V1 today)
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  await tid("job-pdf").waitFor({ timeout: 8000 });
  const tech = await paper();
  h.expect(/Наряд JOB-0001/.test(tech) && !/\$/.test(tech), "the technician's paper: the same, no $");
};
