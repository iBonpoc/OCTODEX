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
  // groups inside the screen: «?» right after the title of the group (DS Б7), the words say by what rule a record gets in
  const groups = [
    ["/leads", "Нужно действие", /ход за вами/],
    ["/leads", "В работе", /теперь ход за клиентом/],
    ["/today", "Требует действия", /Что ждёт вашего решения/],
    ["/today", "Сегодня у бригад", /Выезды на сегодня по бригадам/],
  ];
  for (const [path, title, words] of groups) {
    await h.go(path);
    await help(title).waitFor({ timeout: 8000 });
    await help(title).click();
    await h.sheet().getByText(words).waitFor({ timeout: 5000 });
    await p.keyboard.press("Escape");
  }
  // the technician: «Визиты» has its «?»; the way to the company's settings is not given to a role that may not open it, «Календарь» is
  await h.seed("octo.role.v1", "tech");
  await h.go("/visits");
  await help("").waitFor({ timeout: 8000 });
  await help("").click();
  await h.sheet().getByText(/Ваш день: ближайший выезд/).waitFor({ timeout: 5000 });
  await p.keyboard.press("Escape");
  await h.go("/visits");
  await help("Ещё сегодня").waitFor({ timeout: 8000 });
  await help("Ещё сегодня").click();
  await h.sheet().getByText(/Остальные выезды на сегодня по порядку/).waitFor({ timeout: 5000 });
  await h.shot("help-tabs");
};
