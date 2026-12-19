/**
 * e2e 4808 — the invoice card's bottom bar on a phone (#4692, SPEC «Вёрстка шаблона»).
 * С1. ДАНО неоплаченный счёт i1, директор. КОГДА телефон (390). ТОГДА внизу `invoice-bar`: Call · Text · Route клиента
 *     (`invoice-contact-call/sms/map`) и главная кнопка «Принять …» (`invoice-take-payment`) под итогом; строки клиента
 *     (`invoice-contact`) нет; в «Итого» (`invoice-balance`) кнопки шага нет, остаётся «Открыть PDF» (`invoice-pdf`); клиент — «Связано».
 * С2. ДАНО то же на 820 / 1280. ТОГДА панели нет; строка клиента на месте; шаг — в «Итого».
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  await h.go("/invoice/i1");
  await tid("invoice-screen").waitFor({ timeout: 8000 });
  await tid("invoice-balance").waitFor({ timeout: 5000 });
  if (w < 820) {
    await tid("invoice-bar").waitFor({ timeout: 5000 });
    for (const id of ["invoice-contact-call", "invoice-contact-sms", "invoice-contact-map"]) h.expect((await vis(id).count()) === 1, `С1: «${id}» is a button of the bar, once`);
    h.expect((await vis("invoice-contact").count()) === 0, "С1: no client's row on a phone");
    const bar = await tid("invoice-bar").boundingBox();
    const step = await tid("invoice-take-payment").boundingBox();
    const sum = await tid("invoice-balance").boundingBox();
    h.expect(step.y >= bar.y - 1 && step.y > sum.y + sum.height, `С1: the step is the bar's yellow button, under the summary (${step.y} / ${bar.y})`);
    const word = (await tid("invoice-take-payment").innerText()).trim();
    h.expect(/^Принять/.test(word) && !/…|\.\.\./.test(word), `С1: the bar's button is whole, not cut (${word})`);
    h.expect((await vis("invoice-pdf").count()) === 1, "С1: «Открыть PDF» stays in the summary");
    await tid("invoice-head-toggle").click();
    await tid("related-customer").waitFor({ timeout: 4000 });
    await h.shot("bar");
  } else {
    h.expect((await vis("invoice-bar").count()) === 0, "С2: no bottom bar from 820");
    await tid("invoice-contact").waitFor({ timeout: 5000 });
    const sum = await tid("invoice-balance").boundingBox();
    const step = await tid("invoice-take-payment").boundingBox();
    h.expect(step.y >= sum.y - 1 && step.y + step.height <= sum.y + sum.height + 1, "С2: the step stands in the summary");
  }
};
