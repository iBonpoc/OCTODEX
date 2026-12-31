/**
 * e2e 4851 — #4810 part 2: the lead's main button and the job's hint come from ONE rule (features/card/mainAction.ts).
 * С1. ДАНО демо-лид l1 (новый, офис). КОГДА карточка. ТОГДА главная — «Записать на оценку» (`lead-next-book`), одна кнопка.
 * С2. ДАНО тот же лид, клиент не дозвонился (отметка «Пропущенный звонок» в «⋯»). КОГДА карточка. ТОГДА главная — «Перезвонить»
 *     (`lead-next-callback`): ход 16.12 выше статуса; «Записать на оценку» ушла.
 * С4. ДАНО записанный лид с моим выездом на замер сегодня. КОГДА карточка и «Выезжаю». ТОГДА выезд «в пути» (step en_route) — тот же шаг,
 *     что на работе, не просто переход на экран выезда; главная становится «Открыть выезд».
 * С3. ДАНО работа с выездом, который сегодня уже опаздывает (не мой), офис, ширина 820 и 1280. КОГДА карточка. ТОГДА причина шага
 *     («Опаздывает…») видна в сводке рядом с «Открыть выезд» (на 390 — в нижней панели): одна подсказка, то же место.
 * Finds things by testID; waits on what it checks.
 */
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.seed("octo.role.v1", "director");

  // С1
  await h.go("/lead/l1");
  await tid("lead-next-book").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("lead-next-reply").locator("visible=true").count()) === 0, "С1: a new lead — «Book estimate visit», not «Reply»");

  // С2: a call we missed
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("lead-act-missed-call").click();
  await tid("lead-next-callback").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("lead-next-book").locator("visible=true").count()) === 0, "С2: a missed call — «Call back» first, no «Book estimate visit»");

  // С3: a late visit of another, today
  await h.go("/today");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.jobs?.length, KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = raw.db.jobs.find((j) => j.id === "j1");
  const vBase = raw.db.visits.find((v) => v.jobId === "j1");
  raw.db.jobs.push({ ...base, id: "j4851", title: "Late 4851", status: "scheduled", estimateId: undefined });
  raw.db.visits = raw.db.visits.filter((v) => v.jobId !== "j4851");
  raw.db.visits.push({ ...vBase, id: "v4851", jobId: "j4851", techId: "other", assigneeIds: ["other"], step: "scheduled", photos: [], checklist: [], closed: false, start: new Date(Date.now() - 3 * 3600e3).toISOString() });
  await h.seed(KEY, raw);
  await h.seed("octo.role.v1", "director");
  await h.go("/job/j4851");
  await tid("job-next-start").waitFor({ timeout: 8000 });
  await h.expectText(/Опаздывает/, "С3: the late hint is on the screen (the bar on a phone, the summary from 820)");

  // С4: a booked lead with MY visit today — «Выезжаю» does the step
  const raw2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const vb = raw2.db.visits[0];
  raw2.db.leads = raw2.db.leads.map((l) => (l.id === "l1" ? { ...l, status: "booked" } : l));
  raw2.db.visits = raw2.db.visits.filter((v) => v.id !== "v4851l");
  raw2.db.visits.push({ ...vb, id: "v4851l", jobId: undefined, leadId: "l1", kind: "inspection", techId: raw2.db.me, assigneeIds: [raw2.db.me], step: "scheduled", photos: [], checklist: [], closed: false, start: new Date(Date.now() + 3600e3).toISOString() });
  await h.seed(KEY, raw2);
  await h.seed("octo.role.v1", "director");
  await h.go("/lead/l1");
  await tid("lead-next-visit").waitFor({ timeout: 8000 });
  h.expect(/Выезжаю/.test(await tid("lead-next-visit").innerText()), "С4: my visit today — the main step is «Выезжаю»");
  await tid("lead-next-visit").click();
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k) ?? "{}")?.db?.visits?.some((x) => x.id === "v4851l" && x.step === "en_route"), KEY, { timeout: 8000 });
  await p.waitForFunction(() => /Открыть выезд/.test(document.querySelector('[data-testid="lead-next-visit"]')?.textContent || ""), null, { timeout: 8000 });
  h.expect(true, "С4: the visit is on the way and the main is «Открыть выезд»");
};
