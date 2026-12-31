/**
 * e2e 4266 — the client's link is the office's (crm review of #4265): the technician's view of the sent estimate EST-0006 has no
 * «Отозвать ссылку» in «⋯», the director's has it (red, last); on the job JOB-0001 the technician sees no «Прибыль сейчас» and
 * cannot change «Направление» (lead, #4266). Every view. Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const menu = async () => {
    await tid("estimate-screen-more").getByRole("button").first().click();
    await tid("menu-items").waitFor({ timeout: 3000 });
    const ids = await tid("menu-items").evaluate((m) => [...m.querySelectorAll('[role="menuitem"]')].map((e) => e.getAttribute("data-testid")));
    await pressEscUntilClosed(p, tid("menu-items"));
    return ids;
  };

  await h.go("/estimate/e6");
  await tid("est-act-pdf").waitFor({ timeout: 8000 });
  const dir = await menu();
  h.expect(dir.slice(-2).join() === "est-act-revoke,est-act-delete", `the director: «Отозвать ссылку», then «Удалить» (#5432) last (${dir.join(", ")})`);

  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/e6");
  // #5146: the office's estimate has no prices for him, nor its PDF
  await tid("est-no-prices").waitFor({ timeout: 8000 });
  if (await p.getByTestId("estimate-screen-more").locator("visible=true").count()) {
    const tech = await menu();
    h.expect(!tech.includes("est-act-revoke"), `the technician: no «Отозвать ссылку» (${tech.join(", ")})`);
  }
  await h.shot("tech");

  // the job: no profit, the direction read-only (its row may be in «⌄» — #4259)
  await h.go("/job/j1");
  await p.locator('[data-testid="job-contact"], [data-testid="job-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 }); // 390: the bottom bar (#4692)
  h.expect((await p.getByTestId("job-profit").count()) === 0, "the technician: no «Прибыль сейчас» on the job");
  if (await p.getByTestId("job-head-toggle").locator("visible=true").count()) await require("../objectScreen.cjs").objOpenHead(p, "job-head");
  // the row is there and cannot be pressed: the form's field disabled, or the panel's row with no press (no button)
  await p.locator('[data-testid="dir-field"], [data-testid="dir-row"]').locator("visible=true").first().waitFor({ timeout: 5000 });
  const live = await p.evaluate(() =>
    document.querySelectorAll('[data-testid="dir-field-button"]:not([aria-disabled="true"]), [data-testid="dir-row"][role="button"]:not([aria-disabled="true"])').length,
  );
  h.expect(live === 0, "the technician cannot change the job's direction");
};
