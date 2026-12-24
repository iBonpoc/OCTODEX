/**
 * e2e 5280 (PR 1; DS Б7, rule 33) — «?» says only what the role sees, and the forms of the order path have a «?», every view.
 * Technician: «Работы» — no profit, expenses or sums. Director: the full text. Each form: «?» opens a text, the form stays.
 */
exports.run = async (h) => {
  const p = h.page;
  const openHelp = async () => {
    const q = p.getByRole("button", { name: /^Справка: / }).locator("visible=true").first();
    await q.waitFor({ timeout: 8000 });
    await q.click();
  };
  const closeHelp = async () => {
    await p.keyboard.press("Escape");
    await h.sheet().waitFor({ state: "hidden", timeout: 5000 });
  };

  await h.go("/jobs");
  await openHelp();
  await h.sheet().getByText(/расходы и прибыль/).waitFor({ timeout: 5000 });
  await closeHelp();

  const forms = [
    ["/lead/new", /^Новый лид:/],
    ["/client/edit", /^Данные клиента:/],
    ["/job/new", /^Новая работа — заказ без сметы/],
    ["/estimate/templates", /^Шаблоны смет — заготовки/],
    ["/expense/new", /^Расход по чеку:/],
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
