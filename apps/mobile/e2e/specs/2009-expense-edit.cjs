/**
 * e2e 2009 — an expense opens and is corrected (#2009; before: its row did nothing, a wrong sum stayed for ever). Every view.
 * С1. ДАНО расход $884 с опечаткой на работе. КОГДА открываю его из «Расходов» и ставлю $88.40. ТОГДА в «Расходах» и в расходах работы $88.
 * С1а. a wrong sum and «Другое место…» left empty say why and nothing is saved; the job of no visit today can be chosen.
 * С1б. «Вернуть» on the toast puts the old values back; leaving with a change asks first.
 * С1в. no receipt — «Без чека»; corrected — «Кто исправил», taken back — not said.
 * С4. the technician: his own expense opens from the visit; another person's — its job, and by the address there is no such screen: its
 *     button leads where he may go (the job, else «Главная»), never to «Расходы».
 * Finds things by testID; waits on what it checks.
 */
const { sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const amount = () => vis("field-amount").locator("input").first();
  const saved = (want) =>
    p.waitForFunction((w) => {
      const x = (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.expenses ?? []).find((e) => e.id === "x2");
      return !!x && Object.entries(w).every(([k, v]) => x[k] === v);
    }, want, { timeout: 8000 });
  // a value of a field: its menu or its sheet-list — gone before the next step
  const pick = async (field, key) => {
    await vis(`${field}-button`).click();
    await vis(new RegExp(`^${field}(-picker)?-${key}$`)).click();
    await p.getByTestId(new RegExp(`^${field}(-picker)?-${key}$`)).locator("visible=true").first().waitFor({ state: "hidden", timeout: 5000 });
    await sheetGone(p);
  };

  // С1: open from the list, correct the sum
  await h.go("/money");
  await vis("expense-row-x2").click();
  await vis("expense-screen").waitFor({ timeout: 8000 });
  h.expect((await amount().inputValue()) === "884.00", `the sum as it is (${await amount().inputValue()})`);
  h.expect(/ABC Supply/.test(await vis("expense-vendor").innerText()), "the place as it is");
  h.expect(/Кто внёс: \S/.test(await vis("expense-by").innerText()), "who entered it is said on every width");
  h.expect(/Без чека/.test(await vis("expense-no-receipt").innerText()), "no receipt — said so");
  h.expect((await p.getByTestId("expense-changed-by").count()) === 0, "nobody corrected it yet — not said");
  await h.shot("expense");

  // С1а: not a sum — said under the field, nothing saved, the screen stays
  await amount().fill("0");
  await vis("expense-save").click();
  await vis("field-amount-error").waitFor({ timeout: 3000 });
  h.expect(/\/expense\/x2/.test(p.url()), "a wrong sum: the screen stays");
  await amount().fill("88.40");
  await vis("expense-save").click();
  await saved({ amountCents: 8840, vendor: "ABC Supply", jobId: "j1" });
  await vis("expense-row-x2").waitFor({ timeout: 8000 });
  const marked = (yes) => p.waitForFunction((y) => !!(JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.expenses ?? []).find((e) => e.id === "x2")?.updatedBy === y, yes, { timeout: 8000 });
  await marked(true);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="expense-row-x2"]')].some((e) => e.offsetParent && /−\$88(?!\d)/.test(e.innerText)), null, { timeout: 5000 });
  // С1б: «Вернуть» puts the old sum back
  await p.getByText("Вернуть", { exact: true }).locator("visible=true").first().click();
  await saved({ amountCents: 88400 });
  await marked(false);

  // the job's expenses: the row opens it; the place typed by hand, another kind, a job without a visit today
  await h.go("/job/j1");
  await vis("job-screen-sections-expenses").click();
  await vis("job-expense-x2").click();
  await vis("expense-screen").waitFor({ timeout: 8000 });
  await pick("expense-vendor", "__own__");
  await vis("field-vendor").waitFor({ timeout: 3000 });
  await vis("expense-save").click();
  await vis("field-vendor-error").waitFor({ timeout: 3000 });
  h.expect(/\/expense\/x2/.test(p.url()), "no place typed: the screen stays");
  await vis("field-vendor").locator("input").first().fill("Corner Hardware");
  await pick("expense-category", "tools");
  const db = await h.db();
  const today = new Date(await p.evaluate(() => Date.now())).toDateString();
  const other = db.jobs.find((j) => j.id !== "j1" && !j.id.startsWith("insp-") && !db.visits.some((v) => v.jobId === j.id && new Date(v.start).toDateString() === today));
  h.expect(!!other, "the demo has a job without a visit today");
  await pick("expense-job", other.id);
  await h.shot("expense-changed");
  // leaving with a change asks first; «Продолжить» keeps the form
  await p.goBack();
  await vis("unsaved-keep").waitFor({ timeout: 5000 });
  await vis("unsaved-keep").click();
  await p.getByTestId("unsaved-ask").locator("visible=true").first().waitFor({ state: "hidden", timeout: 5000 });
  await vis("expense-save").click();
  await saved({ amountCents: 88400, vendor: "Corner Hardware", category: "tools", jobId: other.id });
  // the job no longer counts it, the other one does
  await h.go(`/job/${other.id}`);
  await vis("job-screen-sections-expenses").click();
  await vis("job-expense-x2").waitFor({ timeout: 8000 });
  // who corrected it, under who entered it
  await vis("job-expense-x2").click();
  await vis("expense-changed-by").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="field-amount"]')].some((e) => e.offsetParent && /Сумма/.test(e.innerText)), null, { timeout: 5000 });
  h.expect(/Кто исправил: \S/.test(await vis("expense-changed-by").innerText()), "who corrected it");
  await h.shot("expense-corrected");
  await h.go("/job/j1");
  await vis("job-screen-sections-expenses").click();
  await vis("job-expense-sum").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("job-expense-x2").locator("visible=true").count()) === 0, "the first job does not have it any more");

  // С4: the technician — another person's expense: no such screen; from the visit — its job
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.expenses = raw.db.expenses.map((x) => (x.id === "x2" ? { ...x, jobId: "j1" } : x));
  await h.seed("octo.db.v5", raw);
  await h.seed("octo.role.v1", "tech");
  await h.go("/expense/x2");
  await vis("expense-not-found").waitFor({ timeout: 8000 });
  await h.shot("expense-not-found-tech");
  // «Расходы» are not his: the way out is the job it is on, or «Главная» when there is none
  await vis("expense-not-found-back").getByText("К работе", { exact: true }).click();
  await p.waitForURL((u) => u.pathname === "/job/j1", { timeout: 8000 });
  await h.go("/expense/gone");
  await vis("expense-not-found-back").getByText("На главную", { exact: true }).click();
  await p.waitForURL((u) => u.pathname === "/visits", { timeout: 8000 });
  await h.go("/visit/v1");
  await vis("visit-expense").click();
  await p.waitForURL((u) => u.pathname === "/job/j1", { timeout: 8000 });
  // his own — opens
  raw.db.expenses = raw.db.expenses.map((x) => (x.id === "x2" ? { ...x, memberId: raw.db.me } : x));
  await h.seed("octo.db.v5", raw);
  await h.go("/visit/v1");
  await vis("visit-expense").click();
  await vis("expense-screen").waitFor({ timeout: 8000 });
  await h.shot("expense-tech");
  await h.seed("octo.role.v1", "director");
};
