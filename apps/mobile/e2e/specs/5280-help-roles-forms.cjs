/**
 * e2e 5280 (PR 1–4; DS Б7, rule 33) — «?» says only what the role sees; the forms of the order path, the every-day and the settings screens, the cards and lists have a «?».
 * Technician: «Работы» — no profit, expenses or sums. Director: the full text. Each form: «?» opens a text, the form stays.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const openHelp = async () => {
    const q = p.getByRole("button", { name: /^Справка: / }).locator("visible=true").first();
    await q.waitFor({ timeout: 8000 });
    await q.click();
  };
  const closeHelp = () => pressEscUntilClosed(p, h.sheet());

  await h.go("/jobs");
  await openHelp();
  await h.sheet().getByText(/увидеть клиента, выезды и деньги/).waitFor({ timeout: 5000 });
  await closeHelp();

  const forms = [
    ["/lead/new", /^Запишите сюда человека/],
    ["/client/edit", /^Здесь вы записываете клиента/],
    ["/job/new", /^Здесь вы заводите работу/],
    ["/estimate/templates", /^Шаблон — это готовая смета/],
    ["/expense/new", /^Запишите покупку/],
  ];
  for (const [path, text] of forms) {
    await h.go(path);
    await openHelp();
    await h.sheet().getByText(text).waitFor({ timeout: 5000 });
    await h.shot(`help-${path.split("/")[1]}`);
    await closeHelp();
  }

  // PR 2: the every-day screens
  const check = async (path, text, shot) => {
    await h.go(path);
    await openHelp();
    await h.sheet().getByText(text).waitFor({ timeout: 5000 });
    await settle(p); // the sheet has come up — the picture shows the text
    await h.shot(shot);
    await closeHelp();
  };
  await check("/more", /^Здесь остальные разделы/, "help-more");
  await check("/tasks", /^Здесь дела, которые нужно не забыть/, "help-tasks");
  await check("/search", /^Здесь поиск клиентов/, "help-search");
  await check("/notifications", /^Здесь новости по клиентам/, "help-notifications");
  await check("/figures/leads?period=month", /^Здесь то, что стоит за цифрой/, "help-figures");
  await check("/help", /^Здесь можно написать нам/, "help-help");

  // PR 3: the settings screens (the profile keeps its own «?»)
  await check("/settings/profile", /^Здесь ваше имя/, "help-profile");
  await check("/settings/delete-account", /^Здесь можно навсегда удалить/, "help-delete-account");
  // the delete screen's name wraps on a phone: «?» stands after its words, not at the end of the line
  await h.go("/settings/delete-account");
  await settle(p);
  const gap = await p.evaluate(() => {
    const title = [...document.querySelectorAll('[data-testid="screen-title"]')].find((n) => n.offsetParent && n.textContent.includes("Удалить"));
    const range = document.createRange();
    // the drawn words, not the empty line that holds the height
    const walk = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    let words = walk.nextNode();
    while (words && !words.textContent.trim()) words = walk.nextNode();
    range.selectNodeContents(words);
    const right = Math.max(...[...range.getClientRects()].map((r) => r.right));
    // the «?» of this very header: the nearest block around the title that has one (a screen under this one stays in the DOM)
    let head = title;
    while (head && !head.querySelector('[aria-label^="Справка: "]')) head = head.parentElement;
    return head.querySelector('[aria-label^="Справка: "]').getBoundingClientRect().left - right;
  });
  if (!(gap >= 0 && gap <= 24)) throw new Error(`«?» is ${gap}px from the words of a wrapped title`);
  await check("/company/checklists", /^Чек-лист — это список/, "help-checklists");
  await check("/company/checklist/new", /^Это один шаблон чек-листа/, "help-checklist");
  await check("/company/intake", /^Здесь приём заявок/, "help-intake");
  await check("/company/leads", /^Здесь решают, кому достаются/, "help-leads-who");
  await check("/company/schedule", /^Здесь часы работы компании/, "help-schedule");
  await check("/company/modules", /^Модуль — это дополнение/, "help-modules");
  await check("/company/modules/gutters", /^Здесь один модуль/, "help-module");
  // PR 5: the step «Сметы и оплата» took its «?» from the registry
  await check("/company/documents", /^Здесь настраивают новые сметы/, "help-documents");
  await check("/team", /^Здесь люди вашей компании/, "help-team");
  await check("/money", /^Здесь записанные траты/, "help-money");
  await check("/estimate/signature", /^Это ваша подпись от имени компании/, "help-signature");

  // PR 4: cards and lists (the credit note — one waiting for a choice, put into the demo's data)
  await check("/catalog/cat-bracket", /^Здесь одна позиция каталога/, "help-catalog-item");
  await check("/client/files/c1", /^Здесь фото с выездов этого клиента/, "help-client-files");
  await check("/client/import", /^Здесь переносят клиентов/, "help-client-import");
  await check("/client/imports", /^Здесь прошлые загрузки/, "help-client-imports");
  await check("/suppliers/sup-hd", /^Здесь один поставщик/, "help-supplier");
  await check("/reports/owed", /^Здесь один отчёт/, "help-report");
  const KEY = "octo.db.v5";
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.creditNotes = [{ id: "cn-5280", number: "CN-0080", customerId: "c1", jobId: "j1", amountCents: 5000, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: new Date().toISOString() }];
  await h.seed(KEY, raw);
  await check("/credit-note/cn-5280", /^Здесь деньги, которые после уменьшения заказа/, "help-credit-note");
  // Gutters puts its own «?»
  await check("/module/gutters/start?customer=none", /^Здесь выбирают адрес для замера gutter/, "help-gutters-start");
  await check("/module/gutters/settings-more", /^Здесь один раздел настроек Gutters/, "help-gutters-settings-page");

  await h.seed("octo.role.v1", "tech");
  await h.go("/jobs");
  await openHelp();
  await h.sheet().getByText(/^Здесь ваши работы/).waitFor({ timeout: 5000 });
  const words = await h.sheet().innerText();
  h.expect(!/прибыл|расход|сумм/i.test(words), `tech: «?» of «Работы» promises nothing hidden (${words})`);
  await h.shot("help-jobs-tech");
  await check("/search", /^Здесь поиск по вашим клиентам/, "help-search-tech");
  await check("/notifications", /^Этот список пока только для офиса/, "help-notifications-tech");
  await check("/settings/delete-account", /^Здесь можно навсегда удалить/, "help-delete-account-tech");
};
