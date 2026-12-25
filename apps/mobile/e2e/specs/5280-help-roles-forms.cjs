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

  await h.seed("octo.role.v1", "tech");
  await h.go("/jobs");
  await openHelp();
  await h.sheet().getByText(/^Здесь ваши работы/).waitFor({ timeout: 5000 });
  const words = await h.sheet().innerText();
  h.expect(!/прибыл|расход|сумм/i.test(words), `tech: «?» of «Работы» promises nothing hidden (${words})`);
  await h.shot("help-jobs-tech");
};
