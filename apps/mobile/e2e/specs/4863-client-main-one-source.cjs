/**
 * e2e 4863 — #4810 part 3: the client's main button is the template's action of the card's ladder (features/card/mainAction.ts clientMain).

 * С1. ДАНО мастер и выезд сегодня у клиента (демо j1). КОГДА карточка и «Выезжаю». ТОГДА шаг выезда поставлен (step en_route),
 *     главная больше не «Выезжаю» — тот же шаг, что на работе и лиде, не просто переход на экран выезда.
 * С2. ДАНО выезд мастера у клиента завтра, и выезд, уже «в пути». КОГДА карточка. ТОГДА главная «Открыть выезд», не «Выезжаю» (второе
 *     нажатие поставило бы «на месте» и снова отправило SMS).
 * Finds things by testID; waits on what it checks.
 */
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.jobs?.length, KEY, { timeout: 8000 });
  const db = await h.db();
  const job = db.jobs.find((j) => j.id === "j1");
  const cid = job.customerId;

  // С2 first (it needs the tech): the demo job's visit today, scheduled, mine
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.visits = raw.db.visits.map((v) => (v.jobId === "j1" ? { ...v, step: "scheduled", closed: false, techId: raw.db.me, assigneeIds: [raw.db.me], start: new Date(Date.now() + 3600e3).toISOString() } : v));
  await h.seed(KEY, raw);
  await h.seed("octo.role.v1", "tech");
  await h.go(`/client/${cid}`);
  await tid("client-next-trip").waitFor({ timeout: 8000 });
  h.expect(/Выезжаю/.test(await tid("client-next-trip").innerText()), "С1: the tech's step on the client is «Выезжаю»");
  await tid("client-next-trip").click();
  await p.waitForFunction(([k, j]) => JSON.parse(localStorage.getItem(k) ?? "{}")?.db?.visits?.some((x) => x.jobId === j && x.step === "en_route"), [KEY, "j1"], { timeout: 8000 });
  h.expect(true, "С1: the visit is on the way after the press (the same step as on the job and the lead)");
  await p.waitForFunction(() => /Открыть выезд/.test(document.querySelector('[data-testid="client-next-trip"]')?.textContent || ""), null, { timeout: 8000 });
  h.expect(true, "С1: after the press the main is «Открыть выезд», not «Выезжаю» again");

  // С2: tomorrow's visit is not «Выезжаю» either
  const raw2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw2.db.visits = raw2.db.visits.map((v) => (v.jobId === "j1" ? { ...v, step: "scheduled", start: new Date(Date.now() + 26 * 3600e3).toISOString() } : v));
  await h.seed(KEY, raw2);
  await h.seed("octo.role.v1", "tech");
  await h.go(`/client/${cid}`);
  await tid("client-next-trip").waitFor({ timeout: 8000 });
  h.expect(!/Выезжаю/.test(await tid("client-next-trip").innerText()), "С2: tomorrow's visit — «Открыть выезд», not «Выезжаю»");
};
