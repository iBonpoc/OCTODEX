/**
 * Wave 3c «Работа выполнена» (S10; docs/specs/17-job.md §4, 13 §3.4.1, 15-flows §1.1 шаг 22, §1.15):
 * - a job going with every visit over → «Работа выполнена?» in the office's queue and on the job;
 * - going with no visit and money left → «Осталось получить $X» by the step, never «Счета оплачены» (#5551);
 * - «Нужен ещё выезд» (in «⋯») → a second visit; the job stays «in progress» (failed before: it went back to «scheduled»);
 * - with an open visit «Завершить работу» (in «⋯») says why and closes nothing;
 * - «Да, выполнена» → done → «Создать счёт на остаток» (only when something is left to invoice);
 * - the technician is never asked.
 */
const { workdayOffset } = require("../companyTime.cjs");
const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);

const { pickVisitDay, pickVisitStart } = require("../visitForm.cjs");
const { objMore } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");
exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  let db = await h.db();
  const job = db.jobs.find((j) => j.id === "j2");
  // j2 is going, its only visit paid; no invoice yet, so the whole contract is left to invoice
  await p.evaluate(([jid, pid]) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.jobs = raw.db.jobs.map((j) => (j.id === jid ? { ...j, status: "in_progress", amountCents: 48000 } : j));
    raw.db.invoices = raw.db.invoices.filter((i) => i.jobId !== jid);
    raw.db.visits = [...raw.db.visits.filter((v) => v.jobId !== jid), { id: "e2e65", jobId: jid, propertyId: pid, kind: "install", techId: "m-ivan", assigneeIds: ["m-ivan"], start: new Date(Date.now() - 5 * 3600_000).toISOString(), durationMin: 60, step: "paid", scope: [], checklist: [], photos: [], amountDueCents: 0 }];
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, [job.id, job.propertyId]);

  // #5551: going, no visit of it here, nothing paid: the step's line says what is left, not «Счета оплачены»
  await setRole(h, "director");
  const noVisit = await p.evaluate((jid) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const was = raw.db.visits.filter((v) => v.jobId === jid);
    raw.db.visits = raw.db.visits.filter((v) => v.jobId !== jid);
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
    return was;
  }, job.id);
  await h.go(`/job/${job.id}`);
  await p.getByTestId("job-next-complete").locator("visible=true").first().waitFor({ timeout: 8000 });
  const why = (await p.getByTestId(h.layout.width < 820 ? "job-bar" : "job-now").locator("visible=true").first().innerText()).replace(/\s+/g, " ");
  h.expect(/Осталось получить \$480/.test(why) && !/Счета оплачены/.test(await h.text()), `nothing is paid: what is left is said (${why})`);
  await h.shot("unpaid");
  await p.evaluate((vs) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.visits = [...raw.db.visits, ...vs];
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, noVisit);

  // the technician: nothing to answer
  await setRole(h, "tech");
  await h.go(`/job/${job.id}`);
  h.expect((await p.getByTestId("job-next-close").count()) === 0, "the technician is not asked");

  // the office: on the job
  await setRole(h, "director");
  await h.go(`/job/${job.id}`);
  // the next step of the card (LAYOUT-RULES §3): «Да, выполнена», its reason under it
  await p.getByTestId("job-next-close").locator("visible=true").first().waitFor({ timeout: 8000 });
  // DS: the «Сейчас» card asks «Работа выполнена?» with «Да, выполнена» and «Нужен ещё выезд» beside it
  // #4015 PR 6 (DS §12.13.0): why this step is the fact under the name, the step itself — the summary `job-now`
  // #4822: no fact — no line under the name (the 390 card's bar says why instead): read the line only when it is drawn
  const now = async () => {
    const ids = ["job-screen-subtitle", "job-now", "job-bar"].filter((id) => id !== "job-bar" || h.layout.width < 820);
    const on = [];
    for (const id of ids) if (id !== "job-screen-subtitle" || (await p.getByTestId(id).locator("visible=true").count()) > 0) on.push(id);
    return (await Promise.all(on.map((id) => p.getByTestId(id).locator("visible=true").first().innerText()))).join(" | ").replace(/\n/g, " | ");
  };
  h.expect(/Работа выполнена\?/.test(await now()), `the office is asked on the job (${await now()})`);
  await h.shot("ask");

  // «Нужен ещё выезд» (DS: the second step beside «Да, выполнена») → the visit form → the job stays in progress
  const more = (id) => objMore(p, "job-screen", id);
  // 390 (#4692): the bottom bar holds «Да, выполнена»; the second answer is in «⋯»
  if ((await p.getByTestId("job-next-more").locator("visible=true").count()) > 0) await p.getByTestId("job-next-more").locator("visible=true").first().click();
  else await more("job-next-more");
  await p.waitForURL(/\/job\/schedule/, { timeout: 5000 });
  h.expect(new URL(p.url()).pathname === "/job/schedule", `«Нужен ещё выезд» → the visit form (${p.url()})`);
  await pickVisitDay(p, workdayOffset(2)); // the day — DateField (spec 56 wave 5б)
  await p.getByRole("option", { name: "Ivan Sokolov" }).last().click();
  await pickVisitStart(p, 13 * 60); // «Начало ⌄» — 1:00 PM
  await p.getByRole("button", { name: "Запланировать", exact: true }).last().click();
  await p.waitForTimeout(600);
  await h.sheet().getByRole("button", { name: "Не сейчас" }).click();
  await p.waitForTimeout(400);
  db = await h.db();
  h.expect(db.jobs.find((j) => j.id === job.id).status === "in_progress", "a second visit keeps the job in progress");

  // an open visit: «Завершить работу» explains, closes nothing; no question while a visit is open
  await h.go(`/job/${job.id}`);
  await p.getByTestId("job-now").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("job-next-close").count()) === 0, "no question while a visit is open");
  // #4812 review: with an open visit the main button is NOT «Завершить работу» (it would only refuse); the refusal is told from «⋯»
  h.expect((await p.getByTestId("job-next-complete").locator("visible=true").count()) === 0, "no «Завершить работу» as the main step while a visit is open");
  await more("job-act-complete");
  await h.expectText(/Сначала завершите или отмените открытые выезды/, "why it is not closed");
  db = await h.db();
  h.expect(db.jobs.find((j) => j.id === job.id).status === "in_progress", "not closed with an open visit");

  // the second visit is over → the question in the queue (Разбор) → «Да, выполнена» → invoice the balance
  await p.evaluate((jid) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.visits = raw.db.visits.map((v) => (v.jobId === jid ? { ...v, step: "paid" } : v));
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, job.id);
  await h.go("/triage");
  await h.expectText(/работа выполнена\?/, "«Работа выполнена?» in the office's queue (Разбор)");
  await h.go(`/job/${job.id}`);
  await p.getByTestId("job-next-close").locator("visible=true").first().click();
  await p.getByTestId("job-next-rest").locator("visible=true").first().waitFor({ timeout: 5000 });
  // the store writes its copy a moment after the screen shows it
  await p.waitForFunction((jid) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.jobs ?? []).find((j) => j.id === jid)?.status === "done", job.id, { timeout: 5000 });
  db = await h.db();
  h.expect(db.jobs.find((j) => j.id === job.id).status === "done", "«Да, выполнена» → done");
  // DS: the main step «Счёт на остаток», its reason the card's title; the contract $480 nothing of it paid
  h.expect(/часть суммы ещё не выставлена/.test(await now()), `offer to invoice the balance (${await now()})`);
  h.expect((await p.getByTestId("job-now-figure").locator("visible=true").first().innerText()).trim() === "$480", "#3574: the summary is an overview — whole dollars, the contract to bill is $480");
  await h.shot("done");
  await p.getByTestId("job-next-rest").locator("visible=true").first().dblclick();
  await p.waitForFunction((jid) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.invoices ?? []).some((i) => i.jobId === jid), job.id);
  await settle(p, { quietMs: 120, maxMs: 2000 }); // a second invoice from the second tap would be written by now
  db = await h.db();
  h.expect(db.invoices.filter((i) => i.jobId === job.id).length === 1, "a double tap makes one balance invoice");
  const inv = db.invoices.find((i) => i.jobId === job.id);
  h.expect(inv && inv.kind === "final" && inv.totalCents === 48000, `balance invoice: ${JSON.stringify(inv)}`);
  await h.go(`/job/${job.id}`);
  await p.getByTestId("job-now").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("job-next-rest").count()) === 0, "nothing left to invoice → no offer");
  // a closed job takes no new visit
  h.expect((await p.getByTestId("job-next-more").count()) + (await p.getByTestId("job-schedule").count()) === 0, "no «Ещё один выезд» on a closed job");
  await h.go(`/job/schedule?jobId=${job.id}`);
  await h.expectText(/Работа закрыта — новый выезд не ставится/, "the visit form refuses a closed job");
};
