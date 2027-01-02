// Сценарии раздела menus: «?», «＋», «⋯», меню/списки действий, окна-вопросы.
const ROOT = require("node:path").resolve(__dirname, "../../../..");
const E2E = ROOT + "/apps/mobile/e2e";
const list = [];
const add = (name, title, kind, keys, run, more = {}) => list.push({ name: `menus-${name}`, title, kind, keys: [].concat(keys), ...(run ? { run } : {}), ...more });
const skip = (name, title, kind, keys, why) => list.push({ name: `menus-${name}`, title, kind, keys: [].concat(keys), skip: why });
const vis = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
const press = async (h, id) => { await vis(h, id).waitFor({ timeout: 8000 }); const b = vis(h, id); const inner = b.getByRole("button"); await ((await inner.count()) ? inner.first() : b).click(); await h.page.waitForTimeout(500); };
const pressName = async (h, name) => { await h.page.getByRole("button", { name }).locator("visible=true").first().click(); await h.page.waitForTimeout(500); };

// ---------- «?» ----------
const help = (name, title, keys, route, label, pre, more) =>
  add(`help-${name}`, `${title} · «?»`, "help", keys, async (h) => {
    if (pre) await pre(h);
    if (route) await h.go(route);
    await pressName(h, label || /^Справка: /);
  }, more);

help("today", "Главная", "app/(tabs)/today.tsx:114", "/today", "Справка: Главная");
help("today-attention", "Главная · блок «Требует действия»", "app/(tabs)/today.tsx:115", "/today", "Справка: Требует действия");
help("today-crews", "Главная · блок «Сегодня у бригад»", "app/(tabs)/today.tsx:116", "/today", "Справка: Сегодня у бригад");
help("leads", "Лиды", "app/(tabs)/leads.tsx:74", "/leads", "Справка: Лиды");
help("leads-action", "Лиды · группа «Нужно действие»", "app/(tabs)/leads.tsx:76", "/leads", "Справка: Нужно действие");
help("leads-work", "Лиды · группа «В работе»", "app/(tabs)/leads.tsx:77", "/leads", "Справка: В работе");
help("clients", "Клиенты", "app/(tabs)/clients.tsx:44", "/clients");
help("visits", "Выезды (мастер)", "app/(tabs)/visits.tsx:44", "/visits");
help("visits-rest", "Выезды · «Ещё сегодня»", "app/(tabs)/visits.tsx:45", "/visits", "Справка: Ещё сегодня");
help("plan", "Расписание", "app/(tabs)/plan.tsx:42", "/plan");
help("triage", "Требует действия", "app/(tabs)/triage.tsx:34", "/triage");
help("messages", "Сообщения", "features/comms/MessagesScreen.tsx:18", "/messages");
help("calls", "Сообщения · Звонки", "features/comms/CommsScreen.tsx:34", "/messages?view=calls");
const seedSms = async (h) => {
  await h.go("/today");
  await h.page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("octo.db.v5"));
    s.db.activities.push({ id: "act-sms-shot", subjectType: "customer", subjectId: "c1", kind: "sms", direction: "out", body: "Здравствуйте, еду к вам.", at: new Date().toISOString(), by: s.db.me });
    localStorage.setItem("octo.db.v5", JSON.stringify(s));
  });
};
help("thread", "Переписка", "app/messages/[key].tsx:19", null, null, async (h) => {
  await seedSms(h);
  await h.go("/messages");
  await h.page.getByText("Sarah Mitchell").locator("visible=true").first().click();
  await h.page.waitForTimeout(800);
});
help("invoices", "Деньги · Счета", "app/invoice/index.tsx:57", "/invoice");
help("estimates", "Деньги · Сметы", "app/estimates.tsx:25", "/estimates");
help("payments", "Деньги · Оплаты", "app/payments/index.tsx:43", "/payments");
help("tasks", "Задачи", "app/tasks.tsx:38", "/tasks");
help("jobs", "Работы", "app/jobs.tsx:44", "/jobs");
help("lead", "Карточка лида", "features/lead/LeadCard.tsx:110", "/lead/l1");
help("client", "Карточка клиента", "features/client/ClientCard.tsx:79", "/client/c1");
help("job", "Карточка работы", "app/job/[id].tsx:118", "/job/j1");
help("visit", "Карточка выезда", "app/visit/[id].tsx:98", "/visit/v1");
help("estimate", "Карточка сметы", "features/EstimateCard.tsx:282", "/estimate/e6");
help("invoice", "Карточка счёта", ["features/invoice/InvoiceCard.tsx:83", "app/invoice/[id].tsx:21"], "/invoice/i1");
help("receipt", "Чек", "app/receipt/[id].tsx:40", "/receipt/pay3");
help("po", "Заказ поставщику", "app/purchase-order/[id].tsx:76", "/purchase-order/po-demo-1");
help("expense", "Расход", ["app/expense/[id].tsx:39", "app/expense/[id].tsx:63"], "/expense/x1");
help("property", "Объект (адрес)", "app/property/[id].tsx:60", "/property/p1");
help("more", "Ещё", "app/(tabs)/more.tsx:36", "/more");
help("search", "Поиск", "app/search.tsx:43", "/search");
help("notifications", "Уведомления", "app/notifications.tsx:17", "/notifications");
help("figures", "Суммы (расшифровка)", "app/figures/[metric].tsx:31", "/figures/owed");
help("support", "Помощь и поддержка", "app/help.tsx:22", "/help");
help("delete-account", "Удаление аккаунта", "app/settings/delete-account.tsx:29", "/settings/delete-account");
help("trash", "Корзина", "app/settings/trash.tsx:33", "/settings/trash");
help("profile", "Профиль и настройки", "app/settings/profile.tsx:33", "/settings/profile");
help("checklists", "Компания · Чек-листы", "app/company/checklists.tsx:28", "/company/checklists");
help("checklist", "Компания · Чек-лист", "app/company/checklist/[id].tsx:56", "/company/checklist/new");
help("intake", "Компания · Приём заявок", "app/company/intake.tsx:38", "/company/intake");
help("leads-who", "Компания · Кому лиды", "app/company/leads.tsx:26", "/company/leads");
help("thumbtack", "Компания · Thumbtack", "features/ThumbtackScreen.tsx:52", "/company/intake/thumbtack");
help("schedule", "Компания · Рабочие часы", "app/company/schedule.tsx:35", "/company/schedule");
help("modules", "Компания · Модули", "app/company/modules.tsx:20", "/company/modules");
help("module", "Компания · Модуль Gutters", "app/company/modules/[key].tsx:28", "/company/modules/gutters");
help("company", "Компания", "app/company/index.tsx:18", "/company");
skip("help-company-payments", "Компания · Онлайн-оплата · «?»", "help", "app/company/payments.tsx:27", "«?» стоит только на облачном экране (Stripe на сервере); в демо вместо него заглушка «работает в облачном аккаунте», нужна настоящая база");
help("company-documents", "Компания · Сметы и оплата", "app/company/[section].tsx:85", "/company/documents");
add("help-co-estimates", "Компания · Сметы и оплата · блок «Новые сметы» · «?» (с наценкой)", "help", "app/company/[section].tsx:331", async (h) => { await h.go("/company/documents"); await press(h, "co-markup-help"); });
add("help-co-estimates-nocost", "Компания · Сметы и оплата · блок «Новые сметы» без себестоимости · «?»", "help", "app/company/[section].tsx:333", async (h) => { await h.go("/company/documents"); await h.page.goto(h.base + "/favicon.ico"); await h.page.evaluate(() => { const s = JSON.parse(localStorage.getItem("octo.db.v5")); s.db.costsVisible = false; localStorage.setItem("octo.db.v5", JSON.stringify(s)); }); await h.go("/company/documents"); await press(h, "co-estimate-help"); });
add("help-co-payment", "Компания · Сметы и оплата · блок «Оплата от клиентов» · «?»", "help", "app/company/[section].tsx:403", async (h) => { await h.go("/company/documents"); await press(h, "co-payment-help"); });
add("help-co-payways", "Компания · Сметы и оплата · способы оплаты · «?»", "help", "features/payments/PayWaysEditor.tsx:88", async (h) => { await h.go("/company/documents"); await press(h, "pw-help"); });
help("catalog", "Каталог", "app/catalog/index.tsx:29", "/catalog");
help("catalog-item", "Позиция каталога", "app/catalog/[id].tsx:60", "/catalog/cat-haul");
add("help-catalog-markup", "Позиция каталога · «?» у наценки · «?»", "help", "app/catalog/[id].tsx:313", async (h) => { await h.go("/catalog/cat-bracket"); await press(h, "catalog-markup-help"); });
help("client-files", "Файлы клиента", "app/client/files/[id].tsx:19", "/client/files/c1");
help("client-import", "Импорт клиентов", "app/client/import.tsx:96", "/client/import");
help("client-imports", "Импорты клиентов", "app/client/imports.tsx:28", "/client/imports");
help("supplier", "Поставщик", "app/suppliers/[id].tsx:40", "/suppliers/sup-hd");
help("report", "Отчёт", "app/reports/[id].tsx:29", "/reports/owed");
help("reports", "Отчёты", "app/reports/index.tsx:17", "/reports");
help("credit-note", "Кредит-нота", "app/credit-note/[id].tsx:38", "/credit-note/cn-demo-1");
help("lead-new", "Новый лид", "app/lead/new.tsx:39", "/lead/new");
help("client-edit", "Новый клиент", "app/client/edit.tsx:61", "/client/edit");
help("job-new", "Новая работа", "app/job/new.tsx:43", "/job/new");
help("job-schedule", "Расписание работы", "app/job/schedule.tsx:29", "/job/schedule?jobId=j1");
help("job-materials", "Материалы работы", "app/job/plan.tsx:30", "/job/plan?jobId=j1");
help("estimate-templates", "Шаблоны смет", "app/estimate/templates.tsx:34", "/estimate/templates");
help("estimate-signature", "Подпись компании", "app/estimate/signature.tsx:23", "/estimate/signature");
help("change-order", "Изменение заказа", "app/change-order/[id].tsx:61", "/change-order/co-demo-1");
help("expense-new", "Новый расход", "app/expense/new.tsx:30", "/expense/new");
help("team", "Команда", "app/team.tsx:39", "/team");
help("money", "Деньги (отчёт)", "app/money.tsx:37", "/money");
help("purchase-orders", "Закупки", "app/purchase-orders/index.tsx:47", "/purchase-orders");
help("suppliers", "Закупки · Поставщики", "app/purchase-orders/index.tsx:123", "/suppliers");

add("help-auth-company-markup", "Новая компания · наценка · «?»", "help", "app/auth/company.tsx:62", async (h) => { await h.go("/auth/company"); await press(h, "company-markup-help"); });

// ---------- «＋» ----------
const plus = (name, title, keys, route, id, pre, more) =>
  add(`plus-${name}`, `${title} · «＋»`, "plus", keys, async (h) => {
    if (pre) await pre(h);
    await h.go(route);
    await press(h, id);
  }, more);
plus("today", "Главная", ["app/(tabs)/today.tsx:303", "ui/templates/parts.tsx:28"], "/today", "today-create");
plus("leads", "Лиды", "app/(tabs)/leads.tsx:236", "/leads", "leads-create");
plus("clients", "Клиенты", "app/(tabs)/clients.tsx:169", "/clients", "clients-create");
plus("visits", "Выезды (мастер)", "app/(tabs)/visits.tsx:143", "/visits", "visits-create");
plus("plan", "Расписание", "app/(tabs)/plan.tsx:138", "/plan", "plan-create");
plus("triage", "Требует действия", "app/(tabs)/triage.tsx:152", "/triage", "fab-header");
plus("messages", "Сообщения", "features/comms/MessagesScreen.tsx:24", "/messages", "fab-header");
plus("calls", "Сообщения · Звонки", "features/comms/CommsScreen.tsx:48", "/messages?view=calls", "fab-header");
plus("invoices", "Деньги · Счета", "app/invoice/index.tsx:185", "/invoice", "invoice-list-create");
plus("estimates", "Деньги · Сметы", "app/estimates.tsx:64", "/estimates", "est-list-create");
plus("payments", "Деньги · Оплаты", "app/payments/index.tsx:105", "/payments", "payments-list-create");
plus("tasks", "Задачи", "app/tasks.tsx:94", "/tasks", "tasks-create");
plus("lead", "Карточка лида", "features/lead/LeadCard.tsx:631", "/lead/l1", "lead-screen-create");
plus("client", "Карточка клиента", "features/client/ClientCard.tsx:454", "/client/c1", "client-screen-create");
plus("job", "Карточка работы", "app/job/[id].tsx:961", "/job/j1", "job-screen-create");
plus("visit", "Карточка выезда (мастер)", "app/visit/[id].tsx:577", "/visit/v1", "visit-screen-create", null, { init: { role: "tech" } });

// ---------- «⋯» карточек записей ----------
const dots = (name, title, keys, route, id, pre, more) =>
  add(`more-${name}`, `${title} · «⋯»`, "menu", keys, async (h) => {
    if (pre) await pre(h);
    await h.go(route);
    await press(h, id);
  }, more);
dots("lead", "Карточка лида", "features/lead/LeadCard.tsx:629", "/lead/l1", "lead-screen-more");
dots("client", "Карточка клиента", "features/client/ClientCard.tsx:456", "/client/c1", "client-screen-more");
dots("job", "Карточка работы", "app/job/[id].tsx:959", "/job/j1", "job-screen-more");
dots("visit", "Карточка выезда", "app/visit/[id].tsx:575", "/visit/v1", "visit-screen-more");
dots("estimate", "Карточка сметы", ["features/EstimateCard.tsx:237", "features/EstimateCard.tsx:722"], "/estimate/e6", "estimate-screen-more");
dots("invoice", "Карточка счёта", "features/invoice/InvoiceCard.tsx:558", "/invoice/i1", "invoice-screen-more");
dots("receipt", "Чек", "app/receipt/[id].tsx:122", "/receipt/pay3", "rcpt-more");
dots("po", "Заказ поставщику", "app/purchase-order/[id].tsx:675", "/purchase-order/po-demo-1", "po-more");
dots("expense", "Расход", "app/expense/[id].tsx:118", "/expense/x1", "expense-screen-more");
dots("property", "Объект (адрес)", "app/property/[id].tsx:281", "/property/p1", "property-screen-more");



// ---------- меню и списки действий (B) ----------
const line = require(E2E + "/estimateLine.cjs");
const { useFontScale } = require(E2E + "/fontScale.cjs");
const wait = (h, ms = 600) => h.page.waitForTimeout(ms);
const editDb = async (h, fn) => { await h.page.goto(h.base + "/favicon.ico"); await h.page.evaluate((src) => { const s = JSON.parse(localStorage.getItem("octo.db.v5")); eval(`(${src})`)(s.db); localStorage.setItem("octo.db.v5", JSON.stringify(s)); }, fn.toString()); };
const click = async (h, id) => { await vis(h, id).click(); await wait(h); };
const newEstimate = async (h) => {
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await line.ready(h);
  await line.addCustom(h, "Alpha work", 100);
};

add("triage-later", "Требует действия · «Позже» (отложить до)", "menu", "app/(tabs)/triage.tsx:219", async (h) => {
  await h.go("/triage");
  await h.page.getByRole("button", { name: "Позже", exact: true }).first().click(); await wait(h);
});
add("client-add", "Карточка клиента · «⌄» → «＋ Добавить»", "menu", "features/client/ClientSections.tsx:901", async (h) => {
  await h.go("/client/c1");
  await click(h, "client-header-toggle");
  await click(h, "client-add-contact");
});
add("fold-add", "Карточка работы · «⌄» → «＋ Добавить»", "menu", "features/objectFold/ObjectFold.tsx:88", async (h) => {
  await h.go("/job/j1");
  await h.page.locator('[data-testid="job-head-toggle"], [data-testid="job-screen-head-toggle"]').locator("visible=true").first().click(); await wait(h);
  await h.page.getByText("Добавить", { exact: true }).locator("visible=true").last().click(); await wait(h);
});
add("est-add", "Редактор сметы · «＋ Добавить»", "menu", "features/estimate/EstimateBuilder.tsx:2183", async (h) => {
  await newEstimate(h);
  await click(h, "est-add");
});
add("line-long", "Редактор сметы · долгое нажатие на строку", "menu", "features/estimate/LineRow.tsx:408", async (h) => {
  await newEstimate(h);
  const id = (await h.page.locator('[data-testid^="est-line-"]').locator("visible=true").first().getAttribute("data-testid")).replace("est-line-", "");
  await line.menu(h, id);
});
add("line-open", "Редактор сметы · раскрытая строка, меню строки", "menu", "features/estimate/LineRow.tsx:561", async (h) => {
  await newEstimate(h);
  const id = (await h.page.locator('[data-testid^="est-line-"]').locator("visible=true").first().getAttribute("data-testid")).replace("est-line-", "");
  await h.page.getByTestId(`est-line-${id}`).locator("visible=true").first().click(); await wait(h);
  await line.menu(h, id);
});
add("option-menu", "Редактор сметы · меню варианта", "menu", "features/estimate/OptionsCard.tsx:168", async (h) => {
  await newEstimate(h);
  await line.addOption(h);
  await vis(h, "est-variants").waitFor({ timeout: 5000 });
  await h.page.locator('[data-testid^="est-var-more-"]').locator("visible=true").first().click(); await wait(h);
});
add("section-menu", "Редактор сметы · «⋯» раздела", "menu", "features/estimate/SectionHeader.tsx:112", async (h) => {
  await newEstimate(h);
  await line.addSection(h);
  const input = h.page.locator('[data-testid^="est-sec-name-"] input, [data-testid^="est-sec-name-"] textarea').first();
  await input.fill("Крыша"); await input.press("Enter"); await wait(h);
  await h.page.locator('[data-testid^="est-sec-menu-"]:not([data-testid="est-sec-menu-loose"])').locator("visible=true").first().getByRole("button").click(); await wait(h);
});
add("section-loose-menu", "Редактор сметы · «⋯» строк без раздела", "menu", "features/estimate/SectionHeader.tsx:159", async (h) => {
  await newEstimate(h);
  await line.addSection(h);
  const input = h.page.locator('[data-testid^="est-sec-name-"] input, [data-testid^="est-sec-name-"] textarea').first();
  await input.fill("Крыша"); await input.press("Enter"); await wait(h);
  await vis(h, "est-sec-menu-loose").getByRole("button").click(); await wait(h);
});
add("send-sheet", "Смета · «Отправить клиенту» (списки действий)", "sheet", ["features/estimate/send/SendSheet.tsx:260", "features/estimate/send/SendSheet.tsx:264"], async (h) => {
  await h.go("/estimate/e6");
  await h.page.locator('[data-testid="est-send"], [data-testid="est-bar-send"]').locator("visible=true").first().click();
  await vis(h, "send-look").waitFor({ timeout: 6000 });
});
add("note-visibility", "Карточка выезда · заметка «Видно»", "menu", "features/NotesBlock.tsx:97", async (h) => {
  await h.go("/visit/v1");
  await click(h, "note-visibility-button");
});
add("note-more", "Карточка работы · «⋯» заметки", "menu", "features/NotesBlock.tsx:131", async (h) => {
  await h.go("/visit/v1");
  const c = vis(h, "note-composer");
  await c.locator("textarea, input").first().fill("Клиент просит позвонить заранее");
  await click(h, "note-add");
  await h.page.locator('[data-testid^="note-more-"]').locator("visible=true").first().getByRole("button").first().click(); await wait(h);
});
const openWay = async (h) => {
  await h.go("/company/documents");
  await editDb(h, (db) => { db.company.payment = { invoiceDueDays: 15, zelle: "office@example.com", checkPayableTo: "GoRix Demo" }; });
  await h.go("/company/documents");
  await vis(h, "pw-list").waitFor({ timeout: 8000 });
  await h.page.locator('[data-testid^="pw-more-"]').locator("visible=true").first().click(); await wait(h);
};
add("payway-menu", "Компания · способ оплаты · «⋯»", "menu", "features/payments/PayWaysEditor.tsx:134", openWay);
add("payway-remove", "Компания · удалить способ оплаты (вопрос)", "confirm", "features/payments/PayWaysEditor.tsx:69", async (h) => {
  await openWay(h);
  await h.page.getByRole("menuitem", { name: "Удалить" }).click(); await wait(h);
});
add("photo-source", "Витрина · «Добавить фото» (источник снимка, окно телефона)", "sheet", "features/PhotoSourceSheet.tsx:17", async (h) => {
  await h.go("/settings/design-system/windows");
  await h.page.getByTestId("showcase-photo-source").or(h.page.getByRole("button", { name: /фото/i })).locator("visible=true").last().click(); await wait(h);
});
add("signed-copy", "Смета подписана · «Отправить клиенту копию»", "sheet", "features/SignedCopy.tsx:212", async (h) => {
  await h.go("/estimate/e6");
  await vis(h, "onsite-sign").waitFor({ timeout: 8000 });
  await h.sign("Linda Alvarez");
  await vis(h, "signed-copy-send").waitFor({ timeout: 8000 });
  await vis(h, "signed-copy-send").scrollIntoViewIfNeeded();
  await click(h, "signed-copy-send");
  await vis(h, "signed-copy-preview").waitFor({ timeout: 6000 });
});

// витрина «Окна выбора»
const show = async (h, id) => { await h.go("/settings/design-system/choice"); await vis(h, id).waitFor({ timeout: 8000 }); await vis(h, id).scrollIntoViewIfNeeded(); };
add("showcase-actions", "Витрина · список действий на странице", "state", "features/showcase/ChoiceLists.tsx:161", async (h) => { await show(h, "showcase-action-list"); }, { expect: '[data-testid="showcase-action-list"]', tall: false });
const showStatus = (id) => async (h) => { await show(h, `${id}`); await h.page.locator(`[data-testid="${id}"], [data-testid="${id}-badge"]`).locator("visible=true").first().click(); await wait(h); };
add("showcase-status", "Витрина · меню статуса лида", "menu", "features/showcase/ChoiceLists.tsx:183", showStatus("showcase-status-menu"));
add("showcase-status-offline", "Витрина · меню статуса без сети (пункт недоступен)", "menu", "features/showcase/ChoiceLists.tsx:196", showStatus("showcase-status-offline"));
skip("showcase-status-won", "Витрина · статус «Выигран» без меню", "menu", "features/showcase/ChoiceLists.tsx:204", "у этого StatusMenu items={[]}: меню не открывается по построению (только значок статуса, виден на снимках витрины)");
const showSheet = async (h) => { await show(h, "showcase-action-list-open"); await click(h, "showcase-action-list-open"); };
add("showcase-action-sheet", "Витрина · окно «Что дальше»: статус сметы", "sheet", "features/showcase/ChoiceLists.tsx:226", showSheet);
add("showcase-action-how", "Витрина · окно «Как клиент согласился»", "sheet", "features/showcase/ChoiceLists.tsx:220", async (h) => {
  await showSheet(h);
  await vis(h, "showcase-action-sheet").getByText("Клиент одобрил без подписи").click(); await wait(h);
});

// общие компоненты
add("row-long", "Карточка лида · долгое нажатие на задачу (меню строки)", "menu", "ui/groupedList.tsx:703", async (h) => {
  await h.go("/lead/l3");
  const row = vis(h, "lead-task-t1");
  await row.scrollIntoViewIfNeeded();
  await wait(h);
  const b = await row.boundingBox();
  await h.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await h.page.mouse.down();
  await h.page.getByRole("menu").first().waitFor({ timeout: 4000 });
  await h.page.mouse.up(); await wait(h);
});
skip("card-write", "Карточка-список · «Написать» (SMS / Почта)", "menu", "ui/listCard.tsx:479", "ни один экран и витрина не передают ListCard свойство quickContact: меню «Написать» из приложения не открыть");
add("phone-label", "Новый клиент · тип телефона", "selector", "ui/multiValueField.tsx:81", async (h) => {
  await h.go("/client/edit");
  await h.page.getByRole("button", { name: /^(Тип|Метка).*, / }).or(h.page.locator('[aria-haspopup="menu"]')).locator("visible=true").first().click(); await wait(h);
}, { expect: '[role="menu"]' });
add("status-lead", "Карточка лида · меню статуса в шапке", "menu", ["ui/objectHeader.tsx:91", "ui/statusMenu.tsx:120"], async (h) => {
  await h.go("/lead/l1");
  await h.page.getByRole("button", { name: /^Статус: / }).first().click(); await wait(h);
});
add("status-sheet", "Карточка лида · статус окном (крупный шрифт телефона)", "sheet", "ui/statusMenu.tsx:125", async (h) => {
  await useFontScale(h.page, 1.35);
  await h.go("/lead/l1");
  await h.page.getByRole("button", { name: /^Статус: / }).first().click(); await wait(h);
});
skip("button-menu", "Кнопка с круглым меню рядом (ButtonMenu)", "menu", "ui/pairs.tsx:183", "компонент ButtonMenu не используется ни одним экраном и не показан в витрине (features/showcase/registry.ts: «no screen uses it»)");
add("people-menu", "Витрина · «Кто» меню (маленькая команда)", "menu", "ui/peopleField.tsx:214", async (h) => {
  await show(h, "showcase-people-small");
  await h.page.getByTestId("showcase-people-small").locator("visible=true").first().getByRole("button").first().click(); await wait(h);
});
add("select-menu", "Позиция каталога · выбор «Тип»", "selector", "ui/selectField.tsx:214", async (h) => {
  await h.go("/catalog/cat-haul");
  await h.page.getByRole("button", { name: /^Тип/ }).locator("visible=true").first().click(); await wait(h);
}, { expect: '[role="menu"], [aria-modal="true"]' });
add("step-add", "Карточка работы «Вид: линия работы» · «＋ Добавить»", "menu", "ui/stepLine.tsx:187", async (h) => {
  await h.go("/job/j1");
  await press(h, "job-screen-more");
  await h.page.getByRole("menuitem", { name: /Вид: линия работы/ }).click(); await wait(h);
  await vis(h, "job-line-add").scrollIntoViewIfNeeded();
  await click(h, "job-line-add");
});
skip("crumbs-hidden", "Крошки · «Скрытые уровни»", "menu", "ui/surfaces.tsx:559", "крошки рисуются только при wide (≥820), а при wide collapseCrumbs показывает все уровни — скрытых уровней не бывает, меню не открыть");


// ---------- окна-вопросы (A) ----------
const ask = (name, title, keys, run, more = {}) => add(`ask-${name}`, `${title} (вопрос)`, "confirm", keys, run, more);
const gone = (h) => h.page.waitForTimeout(400);
const seen = (h, id) => h.page.getByTestId(id).locator("visible=true").first().waitFor({ timeout: 8000 });

ask("leads-delete", "Лиды · удалить больше 20", ["app/(tabs)/leads.tsx:210", "features/trash.ts:144"], async (h) => {
  await h.go("/leads");
  await editDb(h, (db) => {
    const l0 = db.leads.find((l) => !l.customerId);
    db.leads = [...Array.from({ length: 22 }, (_, i) => ({ ...l0, id: `sel-${i}`, number: undefined, name: `Web request ${i + 1}`, phone: `626555${1000 + i}`, customerId: undefined })), ...db.leads];
  });
  await h.go("/leads");
  await press(h, "leads-more");
  await click(h, "leads-more-select");
  await h.page.getByRole("button", { name: /^Выбрать вс/ }).or(h.page.getByText(/^Выбрать вс/)).locator("visible=true").first().click(); await wait(h);
  await click(h, "leads-select-delete");
});
ask("markup-apply", "Компания · применить наценку к материалам", "app/company/[section].tsx:140", async (h) => {
  await h.go("/company/documents");
  await editDb(h, (db) => {
    delete db.company.materialMarkupBps; db.costsVisible = true;
    db.catalog = [...db.catalog, { id: "cat-coil", kind: "material", name: "Coil stock", unit: "ft", priceCents: 1000, costCents: 1000, vendorTaxBps: 0, priceFromCost: true }];
  });
  await h.go("/company/documents");
  await vis(h, "co-markup").locator("input").first().fill("18");
  await h.page.getByRole("button", { name: "Сохранить", exact: true }).locator("visible=true").last().click(); await wait(h, 1000);
  await vis(h, "co-markup-apply").waitFor({ timeout: 8000 });
  await press(h, "co-markup-apply");
});
ask("module-disable", "Модуль Gutters · отключить", "app/company/modules/[key].tsx:48", async (h) => {
  await h.go("/company/modules/gutters");
  await require(E2E + "/gutters.cjs").enableGutters(h.page);
  await vis(h, "module-gutters-disable").waitFor({ timeout: 8000 });
  await press(h, "module-gutters-disable");
});
ask("job-unagreed", "Работа · завершить с несогласованным изменением заказа", "app/job/[id].tsx:293", async (h) => {
  await h.go("/job/j1");
  await editDb(h, (db) => {
    db.visits = db.visits.map((v) => (v.jobId === "j1" ? { ...v, step: "done", status: "done" } : v));
    db.jobs = db.jobs.map((j) => (j.id === "j1" ? { ...j, status: "in_progress" } : j));
    db.changeOrders = [...(db.changeOrders || []), { id: "co-shot", jobId: "j1", seq: 1, number: "CO-0002", lines: [{ id: "co-shot-l1", name: "Extra shelf", quantity: "1", unitPriceCents: 12000, taxable: false }], amountCents: 12000, taxCents: 0, status: "draft" }];
  });
  await h.go("/job/j1");
  const main = h.page.locator('[data-testid="job-next-complete"], [data-testid="job-next-close"]').locator("visible=true");
  if (await main.count()) await main.first().click();
  else { await press(h, "job-screen-more"); await click(h, "job-act-complete"); }
  await seen(h, "job-done-co-anyway");
});
ask("po-over", "Заказ поставщику · получили больше заказанного", "app/purchase-order/[id].tsx:434", async (h) => {
  await h.go("/purchase-order/po-demo-1");
  await press(h, "po-receive");
  await vis(h, "po-recv-0").locator("input").first().fill("999");
  await press(h, "po-recv-save");
  await seen(h, "po-recv-over-ok");
});
ask("client-archive", "Клиент · сделать неактивным (в архив)", "features/client/ClientCard.tsx:180", async (h) => {
  await h.go("/client/c3");
  await click(h, "client-header-status");
  await click(h, "client-header-status-archived");
  await seen(h, "client-archive-yes");
});
add("call-outcome", "Карточка лида · «Позвонить» → окно «Чем кончился?»", "sheet", ["features/comms/dial.ts:23", "features/comms/dial.ts:37", "features/comms/dial.ts:62"], async (h) => {
  await h.go("/lead/l1");
  await h.page.locator('[data-testid="lead-call"], [data-testid="lead-bar-call"]').or(h.page.getByRole("button", { name: /^Позвонить/ })).locator("visible=true").first().click(); await wait(h, 900);
});
ask("void-credit", "Счёт · аннулировать нельзя: сумма изменена изменением заказа", "features/invoice/VoidInvoice.tsx:59", async (h) => {
  await h.go("/invoice/i1");
  await editDb(h, (db) => {
    const inv = db.invoices.find((i) => i.id === "i1");
    const at = new Date().toISOString();
    db.creditNotes = [...(db.creditNotes || []), { id: "cn-shot", number: "CN-0009", customerId: inv.customerId, jobId: inv.jobId, changeOrderId: "co-x", amountCents: 1000, taxCents: 0, refundedCents: 0, refundSentCents: 0, payBack: false, appliedCents: 1000, autoCredit: true, status: "closed", createdAt: at }];
    db.creditApplications = [...(db.creditApplications || []), { id: "ca-shot", creditNoteId: "cn-shot", invoiceId: "i1", amountCents: 1000, createdAt: at }];
  });
  await h.go("/invoice/i1");
  await press(h, "invoice-screen-more");
  await click(h, "invoice-void-item");
});
ask("lead-refused", "Лид · «Тот же клиент», а клиента не обслуживаем", ["features/lead/LeadCard.tsx:658", "features/lead/useLeadMatch.tsx:31", "features/lead/useLeadMatch.tsx:75"], async (h) => {
  await h.go("/today");
  await editDb(h, (db) => {
    const c = db.customers.find((x) => x.id === "c2");
    db.customers = db.customers.map((x) => (x.id === "c2" ? { ...x, status: "do_not_service", statusReason: "Не платил за прошлую работу" } : x));
    db.leads = db.leads.map((l) => (l.id === "l1" ? { ...l, name: "Zed Unrelated", phone: c.phone, email: undefined, address: "77 Nowhere Rd", city: "Reno", state: "NV", zip: "89501", people: undefined, contacts: undefined, customerId: undefined } : l));
  });
  await h.go("/lead/l1");
  await h.page.getByText("Тот же клиент", { exact: true }).locator("visible=true").first().click(); await wait(h);
  await seen(h, "lead-refused-yes");
});

// витрина «Окна»
const showWin = async (h, id) => { await h.go("/settings/design-system/windows"); const b = vis(h, id); await b.waitFor({ timeout: 8000 }); await b.scrollIntoViewIfNeeded(); await b.getByRole("button").first().click(); await wait(h); };
ask("showcase-2", "Витрина · окно подтверждения из двух ответов", "features/showcase/Windows.tsx:113", (h) => showWin(h, "showcase-confirm"), { tall: false });
ask("showcase-3", "Витрина · окно подтверждения из трёх ответов", "features/showcase/Windows.tsx:122", (h) => showWin(h, "showcase-confirm3"), { tall: false });

// редактор сметы: сохранённая отправленная смета e6 и правки в телефоне
const DRAFTS_SRC = E2E + "/specs/523-estimate-edit-save.cjs";
const draftsKey = /const DRAFTS = "([^"]+)"/.exec(require("node:fs").readFileSync(DRAFTS_SRC, "utf8"))[1];
const titleInput = (h) => vis(h, "ue-title").locator("input, textarea").first();
const openE6 = async (h) => { await h.go("/estimate/new?id=e6"); await vis(h, "ue-title").waitFor({ timeout: 8000 }); };
const editE6 = async (h, text = "Carpet, railing — новая правка") => { await openE6(h); await titleInput(h).fill(text); await wait(h, 900); };
const seedDraft = async (h, patch) => {
  await h.go("/today");
  const e6 = await h.page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimates.find((e) => e.id === "e6"));
  if (patch) {
    const st = await h.page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    st.db.estimates = st.db.estimates.map((e) => (e.id === "e6" ? { ...e, ...patch } : e));
    await h.seed("octo.db.v5", st);
  }
  await h.seed(draftsKey, [{ ctx: "edit|e6", at: new Date().toISOString(), estimateId: "e6", customerId: e6.customerId, propertyId: e6.propertyId, title: "Правка в телефоне", doc: e6.doc, checkPrice: [], baseSavedAt: "" }]);
};
const signedPatch = { status: "approved", approval: { method: "onsite", signer: "Linda Alvarez", at: new Date().toISOString() } };
const fromOther = async (h, fn) => {
  const st = await h.page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  fn(st.db);
  await h.seedFromOtherWindow("octo.db.v5", st);
  await wait(h, 800);
};

ask("est-cancel", "Смета · «⋯ → Отменить»: отменить изменения", "features/estimate/EstimateBuilder.tsx:1421", async (h) => {
  await editE6(h);
  await line.editorMenu(h, "k1-cancel");
  await seen(h, "k1-cancel-ask");
});
ask("est-close", "Смета · «✕» с правками: сохранить изменения?", "features/estimate/EstimateBuilder.tsx:1493", async (h) => {
  await editE6(h);
  await click(h, "hdr-close");
  await seen(h, "k1-close-ask");
});
ask("est-kept-reset", "Смета · сбросить отложенные правки", "features/estimate/EstimateBuilder.tsx:1413", async (h) => {
  await seedDraft(h, signedPatch);
  await openE6(h);
  await seen(h, "k1-open-keep");
  await press(h, "k1-open-keep");
  await vis(h, "k1-kept-reset").waitFor({ timeout: 8000 });
  await press(h, "k1-kept-reset");
  await seen(h, "k1-kept-reset-ask");
});
ask("est-open-signed", "Смета · при открытии: «Смета уже подписана»", "features/estimate/EstimateBuilder.tsx:1881", async (h) => {
  await seedDraft(h, signedPatch);
  await openE6(h);
  await seen(h, "k1-open-signed");
});
ask("est-missing", "Смета · «Смета удалена»", "features/estimate/EstimateBuilder.tsx:1531", async (h) => {
  await seedDraft(h);
  const st = await h.page.goto(h.base + "/favicon.ico").then(() => h.page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5"))));
  st.db.estimates = st.db.estimates.filter((e) => e.id !== "e6");
  await h.seed("octo.db.v5", st);
  await h.go("/estimate/new?id=e6");
  await seen(h, "k1-missing-ask");
});
ask("est-signed-save", "Смета · «Готово», а клиент уже подписал", "features/estimate/EstimateBuilder.tsx:1526", async (h) => {
  await editE6(h);
  await fromOther(h, (db) => { db.estimates = db.estimates.map((e) => (e.id === "e6" ? { ...e, status: "approved", approval: { method: "onsite", signer: "Linda Alvarez", at: new Date().toISOString() } } : e)); });
  if (!(await h.page.getByTestId("k1-open-signed").locator("visible=true").count())) await click(h, "ue-save");
  await h.page.locator('[data-testid="k1-signed-ask"]').first().waitFor({ timeout: 8000 });
});
ask("est-await-save", "Смета · «Готово», а клиент уже подписал (ждёт подписи компании)", "features/estimate/EstimateBuilder.tsx:1559", async (h) => {
  await editE6(h);
  await fromOther(h, (db) => { db.estimates = db.estimates.map((e) => (e.id === "e6" ? { ...e, status: "awaiting_countersign", approval: { method: "link", signer: "Linda Alvarez", at: new Date().toISOString() } } : e)); });
  await click(h, "ue-save");
  await h.page.locator('[data-testid="k1-await-ask"]').first().waitFor({ timeout: 8000 });
});
ask("est-loss", "Смета · «Сохранить смету в минус?»", "features/estimate/EstimateBuilder.tsx:1586", async (h) => {
  await openE6(h);
  await line.press(h, "new");
  await h.page.locator('[data-testid^="est-name-"]').locator("visible=true").first().locator("textarea").fill("Install gutters");
  await h.page.locator('[data-testid^="est-price-"]').locator("visible=true").first().locator("input").fill("10");
  await h.page.locator('[data-testid^="est-cost-"]').locator("visible=true").first().locator("input").fill("5000");
  await line.fold(h);
  await click(h, "ue-save");
  await seen(h, "est-loss-ask");
});
const autoNew = async (h) => { await newEstimate(h); await wait(h, 2500); };
ask("est-drop-new", "Новая смета уже сохранена · «⋯ → Отменить»: удалить", "features/estimate/EstimateBuilder.tsx:1466", async (h) => {
  await autoNew(h);
  await line.editorMenu(h, "k1-cancel");
  await seen(h, "k1-cancel-ask");
});
ask("est-revert", "Черновик сметы · «⋯ → Вернуть как было при открытии»", "features/estimate/EstimateBuilder.tsx:1437", async (h) => {
  await h.go("/today");
  await editDb(h, (db) => { db.estimates = db.estimates.map((e) => (e.id === "e6" ? { ...e, status: "draft", sentAt: undefined } : e)); });
  await editE6(h);
  await wait(h, 2500);
  await line.editorMenu(h, "k1-cancel");
  await seen(h, "k1-cancel-ask");
});

// Gutters
const G = require(E2E + "/gutters.cjs");
const gOn = async (h) => {
  await h.go("/company/modules/gutters");
  await G.enableGutters(h.page);
  await h.page.waitForFunction(() => !!(JSON.parse(localStorage.getItem("octo.db.v5") || "null") || {}).db?.company?.modules?.gutters?.enabled, null, { timeout: 8000 });
};
const drawOpen = async (h) => {
  const { photoKit } = require(E2E + "/photoKit.cjs");
  await h.go("/module/gutters/draw");
  await photoKit(h).newCanvas();
};
const pencil = async (h) => {
  const cell = vis(h, "draw-tool-line").getByRole("button");
  if ((await cell.getAttribute("aria-pressed")) !== "true") await cell.click();
  await wait(h);
};
const stroke = async (h, fx = [0.08, 0.45]) => {
  await pencil(h);
  const b = await h.page.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await h.page.mouse.move(b.x + b.width * fx[0], y); await h.page.mouse.down();
  for (let i = 1; i <= 12; i++) await h.page.mouse.move(b.x + b.width * (fx[0] + ((fx[1] - fx[0]) * i) / 12), y);
  await h.page.mouse.up();
};
add("ask-gutters-win", "Замер (820) · «Закрыть» окна желоба с правками (вопрос)", "confirm", "modules/gutters/draw/DrawScreen.tsx:1510", async (h) => {
  await h.page.setViewportSize({ width: 820, height: 900 });
  await gOn(h);
  await drawOpen(h);
  await stroke(h);
  await G.skipLength(h.page);
  await wait(h, 800);
  if (!(await h.page.getByTestId("attr-panel").locator("visible=true").count())) {
    const b = await h.page.getByTestId("draw-surface").boundingBox();
    await h.page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.42);
  }
  await vis(h, "attr-panel").waitFor({ timeout: 5000 });
  await G.pickAttr(h.page, "attr-story", "2");
  await G.winClose(h.page);
  await seen(h, "attr-win-ask");
});
add("ask-gutters-new", "Замер (820) · «Закрыть» окна «Для новых желобов» с правками (вопрос)", "confirm", "modules/gutters/draw/DrawScreen.tsx:1656", async (h) => {
  await h.page.setViewportSize({ width: 820, height: 900 });
  await gOn(h);
  await drawOpen(h);
  await stroke(h);
  await G.skipLength(h.page);
  await wait(h, 800);
  // помощник openToolWindow не годится: его пауза считает по часам страницы, а они здесь стоят на полдне
  await wait(h, 700);
  const t = await vis(h, "draw-tool-line").boundingBox();
  await h.page.mouse.click(t.x + t.width / 2, t.y + t.height / 2);
  await vis(h, "fold-head").waitFor({ timeout: 4000 });
  await h.page.mouse.click(t.x + t.width / 2, t.y + t.height / 2);
  await vis(h, "draw-new-defaults").waitFor({ timeout: 5000 });
  await G.pickAttr(h.page, "attr-color", "brown");
  await G.winClose(h.page);
  await seen(h, "attr-win-ask");
});
add("ask-gutters-walls", "Замер · «Заменить» фото под обведёнными стенами (вопрос)", "confirm", "modules/gutters/draw/DrawScreen.tsx:2332", async (h) => {
  const { photoKit } = require(E2E + "/photoKit.cjs");
  const k = photoKit(h);
  await gOn(h);
  await h.go("/module/gutters/draw");
  await k.newCanvas();
  await k.pickShot();
  await k.stands();
  await k.trace([60, 440], [180, 440]);
  await k.enter("51");
  await k.stands();
  await wait(h, 800);
  await pencil(h);
  await k.trace([50, 90], [190, 90]);
  await h.page.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5")).db.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && !e.deletedAt), null, { timeout: 6000 });
  await k.stands();
  await k.otherPhoto();
  await seen(h, "plan-walls-ask");
}, { tall: false });
skip("ask-new-screen-103", "Gutters «Новый замер» · NewScreen.tsx:103–104", "confirm", ["modules/gutters/list/NewScreen.tsx:103", "modules/gutters/list/NewScreen.tsx:104"], "не окно-вопрос (ложное совпадение): ask здесь — локальная функция перехода между шагами «для кого → адрес», подтверждения нет; сами шторки шагов — в разделе окон");
skip("ask-overlay-close", "Sheet · закрытие окна (ui/overlays.tsx:836)", "confirm", "ui/overlays.tsx:836", "не окно-вопрос: ask() — локальная функция, зовущая onClose владельца шторки; своего окна не рисует (вопрос о несохранённом снят у конкретных окон)");


// ---------- «?» внутри окон и блоков ----------
const winHelp = (name, title, keys, open, more) => add(`help-win-${name}`, `${title} · «?»`, "help", keys, async (h) => { await open(h); await h.page.locator('[aria-modal="true"]').last().getByTestId("sheet-help").click(); await wait(h); }, more);
const put = async (h, fn) => { await h.go("/today"); await editDb(h, fn); };
winHelp("send", "Смета · «Отправить клиенту»", "features/estimate/send/SendSheet.tsx:177", async (h) => { await h.go("/estimate/e6"); await h.page.locator('[data-testid="est-send"]').locator("visible=true").first().click(); await wait(h); });
winHelp("pay", "Счёт · «Принять оплату»", "features/payments/PaySheet.tsx:224", async (h) => { await h.go("/invoice/i1"); await h.page.locator('[data-testid="invoice-take-payment"], [data-testid="invoice-act-pay"]').locator("visible=true").first().click(); await wait(h); });
winHelp("remind", "Счёт · «Напомнить»", "features/invoice/InvoiceCard.tsx:460", async (h) => { await h.go("/invoice/i1"); await require(E2E + "/invoiceMenu.cjs").invRemind(h.page); await wait(h); });
winHelp("progress", "Работа · счёт на часть суммы", "features/ContractStatement.tsx:288", async (h) => { await h.go("/job/j3"); await click(h, "job-screen-sections-money"); await click(h, "statement-progress"); });
winHelp("refund", "Чек · «Вернуть деньги»", "features/payments/RefundSheet.tsx:152", async (h) => { await h.go("/receipt/pay3"); await require(E2E + "/receiptMenu.cjs").rcptAct(h.page, "refund"); await wait(h); });
const openCredit = async (h) => {
  await put(h, (db) => { db.creditNotes = [{ id: "cn-5280", number: "CN-0080", customerId: "c1", jobId: "j1", amountCents: 5000, taxCents: 0, refundedCents: 0, appliedCents: 0, autoCredit: false, status: "open", createdAt: new Date().toISOString() }]; });
};
add("help-credit-note-open", "Кредит-нота (ждёт решения) · «?»", "help", "app/credit-note/[id].tsx:38", async (h) => { await openCredit(h); await h.go("/credit-note/cn-5280"); await pressName(h, /^Справка: /); });
winHelp("credit", "Кредит-нота · что делать с деньгами", "features/payments/CreditNoteSheet.tsx:174", async (h) => { await openCredit(h); await h.go("/credit-note/cn-5280"); await click(h, "cn-main"); });
winHelp("change", "Работа · изменение заказа", "features/changeOrder/ChangeOrderSheet.tsx:259", async (h) => { await h.go("/job/j1?co=1"); await vis(h, "chg-sheet").waitFor({ timeout: 8000 }); });
winHelp("advance", "Оплата без счёта · «Зачесть в счёт»", "features/payments/AdvanceSheet.tsx:69", async (h) => {
  await put(h, (db) => { db.advances = [{ id: "adv-5280", invoiceId: null, customerId: "c2", amountCents: 5000, method: "card", at: new Date().toISOString(), receiptNumber: "RCT-528", needsReview: true }]; });
  await h.go("/receipt/adv-5280");
  await click(h, "rcpt-apply");
});
winHelp("lead-request", "Лид · окно заявки", "features/lead/LeadParts.tsx:344", async (h) => {
  await h.go("/lead/l1");
  await h.page.getByText("Water heater is leaking", { exact: false }).locator("visible=true").first().click(); await wait(h);
});
add("help-est-deposit", "Сметы (1280) · «?» у депозита", "help", "features/EstimateCard.tsx:214", async (h) => {
  await h.page.setViewportSize({ width: 1280, height: 900 });
  await put(h, (db) => { const base = db.estimates.find((e) => e.id === "e6"); db.estimates.push({ ...base, id: "est-5280", number: "EST-5280", status: "approved", depositCents: 10000, depositPaidAt: undefined, token: "tok_5280_0123456789abcdefgh" }); });
  await h.go("/estimates?open=est-5280");
  await vis(h, "est-deposit-help").scrollIntoViewIfNeeded();
  await click(h, "est-deposit-help");
}, { tall: false });
add("help-est-own", "Редактор сметы · «?» «Только для вас»", "help", "features/estimate/TotalsBreakdown.tsx:89", async (h) => { await h.go("/estimate/new?id=e6"); await vis(h, "est-own-help").scrollIntoViewIfNeeded(); await click(h, "est-own-help"); });
add("help-est-variants", "Редактор сметы · «?» у вариантов", "help", "features/estimate/OptionsCard.tsx:121", async (h) => { await newEstimate(h); await line.addOption(h); await vis(h, "est-var-help").waitFor({ timeout: 5000 }); await click(h, "est-var-help"); });
add("help-est-changed", "Редактор сметы · «?» у строки «несохранённые правки»", "help", "features/estimate/EstimateBuilder.tsx:2236", async (h) => { await editE6(h); await vis(h, "k1-unsaved-help").waitFor({ timeout: 5000 }); await click(h, "k1-unsaved-help"); });

// ---------- Gutters: «?» и меню ----------
const demoOn = { moduleDemo: "on" };
const ghelp = (name, title, keys, route) => add(`help-gutters-${name}`, `Gutters · ${title} · «?»`, "help", keys, async (h) => { await gOn(h); await h.go(route); await pressName(h, /^Справка: /); }, demoOn);
ghelp("start", "Замер (выбор адреса)", "modules/gutters/list/StartScreen.tsx:36", "/module/gutters/start?customer=none");
ghelp("list", "Замеры", "modules/gutters/list/MeasurementsScreen.tsx:173", "/module/gutters/list");
ghelp("settings", "Настройки", "modules/gutters/settings/SettingsScreen.tsx:37", "/module/gutters/settings");
ghelp("settings-page", "Настройки · раздел", "modules/gutters/settings/useGutterSettings.tsx:271", "/module/gutters/settings-more");
add("help-gutters-waste", "Gutters · Настройки сметы · «?» «что заказывать» · «?»", "help", "modules/gutters/settings/EstimatePage.tsx:17", async (h) => { await gOn(h); await h.go("/module/gutters/settings-estimate"); await click(h, "gset-buy-help"); }, demoOn);
ghelp("prices", "Цены и прайс", "modules/gutters/prices/PricesScreen.tsx:246", "/module/gutters/prices");
ghelp("view-gone", "Замер не найден", "modules/gutters/view/ViewScreen.tsx:97", "/module/gutters/view?m=none");
const measurementId = (h) => h.page.evaluate(() => { const g = JSON.parse(localStorage.getItem("octo.db.v5")).db.moduleData.gutters; const runs = g.elements.filter((e) => e.kind === "run" && !e.deletedAt); const m = g.measurements.filter((x) => !x.deletedAt && runs.some((r) => r.measurementId === x.id)); return (m.find((x) => x.leadId || x.customerId) || m[0]).id; });
const openMeasurement = async (h, link) => { await gOn(h); await h.go("/module/gutters/list"); const id = await measurementId(h); if (link) { await h.page.goto(h.base + "/favicon.ico"); await h.page.evaluate((mid) => { const s = JSON.parse(localStorage.getItem("octo.db.v5")); const m = s.db.moduleData.gutters.measurements.find((x) => x.id === mid); m.leadId = "l1"; localStorage.setItem("octo.db.v5", JSON.stringify(s)); }, id); await h.go("/module/gutters/list"); } await h.go(`/module/gutters/view?m=${id}`); await vis(h, "view-more").waitFor({ timeout: 8000 }); };
add("help-gutters-view", "Gutters · карточка замера · «?»", "help", "modules/gutters/view/MeasurementObject.tsx:88", async (h) => { await openMeasurement(h); await pressName(h, /^Справка: /); }, demoOn);
add("gutters-object-more", "Gutters · карточка замера · «⋯»", "menu", "modules/gutters/view/MeasurementObject.tsx:88", async (h) => { await openMeasurement(h, true); await press(h, "view-more"); }, demoOn);
const panel = async (h) => {
  await h.page.setViewportSize({ width: 1280, height: 900 });
  await openMeasurement(h, true);
  const id = await measurementId(h);
  await h.go("/module/gutters/list");
  await click(h, `measurement-${id}`);
  await vis(h, "view-who").waitFor({ timeout: 8000 });
};
add("gutters-view-more", "Gutters · «Замеры» (1280), панель замера · «⋯»", "menu", "modules/gutters/view/CardHead.tsx:232", async (h) => { await panel(h); await press(h, "view-more"); }, demoOn);
add("gutters-view-who", "Gutters · «Замеры» (1280), панель замера · меню «чей замер»", "menu", "modules/gutters/view/CardHead.tsx:222", async (h) => { await panel(h); await vis(h, "view-who").getByRole("button").first().click(); await wait(h); }, demoOn);
add("gutters-list-more", "Gutters · «Замеры» · «⋯»", "menu", "modules/gutters/list/MeasurementsScreen.tsx:235", async (h) => { await gOn(h); await h.go("/module/gutters/list"); await press(h, "measurements-more"); }, demoOn);
add("gutters-quick-price", "Gutters · быстрая цена · «?»", "help", "features/QuickPriceSheet.tsx:94", async (h) => { await gOn(h); await h.go("/module/gutters/prices"); await h.page.locator('[data-testid^="gpr-found-"], [data-testid^="gpr-miss-"], [data-testid^="gpr-test-"]').locator("visible=true").first().click(); await wait(h); await h.page.locator('[aria-modal="true"]').last().getByTestId("sheet-help").click(); await wait(h); }, demoOn);
const gDraw = async (h) => { await gOn(h); await drawOpen(h); await stroke(h); };
add("gutters-draw-who", "Gutters · холст · «⋯»", "menu", "modules/gutters/draw/DrawScreen.tsx:3753", async (h) => { await gDraw(h); await G.skipLength(h.page); await wait(h, 800); await press(h, "draw-who"); });
add("gutters-unit", "Gutters · «Длина желоба» · выбор единиц", "menu", "modules/gutters/draw/LengthBody.tsx:75", async (h) => {
  await gDraw(h);
  await vis(h, "quick-length").waitFor({ timeout: 8000 }); await wait(h, 800);
  await h.page.getByRole("button", { name: /^Единиц/ }).locator("visible=true").first().click(); await wait(h);
});
add("help-gutters-attr", "Gutters · окно желоба · «?»", "help", ["modules/gutters/draw/AttrPanel.tsx:87", "modules/gutters/draw/DrawScreen.tsx:3606"], async (h) => {
  await gDraw(h); await G.skipLength(h.page); await wait(h, 800);
  const b = await h.page.getByTestId("draw-surface").boundingBox();
  await G.doubleTap(h.page, b.x + b.width * 0.27, b.y + b.height * 0.42);
  await vis(h, "attr-panel").waitFor({ timeout: 5000 });
  await h.page.locator('[aria-modal="true"]').last().getByRole("button", { name: /^Справка/ }).first().click(); await wait(h);
});
add("help-gutters-corner", "Gutters · окно угла · «?»", "help", "modules/gutters/draw/DrawScreen.tsx:3783", async (h) => {
  await gOn(h); await drawOpen(h); await pencil(h);
  const b = await h.page.getByTestId("draw-surface").boundingBox();
  const a = [b.x + b.width * 0.15, b.y + b.height * 0.35], c = [b.x + b.width * 0.7, b.y + b.height * 0.35], d = [c[0], b.y + b.height * 0.6];
  for (const [s, e] of [[a, c], [c, d]]) {
    await h.page.mouse.move(...s); await h.page.mouse.down();
    for (let i = 1; i <= 12; i++) await h.page.mouse.move(s[0] + ((e[0] - s[0]) * i) / 12, s[1] + ((e[1] - s[1]) * i) / 12);
    await h.page.mouse.up(); await G.skipLength(h.page); await wait(h, 900);
  }
  await G.doubleTap(h.page, ...c);
  await vis(h, "corner-cut").waitFor({ timeout: 5000 });
  await h.page.locator('[aria-modal="true"]').last().getByRole("button", { name: /^Справка/ }).first().click(); await wait(h);
});
skip("gutters-plan-source", "Gutters · «Обвести по фото»: откуда снимок", "sheet", "modules/gutters/draw/PlanSource.tsx:43", "только натив: hasCameraSource = Platform.OS !== \"web\" (planPick.ts:14), в вебе окно не открывается — сразу выбор файла");


ask("thumbtack-link", "Thumbtack · создать новую ссылку (сервер подставлен в браузере)", "features/ThumbtackScreen.tsx:197", async (h) => {
  const { cloud } = require(E2E + "/thumbtackServer.cjs");
  const p = h.page;
  await h.go("/today");
  const { server, signal, open } = await cloud(h);
  await open();
  await vis(h, "tt-link").waitFor({ timeout: 30000 });
  await signal("lead", 3600_000);
  if (server.events[0]) server.events[0].received_at = server.signals[0].at;
  await open();
  await vis(h, "tt-new").click(); await wait(h);
  if (await p.getByTestId(`tt-pick-${server.endpoints[0].id}`).count()) await vis(h, `tt-pick-${server.endpoints[0].id}`).click();
  await seen(h, "tt-new-ask");
});
// окно «Клиент подписал смету» — карточка отклонённого сохранения; сервер подставлен, как в e2e 5527
ask("signed-meanwhile", "Очередь дел · «Клиент подписал смету — до ваших правок» (сервер подставлен)", "features/signedMeanwhileModel.ts:71", async (h) => {
  const p = h.page;
  const src = require("node:fs").readFileSync(E2E + "/specs/5527-attention-two-refused.cjs", "utf8");
  const val = (n) => new RegExp(`const ${n} = "([^"]+)"`).exec(src)?.[1];
  const UID = val("UID"), CO = val("CO"), CU = val("CU"), AUTH = val("AUTH") || "sb-kgiaxygsjkyiquhjbxdg-auth-token";
  const PROPERTY = "e5527000-0000-4000-8000-000000000001", EST = "e5527000-0000-4000-8000-0000000000e1";
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
  const user = { id: UID, email: "sam@e2e.test", aud: "authenticated" };
  const session = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r", user };
  const doc = { options: [{ id: "o1", name: "Standard", lines: [{ id: "l1", name: "Gutter", qty: "1", unit: "ea", priceCents: 10000, taxable: false }] }], settings: { discount: null, tax: { enabled: false, ratePpm: 0 }, deposit: null } };
  const card = { id: "rej-signed", owner: { userId: UID, companyId: CO }, kind: "estimate.save", what: "estimate", href: `/estimate/${EST}`, at: new Date().toISOString(), reason: "estimate_signed_meanwhile", error: "estimate_signed_meanwhile", labelKey: "est.rej.editsNotSaved", estimateEdit: { title: "Gutter replacement", customerId: CU, propertyId: PROPERTY, doc } };
  await h.seed("octo.cloud.v1.rejected", [card]);
  await p.route("**/*.supabase.co/**", async (route) => {
    const u = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (u.pathname === "/auth/v1/token") return json(session);
    if (u.pathname.startsWith("/auth/v1/user")) return json(user);
    if (u.pathname === "/rest/v1/rpc/legal_status") return json({ ok: true });
    if (u.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    if (u.pathname === "/rest/v1/users") return json({ deleted_at: null, full_name: "Sam Carter", locale: "ru" });
    if (u.pathname === "/rest/v1/memberships")
      return /company_id=eq\./.test(u.search)
        ? json([{ user_id: UID, role: "owner", status: "active", users: { full_name: "Sam Carter", email: "sam@e2e.test", locale: "ru" } }])
        : json([{ company_id: CO, role: "owner", status: "active", created_at: "2026-11-01T00:00:00Z", companies: { name: "Sunset Gutters" } }]);
    if (u.pathname === "/rest/v1/companies") return json([{ id: CO, name: "Sunset Gutters", timezone: "America/Los_Angeles" }]);
    if (u.pathname === "/rest/v1/customers") return json([{ id: CU, company_id: CO, display_name: "Maria Lopez", status: "active", created_at: "2026-11-02T00:00:00Z" }]);
    return json([]);
  });
  await p.context().addInitScript(([k, v]) => { if (localStorage.getItem("e2e5527")) return; localStorage.setItem("e2e5527", "1"); localStorage.setItem(k, v); }, [AUTH, JSON.stringify(session)]);
  await h.go("/triage");
  await vis(h, "rejected-choose-rej-signed").waitFor({ timeout: 30000 });
  await press(h, "rejected-choose-rej-signed");
  await seen(h, "rej-choice");
});


add("help-leads-select", "Лиды · выбор нескольких · «?»", "help", "app/(tabs)/leads.tsx:75", async (h) => { await h.go("/leads"); await press(h, "leads-more"); await click(h, "leads-more-select"); await pressName(h, /^Справка: /); });
const anyMore = async (h) => { await h.page.getByRole("button", { name: /^Ещё действия/ }).locator("visible=true").first().click(); await wait(h); };
add("more-change-order", "Изменение заказа · «⋯»", "menu", "app/change-order/[id].tsx:207", async (h) => { await h.go("/change-order/co-demo-1"); await anyMore(h); });
add("more-credit-note", "Кредит-нота · «⋯»", "menu", "app/credit-note/[id].tsx:109", async (h) => { await h.go("/credit-note/cn-demo-1"); await anyMore(h); });

module.exports = list;
