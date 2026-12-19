/**
 * e2e 4812 — the job card's main button comes from the template's table `jobMain` (#4810, DS §8.9б), not from the old ladder of steps.
 * С1. ДАНО работа, выезд которой ЗАВТРА (сегодня выездов нет), директор. КОГДА карточка. ТОГДА главной кнопки шага нет
 *     (ни «Начать выезд», ни «Открыть выезд»): остаются Call · Text · Route на 390; в «Итого» шага нет.
 * С2. ДАНО работа j1 с выездом СЕГОДНЯ (демо). КОГДА карточка. ТОГДА главная — шаг выезда из шаблона (`job-next-start`).
 * С3. ДАНО работа без выездов, не выполнена. КОГДА карточка. ТОГДА главная «Запланировать» (`job-next-schedule`).
 * Finds things by testID; waits on what it checks.
 */
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const anyStep = () => p.evaluate(() => [...document.querySelectorAll('[data-testid^="job-next-"]')].filter((e) => e.offsetParent !== null).map((e) => e.getAttribute("data-testid")));
  await h.go("/today");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.jobs?.length, KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = raw.db.jobs.find((j) => j.id === "j1");
  const vBase = raw.db.visits.find((v) => v.jobId === "j1");
  const day = 24 * 3600 * 1000;
  // a job whose only open visit is tomorrow, and one with no visit at all
  raw.db.jobs.push({ ...base, id: "j4812t", title: "Tomorrow 4812", status: "scheduled", estimateId: undefined }, { ...base, id: "j4812n", title: "NoVisit 4812", status: "unscheduled", estimateId: undefined });
  raw.db.visits = raw.db.visits.filter((v) => !["j4812t", "j4812n"].includes(v.jobId));
  raw.db.visits.push({ ...vBase, id: "v4812t", jobId: "j4812t", step: "scheduled", start: new Date(new Date(vBase.start).getTime() + day).toISOString(), photos: [], checklist: [] });
  await h.seed(KEY, raw);
  await h.seed("octo.role.v1", "director");

  // С1
  await h.go("/job/j4812t");
  await vis("job-screen").first().waitFor({ timeout: 8000 });
  await vis("job-now").first().waitFor({ timeout: 5000 });
  h.expect((await anyStep()).length === 0, `С1: a visit tomorrow — no main step (${(await anyStep()).join(", ")})`);

  // С2
  await h.go("/job/j1");
  await vis("job-next-start").first().waitFor({ timeout: 8000 });
  h.expect((await vis("job-next-start").count()) === 1, "С2: a visit today — its step, one button");

  // С2б (#4812 review): «Выезжаю» DOES the step — the visit's step is set (en_route), the main becomes «Открыть выезд»
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  const go = vis("job-next-start").first();
  await go.waitFor({ timeout: 8000 });
  if (/Выезжаю/.test(await go.innerText())) {
    await go.click();
    await p.waitForFunction(() => /Открыть выезд/.test(document.querySelector('[data-testid="job-next-start"]')?.textContent || ""), null, { timeout: 8000 });
    await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k) ?? "{}")?.db?.visits?.some((x) => x.jobId === "j1" && x.step === "en_route"), KEY, { timeout: 8000 });
    h.expect(true, "С2б: the visit is «en_route» after the press");
    const menu = await p.evaluate(() => [...document.querySelectorAll('[data-testid="job-act-enRoute"]')].length);
    h.expect(menu === 0, "С2б: «Сообщить «В пути»» is not in «⋯» once the step is made");
  }
  await h.seed("octo.role.v1", "director");

  // С3
  await h.go("/job/j4812n");
  await vis("job-next-schedule").first().waitFor({ timeout: 8000 });
  h.expect((await vis("job-next-schedule").count()) === 1, "С3: no visit — «Запланировать»");
};
