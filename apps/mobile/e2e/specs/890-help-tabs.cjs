/**
 * e2e 890 — the «?» of the tabs (#890 PR-3, DS Б7: where I am · what for · what to do · the way), the director, every view:
 * «Главная», «Клиенты», «Лиды», «Календарь» each have «?» right after the title; it opens the words of the screen (what it is, what to do)
 * and its way leads to the right place: «Календарь» / «Лиды» (related), «Настроить приём заявок» / «Рабочие часы…» → the exact section of the company's settings.
 * Finds the «?» by its name («Справка: <title>»), the way by its words; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  // the Calendar's big title is the month («Декабрь 2026»), so its «?» is found by the word «Справка» only
  const help = (name) => p.getByRole("button", name ? { name: `Справка: ${name}`, exact: true } : { name: /^Справка: / }).locator("visible=true").first();
  const cases = [
    ["/today", "Главная", /Ваш рабочий день: ближайший выезд/, "Открыть «Календарь»", "/plan"],
    ["/clients", "Клиенты", /Человек становится клиентом, когда подписал смету/, "Открыть «Лиды»", "/leads"],
    ["/leads", "Лиды", /«Нужно действие» — ход за вами/, "Настроить приём заявок", "/company/intake"],
    ["/plan", "", /расписание команды по дням и мастерам/, "Рабочие часы и окно прибытия", "/company/schedule"],
  ];
  for (const [path, title, words, way, to] of cases) {
    await h.go(path);
    await help(title).waitFor({ timeout: 8000 });
    await help(title).click();
    await h.sheet().getByText(words).waitFor({ timeout: 5000 });
    await h.sheet().getByText(way, { exact: true }).click();
    await p.waitForURL((u) => u.pathname === to, { timeout: 8000 });
    h.expect(new URL(p.url()).pathname === to, `${title}: the way «${way}» leads to ${to} (${p.url()})`);
  }
  // the technician: «Визиты» has its «?»; the way to the company's settings is not given to a role that may not open it, «Календарь» is
  await h.seed("octo.role.v1", "tech");
  await h.go("/visits");
  await help("").waitFor({ timeout: 8000 });
  await help("").click();
  await h.sheet().getByText(/Ваш день: ближайший выезд/).waitFor({ timeout: 5000 });
  // the object cards (wave B): a lead, a client, an invoice, a property — «?» after the name; the way leads where it says
  await h.seed("octo.role.v1", "director");
  const objects = [
    ["/lead/l1", /Обращение, из которого ещё не вышел клиент/, "Открыть настройку: кто ведёт лиды", "/company/leads"],
    ["/client/c1", /Всё о человеке или компании/, "Открыть «Работы»", "/jobs"],
    ["/invoice/i1", /Счёт клиенту/, "Открыть «Деньги»", "/money"],
    ["/property/p1", /Адрес, где вы работаете/, "Открыть «Работы»", "/jobs"],
    // wave C: estimate, job, visit and the lists of «Деньги»
    ["/estimate/e6", /Смета: что делаем/, "Открыть «Работы»", "/jobs"],
    ["/job/j1", /Работа — всё по одному заказу/, "Открыть «Календарь»", "/plan"],
    ["/visit/v1", /Выезд — один визит на объект/, "Открыть «Календарь»", "/plan"],
    ["/estimates", /Все сметы компании/, "Открыть «Счета»", "/invoice"],
    ["/invoice", /Счета по группам: «Просрочено»/, "Открыть «Оплаты»", "/payments"],
    ["/payments", /Принятые оплаты по времени/, "Открыть «Счета»", "/invoice"],
  ];
  for (const [path, words, way, to] of objects) {
    await h.go(path);
    await help("").waitFor({ timeout: 8000 });
    await help("").click();
    await h.sheet().getByText(words).waitFor({ timeout: 5000 });
    await h.sheet().getByText(way, { exact: true }).click();
    await p.waitForURL((u) => u.pathname === to, { timeout: 8000 });
    h.expect(new URL(p.url()).pathname === to, `${path}: the way «${way}» leads to ${to} (${p.url()})`);
  }
  await h.shot("help-tabs");
};
