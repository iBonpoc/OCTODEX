/**
 * e2e 5280 (PR 1–3; DS Б7, rule 33) — «?» says only what the role sees; the forms of the order path, the every-day and the settings screens have a «?».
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
  await check("/company/checklists", /^Чек-лист — это список/, "help-checklists");
  await check("/company/checklist/new", /^Это один шаблон чек-листа/, "help-checklist");
  await check("/company/intake", /^Здесь приём заявок/, "help-intake");
  await check("/company/leads", /^Здесь решают, кому достаются/, "help-leads-who");
  await check("/company/schedule", /^Здесь часы работы компании/, "help-schedule");
  await check("/company/modules", /^Модуль — это дополнение/, "help-modules");
  await check("/company/modules/gutters", /^Здесь один модуль/, "help-module");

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
