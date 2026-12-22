/**
 * e2e 3400 — a client with an unpaid invoice not due yet: the card is not empty and never says «all calm» (#3400), every view.
 * С1. ДАНО клиент c4 (счёт INV-0102 на $960, срок впереди, работа сделана), директор. КОГДА карточка клиента. ТОГДА «Сейчас» —
 *     «Счёт не оплачен» с этим счётом, не «всё спокойно»; на «Обзоре» группа «Долг» со строкой счёта и суммой; главная — «Принять».
 * С2. ДАНО то же, мастер. КОГДА карточка. ТОГДА ни группы долга, ни суммы.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");
  await h.go("/client/c4");
  await tid("client-overview").waitFor({ timeout: 8000 });
  await h.shot("card");
  const now = await flat("client-now");
  h.expect(/Счёт не оплачен/.test(now) && /INV-0102/.test(now) && !/спокойно/.test(now), `С1: «Сейчас» names the unpaid invoice (${now})`);
  const row = await flat("client-debt-i2");
  h.expect(/INV-0102/.test(row) && /\$960(?![.\d])/.test(row), `С1: the debt row on «Обзор» (${row})`);
  const main = await p.locator('[data-testid="client-next-pay"]').locator("visible=true").first().innerText();
  h.expect(/Принять/.test(main) && /\$960/.test(main), `С1: the one main step takes the payment (${main})`);
  await tid("client-debt-i2").click();
  await p.waitForURL(/\/invoice\/i2\b/, { timeout: 5000 });

  // the tech opens only a client of his own visits: give him one on the client's job
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.visits.push({ ...raw.db.visits[0], id: "v3400", jobId: "j4", techId: raw.db.me, assigneeIds: [raw.db.me], step: "scheduled", closed: false, start: new Date(Date.now() + 3600e3).toISOString() });
  await h.seed("octo.db.v5", raw);
  await h.seed("octo.role.v1", "tech");
  await h.go("/client/c4");
  await tid("client-screen").waitFor({ timeout: 8000 });
  await tid("client-overview").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("client-debt").locator("visible=true").count()) === 0, "С2: the tech sees no debt group");
  h.expect(!/\$960/.test(await flat("client-screen")), "С2: no sum for the tech");
};
