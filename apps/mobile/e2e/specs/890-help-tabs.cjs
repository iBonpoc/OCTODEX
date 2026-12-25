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
  // rule 3 / DS Б7: the mark is 18 to the eye, its zone is 44 — a point 20 px to the left, right and above its middle still hits it
  // #5029: after the pressable month «Декабрь ⌄» the zone stops half-way to it (the mark 18, half the gap 4: 13 from the middle)
  const zone = async (btn, what, left = 20) => {
    const bb = await btn.boundingBox();
    const hits = await p.evaluate(([x, y, l]) => [[-l, 0], [20, 0], [0, -20]].map(([dx, dy]) => !!document.elementFromPoint(x + dx, y + dy)?.closest('[aria-label^="Справка: "]')), [bb.x + bb.width / 2, bb.y + bb.height / 2, left]);
    h.expect(hits.every(Boolean), `${what}: the zone of «?» reaches ${left} px left, 20 right and up of its middle (${hits})`);
  };
  const cases = [
    ["/today", "Главная", /Это главный экран на сегодня/, "Открыть «Календарь»", "/plan"],
    ["/clients", "Клиенты", /кто подписал смету и кого вы добавили сами/, "Открыть «Лиды»", "/leads"],
    ["/leads", "Лиды", /человек, который обратился, но смету ещё не подписал/, "Настроить приём заявок", "/company/intake"],
    ["/plan", "", /кто и когда куда едет/, "Рабочие часы и окно прибытия", "/company/schedule"],
  ];
  for (const [path, title, words, way, to] of cases) {
    await h.go(path);
    await help(title).waitFor({ timeout: 8000 });
    await zone(help(title), title || "Календарь", path === "/plan" ? 12 : 20);
    await help(title).click();
    await h.sheet().getByText(words).waitFor({ timeout: 5000 });
    await h.sheet().getByText(way, { exact: true }).click();
    await p.waitForURL((u) => u.pathname === to, { timeout: 8000 });
    h.expect(new URL(p.url()).pathname === to, `${title}: the way «${way}» leads to ${to} (${p.url()})`);
  }
  // groups inside the screen: «?» right after the title of the group (DS Б7), the words say by what rule a record gets in
  const groups = [
    ["/leads", "Нужно действие", /сейчас должны ответить или напомнить вы/],
    ["/leads", "В работе", /теперь ждём их/],
    ["/today", "Требует действия", /дела, которые ждут вас/],
    ["/today", "Сегодня у бригад", /кто куда едет сегодня/],
  ];
  for (const [path, title, words] of groups) {
    await h.go(path);
    await help(title).waitFor({ timeout: 8000 });
    await zone(help(title), title);
    await help(title).click();
    await h.sheet().getByText(words).waitFor({ timeout: 5000 });
  }
  // the technician: «Визиты» has its «?»; the way to the company's settings is not given to a role that may not open it, «Календарь» is
  await h.seed("octo.role.v1", "tech");
  await h.go("/visits");
  await help("").waitFor({ timeout: 8000 });
  await help("").click();
  await h.sheet().getByText(/ваши выезды на сегодня, ближайший сверху/).waitFor({ timeout: 5000 });
  await h.go("/visits");
  await help("Ещё сегодня").waitFor({ timeout: 8000 });
  await help("Ещё сегодня").click();
  await h.sheet().getByText(/ваши следующие выезды на сегодня/).waitFor({ timeout: 5000 });
  // the object cards (wave B): a lead, a client, an invoice, a property — «?» after the name; the way leads where it says
  await h.seed("octo.role.v1", "director");
  const objects = [
    ["/lead/l1", /один человек, который обратился/, "Открыть настройку: кто ведёт лиды", "/company/leads"],
    ["/client/c1", /всё об одном клиенте/, "Открыть «Работы»", "/jobs"],
    ["/invoice/i1", /Это счёт клиенту/, "Открыть «Счета»", "/invoice"],
    ["/property/p1", /Это один адрес/, "Открыть «Работы»", "/jobs"],
    // wave C: estimate, job, visit and the lists of «Деньги»
    ["/estimate/e6", /ваше предложение клиенту/, "Открыть «Работы»", "/jobs"],
    ["/job/j1", /всё об одном заказе/, "Открыть «Календарь»", "/plan"],
    ["/visit/v1", /один приезд к клиенту/, "Открыть «Календарь»", "/plan"],
    ["/estimates", /все сметы компании/, "Открыть «Счета»", "/invoice"],
    ["/invoice", /все счета клиентам/, "Открыть «Оплаты»", "/payments"],
    ["/payments", /клиенты уже заплатили/, "Открыть «Счета»", "/invoice"],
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
