/**
 * e2e 5280 (PR 1; DS Б7, rule 33) — «?» says only what the role sees, and the forms of the order path have a «?», every view.
 * Technician: «Работы» — no profit, expenses or sums. Director: the full text. Each form: «?» opens a text, the form stays.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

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
  await h.sheet().getByText(/деньги по работе/).waitFor({ timeout: 5000 });
  await closeHelp();

  const forms = [
    ["/lead/new", /^Запишите звонок или обращение/],
    ["/client/edit", /^Кто клиент, как с ним связаться/],
    ["/job/new", /^Когда смета не нужна/],
    ["/estimate/templates", /^Заготовки для частых работ/],
    ["/expense/new", /^Запишите, что и где купили/],
  ];
  for (const [path, text] of forms) {
    await h.go(path);
    await openHelp();
    await h.sheet().getByText(text).waitFor({ timeout: 5000 });
    await h.shot(`help-${path.split("/")[1]}`);
    await closeHelp();
  }

  await h.seed("octo.role.v1", "tech");
  await h.go("/jobs");
  await openHelp();
  await h.sheet().getByText(/^Ваши работы по стадиям/).waitFor({ timeout: 5000 });
  const words = await h.sheet().innerText();
  h.expect(!/прибыл|расход|сумм/i.test(words), `tech: «?» of «Работы» promises nothing hidden (${words})`);
  await h.shot("help-jobs-tech");
};
