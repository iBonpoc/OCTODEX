/** Состояния, тосты, плашки, селекторы: по снимку на вид и вариант (shoot.cjs states). */
const path = require("node:path");
const { enableGutters, skipLength, openProps, pickTool } = require(path.resolve(__dirname, "../../../../apps/mobile/e2e/gutters.cjs"));
const KEY = "octo.db.v5";

const vis = (h, id) => h.page.getByTestId(id).locator("visible=true").first();
const press = async (h, id) => { const l = vis(h, id); await l.waitFor(); const b = l.getByRole("button"); await ((await b.count()) ? b.first() : l).click(); await h.page.waitForTimeout(400); };
const inApp = async (h, to) => {
  await h.page.evaluate((x) => { history.pushState({}, "", x); dispatchEvent(new PopStateEvent("popstate")); }, to);
  await h.page.waitForTimeout(900);
};
/** демо, из которого убраны списки */
const emptied = async (h, keys, to) => {
  await h.go("/today");
  await h.page.waitForTimeout(600);
  const box = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), KEY);
  for (const k of keys) if (Array.isArray(box.db[k])) box.db[k] = [];
  await h.seed(KEY, box);
  await h.go(to);
  await h.page.waitForTimeout(500);
};
const search = async (h, list, q = "zzzz") => {
  await press(h, `${list}-search`);
  await vis(h, `${list}-search-field`).locator("input").first().fill(q);
  await h.page.waitForTimeout(500);
};
const ds = async (h, s) => { await h.go(`/settings/design-system/${s}`); await vis(h, `showcase-screen-${s}`).waitFor(); await h.page.waitForTimeout(600); };
const offline = async (h) => {
  await h.go("/settings");
  await h.page.getByRole("switch", { name: "Проверка: режим без сети" }).locator("visible=true").first().click();
  await h.page.waitForTimeout(400);
};
const dsToast = async (h, id) => { await ds(h, "notices"); await press(h, id); await h.page.waitForTimeout(500); };
const pickOpen = async (h, id) => { await ds(h, "selectors"); await press(h, `${id}-button`); };
const gutters = async (h) => {
  await h.go("/company/modules/gutters");
  await enableGutters(h.page);
  await h.page.waitForTimeout(500);
  await h.go("/module/gutters/draw");
  await vis(h, "draw-surface").waitFor();
};
const closeAsk = async (h) => {
  const p = h.page;
  await p.getByText("Новый чертёж", { exact: true }).first().waitFor({ timeout: 2500 }).then(async () => {
    await p.getByRole("switch").last().click(); await p.getByRole("button", { name: "Начать", exact: true }).last().click(); await p.waitForTimeout(700);
  }).catch(() => {});
};
const run1 = async (h) => {
  const p = h.page;
  await closeAsk(h);
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await pickTool(p, "line");
  await p.mouse.move(b.x + b.width * 0.15, y); await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * 0.15 + (b.width * 0.5 * i) / 12, y);
  await p.mouse.up();
};

const TECH = { lang: "ru", role: "tech", theme: "dark", devMode: true, moduleDemo: "off" };
const S = (name, title, run, extra = {}) => ({ name, title, kind: "state", keys: [], run, ...extra });
const T = (name, title, run, extra = {}) => ({ name, title, kind: "toast", keys: [], run, ...extra });
const B = (name, title, run, extra = {}) => ({ name, title, kind: "banner", keys: [], run, ...extra });
const L = (name, title, run, extra = {}) => ({ name, title, kind: "selector", keys: [], run, ...extra });
/** кусок длинной витрины: элемент к верху экрана повышенной высоты */
const part = (page, id, height = 1800) => async (h) => {
  await ds(h, page);
  await h.page.setViewportSize({ width: 390, height });
  await h.page.waitForTimeout(400);
  await h.page.getByTestId(id).first().evaluate((e) => e.scrollIntoView({ block: "start" }));
  await h.page.waitForTimeout(500);
};
const go = (p, ms = 600) => async (h) => { await h.go(p); await h.page.waitForTimeout(ms); };

module.exports = [
  // ── состояния: пусто / не найдено / загрузка / ошибка
  S("states-ds-notices", "Витрина «Уведомления» · все виды пусто, не найдено, ошибка загрузки, скелетон", (h) => ds(h, "notices")),
  S("states-skeleton-list", "Витрина · скелетон списка", part("notices", "showcase-skeleton", 900), { tall: false }),
  S("states-skeleton-overview", "Витрина · скелетон обзора", async (h) => { await part("notices", "showcase-skeleton", 900)(h); await h.page.getByTestId("showcase-skeleton-shape-overview").first().click(); await h.page.waitForTimeout(500); }, { tall: false }),
  S("states-skeleton-page", "Витрина · скелетон страницы", async (h) => { await part("notices", "showcase-skeleton", 900)(h); await h.page.getByTestId("showcase-skeleton-shape-page").first().click(); await h.page.waitForTimeout(500); }, { tall: false }),
  S("states-load-failed", "Витрина · «не найдено», «страницы нет», «не загрузилось»", part("notices", "showcase-state-notfound", 1100), { tall: false }),
  S("states-empty-estimates", "Сметы · список пуст (нет данных)", (h) => emptied(h, ["estimates"], "/estimates")),
  S("states-empty-jobs", "Работы · пусто", (h) => emptied(h, ["jobs", "visits"], "/jobs")),
  S("states-empty-leads", "Лиды · пусто", (h) => emptied(h, ["leads"], "/leads")),
  S("states-empty-triage", "Разбор · всё разобрано", (h) => emptied(h, ["leads", "visits", "jobs", "estimates", "invoices", "tasks"], "/triage")),
  S("states-empty-tasks", "Задачи · открытых нет", (h) => emptied(h, ["tasks"], "/tasks")),
  S("states-empty-notifications", "Уведомления · нет", (h) => emptied(h, ["notifications", "visits", "leads", "estimates", "invoices", "tasks", "jobs", "events"], "/notifications")),
  S("states-empty-plan", "Календарь · на сегодня ничего нет", (h) => emptied(h, ["visits", "events"], "/plan")),
  S("states-empty-purchase", "Закупки · открытых заказов нет", (h) => emptied(h, ["purchaseOrders"], "/purchase-orders")),
  S("states-empty-money", "Деньги · расходы пусто", (h) => emptied(h, ["expenses"], "/money")),
  S("states-report-notfound", "Отчёт · такого нет", go("/reports/rpt-cat-total")),
  S("states-empty-report-owed", "Отчёт «Кто должен» · долгов нет", (h) => emptied(h, ["invoices", "payments"], "/reports/owed")),
  S("states-empty-report-collected", "Отчёт «Собрано» · оплат нет", (h) => emptied(h, ["invoices", "payments"], "/reports/collected")),
  S("states-empty-report-sales", "Отчёт «Продажи» · за период пусто", (h) => emptied(h, ["invoices", "estimates", "leads"], "/reports/sales")),
  S("states-empty-calls", "Звонки · пока нет", (h) => emptied(h, ["activities", "messages"], "/calls")),
  S("states-empty-module-noscreen", "Модуль · такого экрана нет", go("/module/gutters/measurements"), { moduleDemo: "example-off" }),
  S("states-empty-measurements", "Gutters · замеров пока нет", go("/module/gutters/list")),
  S("states-empty-role", "Позиция каталога у мастера · раздел закрыт", go("/catalog/cat-haul"), { init: TECH }),
  S("states-empty-role-payments", "Счета у мастера · раздел закрыт", go("/invoice"), { init: TECH }),
  S("states-empty-role-visit", "Чужой выезд у мастера · раздел закрыт", go("/visit/v4"), { init: TECH }),
  T("toast-redirect", "Мастер на закрытом адресе · тост «Нет доступа» на главной", async (h) => { await h.go("/reports"); await vis(h, "toast").waitFor(); }, { init: TECH }),
  S("states-empty-cloud-only", "Онлайн-оплата · работает только в облаке", go("/company/payments")),
  S("states-empty-search", "Лиды · поиск ничего не нашёл", async (h) => { await h.go("/leads"); await search(h, "leads"); }),
  S("states-empty-search-filter", "Клиенты · в отборе ничего не нашлось", async (h) => { await h.go("/clients"); await h.page.getByTestId("clients-chips").locator("visible=true").first().getByRole("radio").nth(1).click(); await search(h, "clients"); }),
  S("states-empty-search-screen", "Поиск · ничего не нашлось", async (h) => { await h.go("/search"); await h.page.locator("input").first().fill("zzzz"); await h.page.waitForTimeout(700); }),
  S("states-search-start", "Поиск · до ввода", go("/search")),
  S("states-notfound-estimate", "Смета · не найдена", go("/estimate/zzz")),
  S("states-notfound-lead", "Лид · не найден", go("/lead/zzz")),
  S("states-empty-nothing-found", "Счёт · «Ничего не найдено»", go("/invoice/zzz")),
  S("states-page-notfound", "Страницы нет", go("/zzzz")),
  S("states-empty-card-sections", "Объект · раздел «Лиды» пуст", async (h) => { await emptied(h, ["jobs", "estimates", "invoices", "leads", "visits"], "/property/p1"); await h.page.getByText("Лиды", { exact: true }).locator("visible=true").first().click(); await h.page.waitForTimeout(600); }),
  S("states-empty-job-money", "Работа · «Деньги»: сметы нет, счетов нет", async (h) => { await emptied(h, ["invoices", "visits", "estimates"], "/job/j1"); await h.page.getByRole("tab", { name: /Деньги/ }).or(h.page.getByText("Деньги", { exact: true })).locator("visible=true").first().click(); await h.page.waitForTimeout(600); }),
  S("states-empty-job-files", "Работа · «Файлы»: фото нет", async (h) => { await h.go("/job/j3"); await h.page.getByText("Файлы", { exact: true }).locator("visible=true").first().click(); await h.page.waitForTimeout(600); }),
  S("states-empty-job-visits", "Работа · «Выезды»: выезда нет", async (h) => { await emptied(h, ["visits"], "/job/j1"); await h.page.getByText("Выезды", { exact: true }).locator("visible=true").first().click(); await h.page.waitForTimeout(600); }),
  S("states-empty-builder", "Конструктор сметы · позиций пока нет", async (h) => { await h.go("/estimate/new"); await h.page.getByText("Emily Park").last().click(); await h.page.waitForTimeout(1200); }),

  L("sel-estimate-client", "Новая смета · выбор клиента (PickerSheet)", go("/estimate/new", 900)),

  // ── загрузка, выключенная кнопка, поле
  S("states-ds-buttons", "Витрина «Кнопки» · выключенная, занятая (крутилка)", (h) => ds(h, "buttons")),
  S("states-ds-parts", "Витрина «Детали» · крутилка ожидания, плашки и статусы шаблонов", (h) => ds(h, "parts")),
  S("states-ds-fields", "Витрина «Поля» · ошибка, обязательное, выключенное", (h) => ds(h, "fields")),
  S("states-field-error", "Клиент · новый, «Сохранить» с пустым — ошибка в поле", async (h) => { await h.go("/client/edit"); await press(h, "client-save"); await h.page.waitForTimeout(500); }),
  S("states-field-focus", "Клиент · новый, поле в фокусе", async (h) => { await h.go("/client/edit"); await vis(h, "field-clientName").locator("input").first().click(); }, { tall: false }),
  { name: "states-keyboard", title: "Клавиатура", kind: "state", keys: [], skip: "своей цифровой клавиатуры у приложения нет; панель «‹ › Готово» (NumberBar) только при Platform.OS === ios, системную клавиатуру в вебе не снять" },
  { name: "states-pull-refresh", title: "Список · тянуть, чтобы обновить", kind: "state", keys: [], skip: "RefreshControl — нативный жест, в веб-сборке не рисуется" },

  // ── нет сети
  S("states-offline-home", "Главная · без сети (значок в шапке)", async (h) => { await offline(h); await inApp(h, "/today"); }),
  S("states-offline-more", "Ещё · «Без сети» в карточке профиля", async (h) => { await offline(h); await inApp(h, "/more"); }),
  S("states-offline-queue", "Задачи · без сети после изменения (очередь)", async (h) => {
    await offline(h); await inApp(h, "/tasks");
    await vis(h, "task-done-t1").click(); await h.page.waitForTimeout(6000);
    await inApp(h, "/more");
  }, { fixedWaits: true }),
  S("states-offline-gutters", "Холст Gutters · плашка «нет сети»", async (h) => { await offline(h); await inApp(h, "/module/gutters/draw"); await vis(h, "draw-surface").waitFor(); await run1(h); await skipLength(h.page); await vis(h, "draw-offline").waitFor({ timeout: 8000 }); }, { moduleDemo: "example-off", tall: false }),

  // ── тосты
  T("toast-plain", "Тост без «Вернуть»", (h) => dsToast(h, "showcase-note-toast")),
  T("toast-undo", "Тост с «Вернуть»", (h) => dsToast(h, "showcase-note-undo")),
  T("toast-act", "Тост со своим словом «Показать»", (h) => dsToast(h, "showcase-note-act")),
  T("toast-stack", "Три действия подряд — один тост", (h) => dsToast(h, "showcase-note-stack")),
  T("toast-bad", "Тост-отказ (ошибка)", (h) => dsToast(h, "showcase-note-refuse")),
  T("toast-late", "«Уже не вернуть»", async (h) => {
    await dsToast(h, "showcase-note-late");
    for (let i = 0; i < 20 && (await vis(h, "toast-undo").count()); i++) await vis(h, "toast-undo").click({ timeout: 500 }).catch(() => {});
    await h.page.waitForTimeout(500);
  }),
  T("toast-leads-deleted", "Лиды · удалены выбранные (с «Вернуть»)", async (h) => {
    await h.go("/leads");
    await press(h, "leads-more"); await press(h, "leads-more-select");
    await vis(h, "leads-select-delete").waitFor();
    await h.page.getByText("Kevin Brooks").locator("visible=true").first().click(); await press(h, "leads-select-delete");
    const ok = h.page.locator('[role="dialog"], [aria-modal="true"]').last().getByRole("button", { name: /Удалить|Убрать|В корзину/ });
    if (await ok.count()) await ok.last().click();
    await vis(h, "toast").waitFor();
  }),
  T("toast-task-done", "Задачи · задача сделана", async (h) => { await h.go("/tasks"); await vis(h, "task-done-t1").click(); await vis(h, "toast").waitFor(); }),

  // ── плашки на экранах
  B("banner-po", "Заказ поставщику · баннер «без цены», статус", go("/purchase-order/po-demo-1")),
  B("banner-job", "Работа · плашки, статусы, доступ", go("/job/j1")),
  B("banner-visit", "Выезд · доступ и статусы", go("/visit/v1")),
  B("banner-estimate", "Смета · баннеры конструктора и статусы", go("/estimate/e6", 900)),
  B("banner-estimate-sent", "Смета отправленная · статус и строки", go("/estimate/e2", 900)),
  B("banner-client", "Клиент · статусы, метки", go("/client/c1")),
  B("banner-visits", "Выезды · статус-чипы", go("/visits")),
  B("banner-today", "Главная · сигналы и статусы", go("/today")),
  B("banner-company", "Компания · чипы готовности", go("/company")),
  B("banner-intake-thumbtack", "Thumbtack · GuideNote", go("/company/intake/thumbtack")),
  B("banner-catalog-item", "Позиция каталога · предупреждения", go("/catalog/cat-haul")),
  B("banner-invoice", "Счёт · статусы и строки", go("/invoice/i1")),
  B("banner-profile", "Профиль · чип синхронизации", go("/settings/profile")),
  B("banner-more", "Ещё · «Демо», значки", go("/more")),
  B("banner-plan-team", "Календарь · неделя, подписи дней", async (h) => { await h.go("/plan"); await press(h, "plan-mode-week"); }),

  B("banner-gutters-prices", "Gutters · прайс: баннеры и статусы позиций", async (h) => { await h.go("/company/modules/gutters"); await enableGutters(h.page); await h.page.waitForTimeout(500); await h.go("/module/gutters/prices"); await vis(h, "gpr-screen").waitFor(); await h.page.waitForTimeout(600); }, { moduleDemo: "example-off" }),

  B("banner-ds-guide", "Витрина · GuideNote, WaitNote, шаги инструкции", part("parts", "showcase-guide"), { tall: false }),
  B("banner-ds-lists", "Витрина · StatusPill 5 тонов, «сейчас», плитки", part("parts", "showcase-parts-lists", 2600), { tall: false }),
  B("banner-ds-visual", "Витрина · NumberTrio, TonePill, CountPill, TimeStack, месяц", part("parts", "showcase-parts-visual", 2600), { tall: false }),
  B("banner-ds-rows", "Витрина · строки: метка «скрыто», заливки", part("rows", "showcase-rows-fill", 1400), { tall: false }),

  B("banner-ds-typednote", "Витрина · TypedNote под строкой итога", part("parts", "showcase-mode-row", 900), { tall: false }),
  B("banner-ds-banners", "Витрина · Banner всех тонов и видов, плашка обновления", part("notices", "showcase-banners", 1900), { tall: false }),
  B("banner-ds-status", "Витрина · StatusNote всех тонов", part("notices", "showcase-status-notes", 900), { tall: false }),
  B("banner-ds-demo", "Витрина · значок «без сети» и «Демо»", async (h) => { await part("notices", "showcase-note-badge", 844)(h); await press(h, "showcase-note-offline"); }, { tall: false }),

  // ── селекторы
  L("sel-people-one", "PeopleField · один человек", async (h) => { await ds(h, "choice"); await press(h, "showcase-people-big"); }),
  L("sel-people-multi", "PeopleField · несколько", async (h) => { await ds(h, "choice"); await press(h, "showcase-people-crew"); }),
  L("sel-ds-selectors", "Витрина «Селекторы» · поля в покое (выбрано, пусто, ошибка, только чтение)", (h) => ds(h, "selectors")),
  L("sel-ds-choice", "Витрина «Выбор» · строки выбора, тумблеры, ползунок", (h) => ds(h, "choice")),
  L("sel-select-short", "SelectField · короткий список открыт", (h) => pickOpen(h, "showcase-select-chosen"), { tall: false }),
  L("sel-select-long", "SelectField · длинный список", (h) => pickOpen(h, "showcase-select-long")),
  L("sel-select-tenth", "SelectField · список с поиском", (h) => pickOpen(h, "showcase-select-tenth")),
  L("sel-select-own", "SelectField · со своим значением", (h) => pickOpen(h, "showcase-select-own")),
  L("sel-client-pick", "PickerSheet · выбор клиента", async (h) => { await ds(h, "selectors"); await press(h, "showcase-client-pick-open"); }),
  L("sel-catalog-kind", "Позиция каталога · «Тип» открыт", async (h) => { await h.go("/catalog/cat-haul"); await press(h, "catalog-kind-button"); }, { tall: false }),
  L("sel-catalog-unit", "Позиция каталога · «Единица» открыта", async (h) => { await h.go("/catalog/cat-haul"); await press(h, "catalog-unit-button"); }, { tall: false }),
  L("sel-client-source", "Клиент · «Источник» открыт", async (h) => { await h.go("/client/edit"); await press(h, "client-source-button"); }),
  L("sel-jobnew-type", "Новая работа · «Тип» открыт", async (h) => { await h.go("/job/new"); await press(h, "job-new-type-button"); }),
  L("sel-jobnew-direction", "Новая работа · «Направление» открыто", async (h) => { await h.go("/job/new"); await press(h, "dir-field-button"); }),
  L("sel-jobnew-client", "Новая работа · выбор клиента", async (h) => { await h.go("/job/new"); await h.page.getByRole("button", { name: "Выбрать клиента" }).click(); await h.page.waitForTimeout(700); }),
  L("sel-jobnew-date", "Новая работа · дата и время выезда", async (h) => { await h.go("/job/new"); await press(h, "job-new-date-switch"); }),
  L("sel-task-date", "Новая задача · срок и выбор даты", async (h) => { await h.go("/tasks"); await press(h, "tasks-create"); await h.page.getByRole("menuitem", { name: /Новая задача/ }).or(h.page.getByText("Новая задача", { exact: true })).locator("visible=true").last().click(); await h.page.waitForTimeout(700); }),
  L("sel-event-day", "Новое событие · выбор дня (DateField открыт)", async (h) => { await h.go("/plan"); await press(h, "plan-create"); await h.page.getByRole("button", { name: /Событие/ }).or(h.page.getByRole("menuitem", { name: /Событие/ })).last().click(); await vis(h, "ev-title").waitFor(); await h.page.getByTestId("ev-day-button").or(h.page.getByRole("button", { name: /^День/ })).locator("visible=true").first().click(); await h.page.waitForTimeout(600); }),
  L("sel-event-time", "Новое событие · выбор времени начала", async (h) => { await h.go("/plan"); await press(h, "plan-create"); await h.page.getByRole("button", { name: /Событие/ }).or(h.page.getByRole("menuitem", { name: /Событие/ })).last().click(); await vis(h, "ev-title").waitFor(); await h.page.getByTestId("ev-start-button").or(h.page.getByRole("button", { name: /^Начало/ })).locator("visible=true").first().click(); await h.page.waitForTimeout(600); }),
  L("sel-checklists-stepper", "Чек-листы · Stepper", go("/company/checklists")),
  L("sel-schedule-stepper", "График компании · селекторы", go("/company/schedule")),
  L("sel-plan-day", "Календарь · лента дней (DayStrip), TimeSlot", go("/plan")),
  L("sel-plan-month", "Календарь · месяц", async (h) => { await h.go("/plan"); await press(h, "plan-mode-month"); }),
  L("sel-plan-monthpick", "Календарь · выбор месяца из заголовка", async (h) => { await h.go("/plan"); await press(h, "plan-month-title"); }),
  L("sel-leads-selectbar", "Лиды · режим выбора (SelectBar)", async (h) => { await h.go("/leads"); await press(h, "leads-more"); await press(h, "leads-more-select"); await h.page.getByText("Kevin Brooks").locator("visible=true").first().click(); await h.page.waitForTimeout(400); }, { tall: false }),
  L("sel-event-form", "Календарь · новое событие (кто, день, время)", async (h) => {
    await h.go("/plan");
    await press(h, "plan-create");
    const item = h.page.getByRole("button", { name: /Событие/ }).or(h.page.getByRole("menuitem", { name: /Событие/ }));
    await item.last().click(); await vis(h, "ev-title").waitFor();
  }),
  L("sel-color-field", "ColorField · выбор цвета открыт", async (h) => { await ds(h, "selectors"); await press(h, "showcase-pick-color-button"); }),
  L("sel-arc-all", "ArcColorPicker · «все цвета»", async (h) => { await ds(h, "selectors"); await press(h, "showcase-arc-all"); }),
  L("sel-select-search", "SelectField · с поиском", (h) => pickOpen(h, "showcase-select-search")),
  L("sel-gutters-new", "Gutters · новый чертёж: вид, размер, цвет, тумблер", gutters, { moduleDemo: "example-off" }),
  L("sel-gutters-length", "Gutters · окно длины (ft · in · дробь)", async (h) => { await gutters(h); await run1(h); await vis(h, "quick-length-apply").waitFor(); }, { moduleDemo: "example-off" }),
  L("sel-gutters-attrs", "Gutters · свойства gutter: поля, цвет, длина", async (h) => {
    await gutters(h); await run1(h); await skipLength(h.page); await h.page.waitForTimeout(900);
    const b = await h.page.getByTestId("draw-surface").boundingBox();
    const x = b.x + b.width * 0.35, y = b.y + b.height * 0.42;
    await h.page.mouse.click(x, y); await h.page.waitForTimeout(90); await h.page.mouse.click(x, y);
    await vis(h, "attr-panel").waitFor();
  }, { moduleDemo: "example-off" }),
  B("banner-gutters-canvas", "Холст Gutters · плашка «Не выбрано» и подсказка", async (h) => { await gutters(h); await run1(h); await skipLength(h.page); await h.page.waitForTimeout(900); }, { moduleDemo: "example-off", tall: false }),
];

// keys каждой записи — строки описи, для которых она представитель (results/states-coverage.json)
const cov = (() => { try { return require("../results/states-coverage.json"); } catch { return {}; } })();
for (const s of module.exports) s.keys = Object.keys(cov).filter((k) => cov[k] === s.name);
