const { objMore } = require("../objectScreen.cjs");
/**
 * e2e 5053 — the tail of the client's debt (#5053, rest of #3400), every view.
 * С1. ДАНО клиент c4, по счёту INV-0102 напоминали 3 дня назад. КОГДА карточка. ТОГДА «Сейчас» говорит «напоминали 3 дн назад».
 * С2. ДАНО три неоплаченных счёта. КОГДА карточка. ТОГДА в «Долге» под счётом — работа без «Остаток по работе ·».
 * С3. ДАНО вид «Линия работы». КОГДА карточка на телефоне. ТОГДА над «Принять $…» — подпись с номером счёта (карточки «Сейчас» нет).
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");
  await h.go("/client/c4");
  await tid("client-overview").waitFor({ timeout: 8000 });
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const at = await p.evaluate(() => new Date(Date.now() - 3 * 86400e3).toISOString());
  raw.db.activities.push({ id: "a5053", subjectType: "customer", subjectId: "c4", kind: "sms", text: "reminder", at, meta: { reminder: "1", invoiceId: "i2" } });
  const i2 = raw.db.invoices.find((x) => x.id === "i2");
  raw.db.invoices.push(
    { ...i2, id: "i5053a", number: "INV-0191", totalCents: 30000, dueDate: "2027-01-10" },
    { ...i2, id: "i5053b", number: "INV-0192", totalCents: 24000, dueDate: "2027-01-20" },
  );
  await h.seed("octo.db.v5", raw);
  await h.go("/client/c4");
  await tid("client-debt").waitFor({ timeout: 8000 });
  await h.shot("card");
  const now = await flat("client-debt-i2");
  h.expect(/INV-0102/.test(now) && /напоминали 3 дн назад/.test(now), `С1: the debt says when the client was reminded (${now})`);
  const row = await flat("client-debt-i5053a");
  h.expect(/Interior painting/.test(row) && !/Остаток по работе/.test(row), `С2: the job without the invoice's plain name (${row})`);

  await objMore(p, "client-screen", "client-look-line");
  await tid("client-line").waitFor({ timeout: 8000 });
  if (h.layout.width === 390) {
    await tid("client-next-pay").waitFor({ timeout: 8000 });
    await h.shot("line");
    const bar = await flat("client-bar");
    h.expect(/INV-0102|напоминали 3 дн назад/.test(bar), `С3: the line look — the button says what it pays (${bar})`);

    // С4 (#2876): the invoice is not overdue yet, it was reminded about — the bar still says when
    const early = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    early.db.invoices = early.db.invoices.filter((x) => !/^i5053/.test(x.id)).map((x) => (x.id === "i2" ? { ...x, dueDate: "2027-01-10" } : x));
    const reload = async (db) => {
      await h.seed("octo.db.v5", db);
      await h.go("/client/c4");
      await tid("client-line").waitFor({ timeout: 8000 });
      await tid("client-next-pay").waitFor({ timeout: 8000 });
      return flat("client-bar");
    };
    const said = await reload(early);
    h.expect(/INV-0102/.test(said) && /напоминали 3 дн назад/.test(said), `С4: not overdue, reminded — the bar says it (${said})`);
    // С5: the reminder was about another invoice — nothing about this one
    early.db.activities = early.db.activities.map((a) => (a.id === "a5053" ? { ...a, meta: { reminder: "1", invoiceId: "i-other" } } : a));
    const other = await reload(early);
    h.expect(/INV-0102/.test(other) && !/напоминали/.test(other), `С5: another invoice's reminder is not said (${other})`);
  }
};
