/**
 * e2e 890 wave B — the «?» of the object cards (DS Б7): a lead, a client, an invoice, a property each have «?» right after the
 * title; it opens the words of the card and its way leads where it says (the director). Finds the «?» by its name («Справка: <title>»,
 * the title of an object is its name, so by the word «Справка»), the way by its words; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const help = () => p.getByRole("button", { name: /^Справка: / }).locator("visible=true").first();
  const cases = [
    ["/lead/l1", /Карточка обращения/, "Открыть настройку: кто ведёт лиды", "/company/leads"],
    ["/client/c1", /Всё о человеке или компании/, "Открыть «Лиды»", "/leads"],
    ["/invoice/i1", /Счёт клиенту/, "Открыть «Деньги»", "/money"],
    ["/property/p1", /Объект — адрес, где вы работаете/, "Открыть «Работы»", "/jobs"],
  ];
  for (const [path, words, way, to] of cases) {
    await h.go(path);
    await help().waitFor({ timeout: 8000 });
    await help().click();
    await h.sheet().getByText(words).waitFor({ timeout: 5000 });
    await h.sheet().getByText(way, { exact: true }).click();
    await p.waitForURL((u) => u.pathname === to, { timeout: 8000 });
    h.expect(new URL(p.url()).pathname === to, `${path}: the way «${way}» leads to ${to} (${p.url()})`);
  }
  await h.shot("help-objects");
};
