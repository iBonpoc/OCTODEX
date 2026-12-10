/**
 * «Back» from a card leaves no trace of it (founder 05.11.2026): Clients → a client → back.
 * The list stays mounted under the card; it used to read the app's address, which still pointed at the card,
 * so it drew the card's header («‹ Clients», «Clients · Client») and kept it for a second after coming back.
 */
exports.run = async (h) => {
  const p = h.page;
  const trails = () => p.getByRole("toolbar", { name: "Где вы" });

  await h.go("/clients");
  const db = await h.db();
  const cust = db.customers[0];
  h.expect(await trails().count() === 0, "no trail on the Clients list");
  await p.getByText(cust.name, { exact: true }).first().click();
  // 1280: the tap opens the panel beside the list (spec 06 «Панель 1280»); «Открыть» — the card on its own screen
  if (h.layout.width >= 1280) await p.getByTestId("list-panel-open").locator("visible=true").click();
  await p.waitForURL(/\/client\//);
  await h.expectText(/Клиент/, "client card open");
  // DS: the phone has one «‹ Клиенты» and no trail; 820/1280 — the trail too. Since #4015 PR 3 «‹» goes by history: one «Назад: Клиенты»
  // on every width (from 820 the round «‹»; the trail's parent is «Перейти: Клиенты» then — one «Назад» on the screen)
  const phone = h.layout.width < 820;
  const ups = () => p.getByRole("button", { name: "Назад: Клиенты" }).locator("visible=true");
  h.expect((await ups().count()) === 1, `one «‹ Клиенты» while the card is open, the list under it has none (${await ups().count()})`);
  if (!phone) h.expect(await trails().count() === 1, `one trail while the card is open, the list under it has none (${await trails().count()})`);

  await ups().first().click();
  // 1280: back to the list with the same card open beside it (spec 06 «Панель 1280»)
  await p.waitForURL(/\/clients(\?open=[\w-]+)?$/);
  // right away, not after the slide ends
  h.expect(await trails().count() === 0, `no card header left on the list after back (${await trails().count()})`);
  h.expect(await p.getByRole("button", { name: "Назад: Клиенты" }).count() === 0, "no «‹ Clients» left on the list");
  await h.shot("clients-after-back");
};
