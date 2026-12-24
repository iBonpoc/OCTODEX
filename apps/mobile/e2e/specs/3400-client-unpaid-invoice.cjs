/**
 * e2e 3400 — a client with an unpaid invoice not due yet: the card is not empty and never says «all calm» (#3400), every view.
 * С1. ДАНО клиент c4 (счёт INV-0102 на $960, срок впереди, работа сделана), директор. КОГДА карточка клиента. ТОГДА карточка
 *     суммы — «К оплате $960», группа «Долг» называет счёт с суммой, сроком и работой; главная — «Принять».
 * С2. ДАНО то же, мастер. КОГДА карточка. ТОГДА ни группы долга, ни суммы.
 * С3. ДАНО три неоплаченных счёта, один просрочен. КОГДА карточка. ТОГДА в группе «Долг всего …» все три, у просроченного —
 *     «просрочен с …».
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");
  await h.go("/client/c4");
  await tid("client-overview").waitFor({ timeout: 8000 });
  await h.shot("card");
  // #5105: the money card says what is to pay, the «Долг» group names the invoice with its due date and job
  const sum = await flat("client-sum");
  h.expect(/Interior painting, 2 bedrooms · к оплате \$960/.test(sum) && !/спокойно/.test(sum), `С1: the money card says what is to pay (${sum})`);
  const one = await flat("client-debt");
  h.expect(/INV-0102/.test(one) && /\$960/.test(one) && /до /.test(one) && /Interior painting/.test(one), `С1: sum · number · due date and the job (${one})`);
  const main = await tid("client-next-pay").innerText();
  h.expect(/Принять/.test(main) && /\$960/.test(main), `С1: the one main step takes the payment (${main})`);
  h.expect(!/ещё не оплачен/.test(await flat("client-screen")), "С1: no line of reason over or under the button");

  // С3: three unpaid, one overdue
  const raw3 = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const i2 = raw3.db.invoices.find((x) => x.id === "i2");
  raw3.db.invoices.push(
    { ...i2, id: "i3400a", number: "INV-0191", totalCents: 30000, dueDate: "2026-12-01" },
    { ...i2, id: "i3400b", number: "INV-0192", totalCents: 24000, dueDate: "2027-01-20" },
  );
  await h.seed("octo.db.v5", raw3);
  await h.go("/client/c4");
  await tid("client-debt").waitFor({ timeout: 8000 });
  await h.shot("three");
  const debt = await flat("client-debt");
  h.expect(/Долг всего \$1,500/.test(debt) && /INV-0102/.test(debt) && /INV-0192/.test(debt) && /INV-0191/.test(debt), `С3: all three and their total (${debt})`);
  h.expect(/просрочен с /.test(await flat("client-debt-i3400a")), "С3: the overdue one says since when");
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
