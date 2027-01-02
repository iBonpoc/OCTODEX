// «10 самых заметных человеку»: из групп расхождений — отступления от ясного большинства, сначала на главных экранах и с надписями.
const NAMES = {
  "/today": "Сегодня", "/": "Сегодня", "/clients": "Клиенты", "/leads": "Лиды", "/plan": "Календарь", "/more": "Ещё", "/messages": "Переписка", "/messages/[key]": "Диалог", "/triage": "Разбор", "/inbox": "Входящие", "/visits": "Выезды",
  "/client/[id]": "Карточка клиента", "/client/edit": "Изменить клиента", "/client/import": "Импорт клиентов", "/client/imports": "Импорты", "/client/files/[id]": "Файлы клиента",
  "/lead/[id]": "Карточка лида", "/lead/new": "Новый лид", "/job/[id]": "Карточка работы", "/job/new": "Новая работа", "/job/plan": "Запланировать работу", "/job/schedule": "Расписание работы", "/jobs": "Работы", "/visit/[id]": "Выезд",
  "/estimate/[id]": "Смета", "/estimate/new": "Новая смета (редактор)", "/estimate/templates": "Шаблоны смет", "/estimate/signature": "Подпись", "/estimates": "Сметы", "/change-order/[id]": "Изменение заказа",
  "/invoice": "Счета", "/invoice/[id]": "Счёт", "/payments": "Платежи", "/money": "Деньги", "/finance": "Финансы", "/receipt/[id]": "Квитанция", "/credit-note/[id]": "Кредит-нота", "/expense/new": "Новый расход", "/expense/[id]": "Расход", "/figures/[metric]": "Цифры",
  "/catalog": "Каталог", "/catalog/[id]": "Позиция каталога", "/property/[id]": "Объект", "/purchase-order/[id]": "Заказ поставщику", "/purchase-orders": "Заказы", "/suppliers": "Поставщики", "/suppliers/[id]": "Поставщик",
  "/reports": "Отчёты", "/reports/[id]": "Отчёт", "/search": "Поиск", "/tasks": "Задачи", "/team": "Команда", "/calls": "Звонки", "/notifications": "Уведомления", "/help": "Помощь",
  "/settings": "Настройки", "/settings/profile": "Профиль", "/settings/trash": "Корзина", "/settings/delete-account": "Удаление аккаунта", "/company": "Компания", "/company/[section]": "Компания: раздел", "/company/checklists": "Чек-листы", "/company/checklist/[id]": "Чек-лист", "/company/intake": "Приём заявок", "/company/leads": "Компания: лиды", "/company/modules": "Модули", "/company/payments": "Компания: оплата", "/company/schedule": "Рабочее время",
  "/auth/sign-in": "Вход", "/auth/company": "Создание компании", "/auth/invite": "Приглашение", "/auth/terms": "Условия", "/auth/trade": "Направление", "/p/[token]": "Страница клиента", "/f/[token]": "Форма заявки",
  "/module/gutters/draw": "Gutters: чертёж", "/module/gutters/view": "Gutters: замер", "/module/gutters/list": "Gutters: замеры", "/module/gutters/measurements": "Gutters: замеры", "/_layout": "Нижняя полоса и меню",
};
const MAIN = /^\/(today|clients|leads|plan|client\/\[id\]|lead\/\[id\]|job\/\[id\]|estimate\/\[id\]|estimate\/new|invoice\/\[id\]|_layout)$/;
const VISIBLE_ROLE = /^(край|поле–поле|блок–блок|заголовок–блок|подпись–поле|безопасные|до нижней|между кнопками|между элементами)/;

const screenName = (x) => {
  const [screens, ...win] = String(x.экран_или_окно || "").split(" · ");
  const list = screens.split(" ").filter((s) => s.startsWith("/"));
  const main = list.find((s) => MAIN.test(s)) || list[0];
  let name = main ? "«" + (NAMES[main] || main) + "»" : screens.startsWith("общий") ? "общий компонент " + x.файл.replace(/^ui\//, "").replace(/\.tsx?$/, "") : screens.startsWith("сервер") ? "сервер" : x.файл.replace(/^.*\//, "").replace(/\.tsx?$/, "");
  if (main && list.length > 1) name += " и другие";
  const w = win.join(" · ").replace(/^окно: /, "").split(";")[0].replace(/^(Sheet|Modal|ConfirmDialog|FullscreenOverlay|PickerSheet|Menu|StatusMenu|InputDialog)\s*/, "");
  if (w && !/без заголовка/.test(w) && w.startsWith("«")) name += ", окно " + w;
  return { name, main: !!main && MAIN.test(main), route: !!main };
};
const HUMAN = [[/\bprimary\b/g, "жёлтая"], [/\bsecondary\b/g, "серая"], [/\bghost\b/g, "без фона"], [/\boutline\b/g, "с рамкой"], [/\bdanger\b/g, "красная"], [/size=обычный/g, "обычная"], [/size=sm\b/g, "маленькая"], [/size=bar\b/g, "панельная"], [/\bfull\b/g, "во всю ширину"], [/значок\+слово/g, "значок и слово"], [/\bButton\b/g, "кнопка"], [/\bIconButton\b/g, "кнопка-значок"]];
const human = (s) => HUMAN.reduce((t, [a, b]) => t.replace(a, b), String(s)).trim();

module.exports = (found) => {
  const scored = [];
  for (const { title, group, top, topCount, total, variant, rows } of found) {
    if (total < 3 || topCount < 2) continue;
    // только то, что видно человеку: не «общий или свой» и не набор служебных свойств
    if (/Общий или свой|общий или свой|что (внутри )?задано|какие свойства|чем настроено|какой шаблон|^Тосты|Какой знак/.test(title)) continue;
    // значение из данных (условие, статус) — не отступление вида
    if (/\?|status=/.test(variant + " " + top)) continue;
    if (title === "Компонент и его пропы" && !/(^| )(variant|size|tone|full|big|compact|separate|quiet|status)=/.test(variant + " " + top)) continue;
    for (const x of rows) {
      const s = screenName(x), share = topCount / total;
      const label = x.надпись && x.надпись.startsWith("«") ? x.надпись.split(" / ")[0] : "";
      const score = share * Math.log2(total + 1) * (s.main ? 3 : s.route ? 2 : 1) * (label ? 2.5 : 1) * (x.роль && VISIBLE_ROLE.test(x.роль) ? 2 : 1) * (x.зона === "src/ui" ? 0.4 : 1) * (topCount - 0 > total - topCount ? 1.5 : 1);
      scored.push({ score, key: group + "|" + variant, screen: s.name, label, title, group, top, topCount, total, variant, x });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.x.файл.localeCompare(b.x.файл) || a.x.строка - b.x.строка);
  const used = new Set(), perScreen = new Map(), perGroup = new Map(), out = [];
  for (const it of scored) {
    const k = it.key + "|" + it.screen, g = it.title + "|" + it.group;
    if (used.has(k) || used.has(it.x.файл + ":" + it.x.строка) || (perScreen.get(it.screen) || 0) >= 2 || (perGroup.get(g) || 0) >= 2) continue;
    used.add(k); used.add(it.x.файл + ":" + it.x.строка);
    perScreen.set(it.screen, (perScreen.get(it.screen) || 0) + 1); perGroup.set(g, (perGroup.get(g) || 0) + 1);
    out.push(it);
    if (out.length === 10) break;
  }
  if (!out.length) return "## 10 самых заметных\n\nЗаметных человеку отступлений от общего вида скрипт здесь не нашёл; все места — в таблицах ниже.\n";
  return "## " + (out.length === 10 ? "10 самых заметных" : "Самые заметные (" + out.length + ")") + "\n\nОтобрано скриптом по коду: отступления от самого частого варианта, сначала главные экраны и кнопки с надписями. Глазами не проверено.\n\n" +
    out.map((it, i) => {
      const what = it.label ? it.label : it.x.свойство ? it.x.свойство + " (" + String(it.group).split(" · ")[0] + ")" : human(it.x.компонент || "") + (it.x.надпись ? " " + it.x.надпись.slice(0, 40) : "");
      const where = it.x.место ? ", место: " + it.x.место : "";
      return `${i + 1}. ${it.screen}${where} — ${what}: здесь **${human(it.variant)}**, чаще всего **${human(it.top)}** (${it.topCount} из ${it.total}, «${it.group}») — \`${it.x.файл}:${it.x.строка}\``;
    }).join("\n") + "\n";
};
