/**
 * e2e 5079 — a salesman's expense is never lost on another person's deal (#5079). Every view.
 * С1. ДАНО продавец, первый выезд сегодня — по работе другого продавца (она без сумм, moneyHidden). КОГДА открывает «Новый расход».
 *     ТОГДА этой работы в списке нет, стоит «Общий расход», под полем — почему и куда отдать чек; два нажатия «Сохранить» — один расход.
 * С2. ДАНО его выезд сегодня по своей работе. ТОГДА она предложена и стоит по умолчанию, подписи нет.
 * The marks as the cloud gives them (repo.ts), by hand in the demo — as 4986-sales-foreign. Finds things by testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db, DB_KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const me = raw.db.me;
  // the page's clock (the run sets it to the company's noon), not this process's
  const now = await p.evaluate(() => Date.now());
  const later = new Date(now + 3 * 86400000).toISOString();
  const mine = (v) => v.techId === me || (v.assigneeIds ?? []).includes(me);
  // one visit of his today, on job j3
  const visits = raw.db.visits.map((v) => (v.id === "v3" ? { ...v, jobId: "j3", start: new Date(now).toISOString(), techId: me, assigneeIds: [me] } : mine(v) ? { ...v, start: later } : v));
  const title = raw.db.jobs.find((j) => j.id === "j3").title;
  const seed = async (foreign) => {
    await h.seed(DB_KEY, { ...raw, db: { ...raw.db, visits, jobs: raw.db.jobs.map((j) => (j.id === "j3" && foreign ? { ...j, moneyHidden: true, amountCents: 0 } : j)) } });
    await h.seed("octo.role.v1", "sales");
    await h.go("/expense/new");
    await vis("expense-save").waitFor({ timeout: 8000 });
  };

  // С1: another person's job
  await seed(true);
  // the only choice left: a segment, its options are `expense-job-<key>` (more choices or long names — a field with a menu, `expense-job`)
  const offered = await p.locator('[data-testid^="expense-job"]').locator("visible=true").allInnerTexts();
  h.expect((await vis("expense-job-none").getAttribute("aria-checked", { timeout: 3000 }).catch(() => null)) === "true", `«Общий расход» by default (${offered.join(" | ")})`);
  h.expect(!(await p.locator("body").innerText()).includes(title), "another person's job is not offered");
  h.expect(/другого продавца/.test(await vis("expense-job-foreign").innerText()), "the form says why the job is not there");
  await h.shot("foreign");
  await vis("field-amount").locator("input").first().fill("50.79");
  // two taps at once are one expense
  await vis("expense-save").evaluate((el) => (el.click(), el.click()));
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.expenses ?? []).some((e) => e.amountCents === 5079 && e.jobId === null), DB_KEY, { timeout: 8000 });
  // the form has left, so both taps were handled and written (the store writes 250 ms later)
  await p.getByTestId("expense-save").locator("visible=true").first().waitFor({ state: "hidden", timeout: 8000 });
  await p.waitForTimeout(600);
  const made = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.expenses.filter((e) => e.amountCents === 5079).length, DB_KEY);
  h.expect(made === 1, `the expense is in the data, on no job, once (${made})`);

  // С2: his own job
  await seed(false);
  h.expect((await vis("expense-job").innerText()).includes(title), "his own job is offered and chosen");
  h.expect((await p.getByTestId("expense-job-foreign").count()) === 0, "nothing hidden — nothing said");
  await h.seed("octo.role.v1", "director");
};
