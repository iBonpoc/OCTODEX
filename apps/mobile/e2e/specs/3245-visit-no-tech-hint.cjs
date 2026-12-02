/**
 * e2e 3245 (#3245; founder 01.12: «выезд можно сохранить без мастера, его потом назначит диспетчер… обдумай») — six views (h.layout).
 * С1 ДАНО the office's visit form of a job, КОГДА nobody is chosen in «Мастер», ТОГДА the line under the field says where the visit
 *    goes: «Без мастера — попадёт в «Требует внимания»» (saving stays allowed — Jobber / Housecall Pro «Unassigned»).
 * С2 КОГДА a person is ticked, ТОГДА the line is gone.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const L = JSON.stringify(h.layout);
  await h.go("/today");
  const db = await h.db();
  await h.go("/job/schedule?jobId=j1");
  await tid("vf-all-day").waitFor({ timeout: 8000 });
  // untick whoever the form chose by default
  const rows = db.members.filter((m) => !m.pending).map((m) => m.id);
  for (const id of rows) {
    const row = p.getByTestId(`vf-tech-${id}`).locator("visible=true").first();
    if ((await row.count()) && (await row.getAttribute("aria-selected")) === "true") await row.click();
  }
  await tid("vf-tech-none").waitFor({ timeout: 4000 });
  const line = (await tid("vf-tech-none").textContent()) ?? "";
  h.expect(line === "Без мастера — попадёт в «Требует внимания»", `С1 ${L}: the line under «Мастер» (${line})`);
  await h.shot("no-tech");
  // С2: one person — the line is gone
  let first = null;
  for (const id of rows) if (!first && (await p.getByTestId(`vf-tech-${id}`).locator("visible=true").count())) first = id;
  h.expect(!!first, `С2 ${L}: the form lists people`);
  await tid(`vf-tech-${first}`).click();
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="vf-tech-none"]')].some((e) => e.getBoundingClientRect().height > 0), null, { timeout: 4000 });
  h.expect((await p.getByTestId("vf-tech-none").locator("visible=true").count()) === 0, `С2 ${L}: a person chosen — no line`);
};
