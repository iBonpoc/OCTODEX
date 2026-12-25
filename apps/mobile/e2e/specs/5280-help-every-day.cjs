/**
 * e2e 5280 (PR 2; DS Б7, rule 33) — the every-day screens («Ещё», «Задачи», search, notifications, a figure of «Главная»,
 * help) have a «?»: it opens a text, «?» says only what the role sees, every view.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const check = async (path, text, shot) => {
    await h.go(path);
    const q = p.getByRole("button", { name: /^Справка: / }).locator("visible=true").first();
    await q.waitFor({ timeout: 8000 });
    await q.click();
    await h.sheet().getByText(text).waitFor({ timeout: 5000 });
    await settle(p); // the sheet has come up — the picture shows the text
    await h.shot(shot);
    await pressEscUntilClosed(p, h.sheet());
  };

  await check("/more", /^Здесь остальные разделы/, "help-more");
  await check("/tasks", /^Здесь дела, которые нужно не забыть/, "help-tasks");
  await check("/search", /^Здесь поиск клиентов/, "help-search");
  await check("/notifications", /^Здесь новости по клиентам/, "help-notifications");
  await check("/figures/leads?period=month", /^Здесь то, что стоит за цифрой/, "help-figures");
  await check("/help", /^Здесь можно написать нам/, "help-help");

  await h.seed("octo.role.v1", "tech");
  await check("/search", /^Здесь поиск по вашим клиентам/, "help-search-tech");
  await check("/notifications", /^Этот список пока только для офиса/, "help-notifications-tech");
};
