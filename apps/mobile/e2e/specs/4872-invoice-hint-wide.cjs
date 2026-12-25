/**
 * e2e 4872 — #4810: the invoice's hint (why this step: the due date as the news) stands in ONE place on every width: the bar on a phone,
 * the summary's step from 820 (DS §8.9б, rule 34).
 * С1. ДАНО неоплаченный счёт i1, директор. КОГДА 390. ТОГДА подсказка «Срок …» — в нижней панели (`invoice-bar-hint`).
 * С2. ДАНО то же на 820 / 1280. ТОГДА панели нет, та же подсказка («Срок …») — под шагом в «Итого» (`invoice-balance-reason`).
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.seed("octo.role.v1", "director");
  await h.go("/invoice/i1");
  await tid("invoice-balance").waitFor({ timeout: 8000 });
  if (w < 820) {
    await tid("invoice-bar-hint").waitFor({ timeout: 5000 });
    h.expect(/^(?!.*Просрочен).*Срок был /.test((await tid("invoice-bar-hint").innerText()).replace(/\s+/g, " ")), "С1: the due date is the bar's hint on a phone");
  } else {
    h.expect((await p.getByTestId("invoice-bar").locator("visible=true").count()) === 0, "С2: no bottom bar from 820 (the hint is not twice)");
    await tid("invoice-balance-reason").waitFor({ timeout: 5000 });
    h.expect(/^(?!.*Просрочен).*Срок был /.test(await tid("invoice-balance-reason").innerText()), "С2: the same hint stands under the step in the summary from 820");
  }
};
