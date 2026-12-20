/**
 * e2e 425 — the invoice card (#1495, DS §12.3 п.1–2, §3 one word of status), the director, every view, by testID:
 * - the head (DS §12.13.0, #4015 PR 4; #4822: the status in the kind line over the name, the fact under it): the status and ONE fact of what next — overdue by N days and no
 *   reminder yet / waiting, the due day / paid, the day; the state never twice; the dates line at the end carries the dates only;
 * - an overdue invoice carries the same words on the card as in the list of invoices («Просрочен 9 дн»), not «Просрочено»;
 * - with no payment yet the receipts' empty text says where a payment will appear.
 * - #4278: reminded before the due day — «Срок … · напомнили …» under the name;
 * Seed: i1 — $680 owed (#3230), due 9 days ago, sent, never reminded; i2 — owed, due in 3 days, sent; i3 — paid in full.
 */
const { objHead } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const headOf = async (path) => {
    await h.go(path);
    await tid("invoice-screen").waitFor({ timeout: 8000 });
    // #4822 (DS §12.13.0 п.2): the status in the kind line over the name, the one fact under the name — the head is both
    const head = await objHead(p, "invoice-screen", "invoice-head");
    h.expect(head.row && head.above && head.factUnder && !head.statusUnder, `${path}: the status over the name, the fact under it (${JSON.stringify(head)})`);
    return `${head.status} · ${head.fact ?? ""}`;
  };

  const i1 = await headOf("/invoice/i1");
  h.expect(/Просрочен 9 дн/.test(i1) && /напоминаний не было/i.test(i1), `i1: overdue by 9 days, no reminder sent (${i1})`);
  await h.expectText(/Просрочен 9 дн/, "i1: the card's chip says «Просрочен 9 дн», as the list does");
  h.expect((i1.match(/Просрочен/g) ?? []).length === 1, `i1: «Просрочен» once in the head (${i1})`);
  const dates = (await tid("invoice-next").innerText()).replace(/\s+/g, " ");
  h.expect(/Срок /.test(dates) && !/Просрочен|напоминани[ея] не/.test(dates), `i1: the line at the end has the dates only (${dates})`);
  await h.shot("overdue");
  const i2 = await headOf("/invoice/i2");
  h.expect(/Ждёт оплаты/.test(i2) && /Срок /i.test(i2), `i2: waiting, the due day (${i2})`);
  h.expect(!/напомнили/i.test(i2), `i2: never reminded — the due day alone (${i2})`);
  // #4278: reminded before the due day — the head says it too: «Срок … · напомнили …»
  {
    const raw = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
    const inv = raw.db.invoices.find((x) => x.id === "i2");
    raw.db.activities.push({ id: "a-e2e-4278", subjectType: "customer", subjectId: inv.customerId, kind: "sms", meta: { reminder: "1", invoiceId: "i2" }, at: new Date(Date.now() - 86_400_000).toISOString(), actorId: raw.db.me });
    await h.seed("octo.db.v5", raw);
    const reminded = await headOf("/invoice/i2");
    h.expect(/Срок .+ · напомнили /i.test(reminded), `i2 reminded before due: «Срок … · напомнили …» (${reminded})`);
  }
  const empty = (await tid("invoice-no-receipts").innerText()).replace(/\s+/g, " ");
  h.expect(/Оплат пока нет/.test(empty), `i2: no receipts yet (${empty})`);
  // DS: where a payment comes from is the main step right under the header, not a hint in the empty text
  // 390 (#4692): the bar's short «Принять $…» (154 wide)
  h.expect(/Принять/.test(await tid("invoice-take-payment").innerText()), "i2: «Принять оплату» is the main step");
  const i3 = await headOf("/invoice/i3");
  h.expect(/Оплачено/.test(i3) && (i3.match(/Оплачен/g) ?? []).length === 1, `i3: paid, said once (${i3})`);
  const note = (await tid("invoice-balance").innerText()).replace(/\s+/g, " ");
  h.expect(!/Остаток/.test(note), `i3: under a paid sum no «Остаток» (design review #4015 PR 4: ${note})`);

  // the same word in the list of invoices
  // lists B (#2992): the row says it under its sum — «Просрочен 9 дн» (status, icon + word), never a bare «Просрочено»
  await h.go("/invoice");
  const row = (await tid("invoice-row-i1").innerText()).replace(/\s+/g, " ");
  h.expect(/Просрочен 9 дн/.test(row) && !/Просрочено/.test(row), `the list of invoices: i1 is 9 days late (${row})`);
};
