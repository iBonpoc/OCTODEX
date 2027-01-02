/**
 * e2e 5703 — two fixes of the card walk (#5151 facts, docs/audit/cards/facts/client.md):
 * С1 ДАНО карточка клиента (сметы, объекта, поставщика, заказа) КОГДА «?» → ссылка на раздел из «Ещё» и «‹» ТОГДА назад к
 *    карточке, не в «Ещё».
 * С2 ДАНО раздел открыт из «Ещё» КОГДА «‹» ТОГДА в «Ещё», как раньше.
 * С3 ДАНО окно «Не обслуживать», ничего не введено КОГДА «✕» ТОГДА закрыто без вопроса; с набранной причиной — вопрос.
 * By testID (rule 19).
 */
const { sheetGone, waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const path = () => new URL(p.url()).pathname;
  const onPath = (want, what) => waited(p.waitForFunction((x) => location.pathname === x, want, { timeout: 8000 })).then(() => h.expect(path() === want, `${what} (${path()})`));
  const headBack = () => p.locator('[data-testid="hdr-back"], [data-testid="back-more"]').locator("visible=true").first().click();

  await h.go("/today");
  const db = await h.db();
  const est = db.estimates.find((e) => e.doc);
  // on 820+ a section opened from a card has no «‹» of its own (the side menu is there): the phone's case
  if (h.layout.width < 800) {
    for (const [card, section] of [["/client/c1", "/jobs"], [`/estimate/${est.id}`, "/jobs"], ["/property/p1", "/jobs"], ["/suppliers/sup-hd", "/catalog"], ["/purchase-order/po-demo-1", "/purchase-orders"]]) {
      await h.go(card);
      await p.getByRole("button", { name: /^Справка/ }).locator("visible=true").first().click();
      await h.sheet().getByRole("link").first().click();
      await onPath(section, `С1: «?» of ${card} opens ${section}`);
      await headBack();
      await onPath(card, `С1: «‹» from ${section} returns to ${card}`);
    }
    await h.go("/more");
    await p.getByTestId("more-screen").getByRole("button", { name: /^Работы/ }).first().click();
    await onPath("/jobs", "С2: «Работы» from «Ещё»");
    await headBack();
    await onPath("/more", "С2: «‹» to «Ещё»");
    // the «Деньги» tab is a tab, not a section opened from a card: no «‹» on it
    await h.go("/today");
    await p.getByRole("tab", { name: /^Деньги/ }).or(p.getByRole("button", { name: /^Деньги/ })).locator("visible=true").last().click();
    await waited(p.waitForFunction(() => /^\/(invoice|estimates|payments)$/.test(location.pathname), null, { timeout: 8000 }));
    h.expect((await p.locator('[data-testid="hdr-back"], [data-testid="back-more"]').locator("visible=true").count()) === 0, `«Деньги» has no «‹» (${path()})`);
  }

  // С3
  await h.go("/client/c1");
  const open = async () => {
    await p.getByRole("button", { name: /^Статус клиента/ }).locator("visible=true").first().click();
    await p.getByText("Не обслуживать", { exact: true }).locator("visible=true").last().click();
    await h.sheet().locator("textarea, input").first().waitFor({ timeout: 8000 });
  };
  const close = () => p.getByTestId("sheet-close").locator("visible=true").last().click();
  await open();
  await close();
  await sheetGone(p);
  h.expect((await p.getByTestId("unsaved-discard").locator("visible=true").count()) === 0, "С3: nothing typed — no question");
  await open();
  await h.sheet().locator("textarea, input").first().fill("Rude to the crew");
  await close();
  await tid("unsaved-discard").waitFor({ timeout: 8000 });
  await tid("unsaved-discard").click();
  await sheetGone(p);
  h.expect((await h.db()).customers.find((c) => c.id === "c1").status !== "do_not_service", "С3: «Не сохранять» — the status is as it was");
};
