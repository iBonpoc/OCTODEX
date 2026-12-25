/**
 * e2e 425 — the invoice card (#1495, DS §12.3 п.1–2, §3 one word of status), the director, every view, by testID:
 * - the head (#4822, #5105): the status in the kind line over the name, the client under it; the state never twice;
 * - the due day once (the bar on a phone, the summary from 820); no reminder yet — said in the reminder row; «⌄» has the dates only;
 * - an overdue invoice carries the same words on the card as in the list of invoices («Просрочен 9 дн»), not «Просрочено»;
 * - reminded before the due day — the row says when (#4278), with no button there.
 * Seed: i1 — $680 owed (#3230), due 9 days ago, sent, never reminded; i2 — owed, due in 3 days, sent; i3 — paid in full.
 */
const { objHead } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const headOf = async (path) => {
    await h.go(path);
    await tid("invoice-screen").waitFor({ timeout: 8000 });
    // #4822 (DS §12.13.0 п.2): the status in the kind line over the name; #5105: under the name — the client
    const head = await objHead(p, "invoice-screen", "invoice-head");
    h.expect(head.row && head.above && head.factUnder && !head.statusUnder, `${path}: the status over the name, the client under it (${JSON.stringify(head)})`);
    return head.status;
  };
  const text = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");
  const reminderRows = () => p.getByTestId("invoice-reminder").locator("visible=true").count();
  // the due day, once: the bar on a phone, under the summary's step from 820
  const due = () => text(h.layout.width < 820 ? "invoice-bar-hint" : "invoice-balance-reason");

  const i1 = await headOf("/invoice/i1");
  h.expect(/Просрочен 9 дн/.test(i1), `i1: overdue by 9 days (${i1})`);
  await h.expectText(/Просрочен 9 дн/, "i1: the card's chip says «Просрочен 9 дн», as the list does");
  h.expect(/Напоминаний не было/.test(await text("invoice-reminder")), "i1: no reminder sent — said in the row");
  h.expect(/^(?!.*Просрочен).*Срок был /.test(await due()), `i1: the due day (${await due()})`);
  await tid("invoice-head-toggle").click();
  await tid("invoice-next").waitFor({ timeout: 5000 });
  const dates = await text("invoice-next");
  h.expect(/Срок /.test(dates) && !/Просрочен|напоминани[ея] не/.test(dates), `i1: «⌄» has the dates only (${dates})`);
  await h.shot("overdue");
  const i2 = await headOf("/invoice/i2");
  h.expect(/Ждёт оплаты/.test(i2) && /Срок /.test(await due()), `i2: waiting, the due day (${i2})`);
  h.expect((await reminderRows()) === 0, "i2: never reminded, not overdue — no row");
  // #4278: reminded before the due day — the card says it too
  {
    const raw = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
    const inv = raw.db.invoices.find((x) => x.id === "i2");
    raw.db.activities.push({ id: "a-e2e-4278", subjectType: "customer", subjectId: inv.customerId, kind: "sms", meta: { reminder: "1", invoiceId: "i2" }, at: new Date(Date.now() - 86_400_000).toISOString(), actorId: raw.db.me });
    await h.seed("octo.db.v5", raw);
    await headOf("/invoice/i2");
    h.expect(/Напомнили /.test(await text("invoice-reminder")), "i2 reminded before due: the row says when");
    h.expect((await p.getByTestId("invoice-remind-row").locator("visible=true").count()) === 0, "i2: not overdue — no button in the row, «Напомнить» is in «⋯»");
  }
  const empty = await text("invoice-no-receipts");
  h.expect(/Оплат пока нет/.test(empty), `i2: no receipts yet (${empty})`);
  // DS: where a payment comes from is the main step, not a hint in the empty text; 390 (#4692): the bar's short «Принять $…»
  h.expect(/Принять/.test(await tid("invoice-take-payment").innerText()), "i2: «Принять оплату» is the main step");
  const i3 = await headOf("/invoice/i3");
  h.expect(/Оплачено/.test(i3) && (i3.match(/Оплачен/g) ?? []).length === 1, `i3: paid, said once (${i3})`);
  const note = await text("invoice-balance");
  h.expect(!/Остаток/.test(note), `i3: under a paid sum no «Остаток» (design review #4015 PR 4: ${note})`);

  // the same word in the list of invoices
  // lists B (#2992): the row says it under its sum — «Просрочен 9 дн» (status, icon + word), never a bare «Просрочено»
  await h.go("/invoice");
  const row = (await tid("invoice-row-i1").innerText()).replace(/\s+/g, " ");
  h.expect(/Просрочен 9 дн/.test(row) && !/Просрочено/.test(row), `the list of invoices: i1 is 9 days late (${row})`);
};
