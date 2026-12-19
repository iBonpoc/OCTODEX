/**
 * e2e 4799 — the job card's bottom bar on a phone (#4692, SPEC «Вёрстка шаблона»).
 * С1. ДАНО работа j1, директор. КОГДА телефон (390). ТОГДА внизу `job-bar`: Call · Text · Route клиента (`job-contact-call/sms/map`)
 *     и главная кнопка шага (`job-next-start`); строки клиента (`job-contact`) и панели вкладок нет; в «Итого» (`job-now`) кнопки шага нет;
 *     клиент — строка «Связано» (`related-customer`) в «⌄».
 * С2. ДАНО то же на 820 / 1280. ТОГДА панели нет; строка клиента на месте; шаг — в «Итого».
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();
  await h.go("/job/j1");
  await tid("job-screen").waitFor({ timeout: 8000 });
  await tid("job-now").waitFor({ timeout: 5000 });
  if (w < 820) {
    await tid("job-bar").waitFor({ timeout: 5000 });
    for (const id of ["job-contact-call", "job-contact-sms", "job-contact-map"]) h.expect((await vis(id).count()) === 1, `С1: «${id}» is a button of the bar, once`);
    h.expect((await vis("job-contact").count()) === 0 && (await vis("tab-bar").count()) === 0, "С1: no client's row and no tab bar on a phone");
    const bar = await tid("job-bar").boundingBox();
    const step = await tid("job-next-start").boundingBox();
    const sum = await tid("job-now").boundingBox();
    h.expect(step.y >= bar.y - 1 && !(step.y >= sum.y && step.y <= sum.y + sum.height), `С1: the step is the bar's yellow button, not in the summary (${step.y} / ${bar.y})`);
    await tid("job-head-toggle").click();
    await tid("related-customer").waitFor({ timeout: 4000 });
    await h.shot("bar");
  } else {
    h.expect((await vis("job-bar").count()) === 0, "С2: no bottom bar from 820");
    await tid("job-contact").waitFor({ timeout: 5000 });
    const sum = await tid("job-now").boundingBox();
    const step = await tid("job-next-start").boundingBox();
    h.expect(step.y >= sum.y - 1 && step.y + step.height <= sum.y + sum.height + 1, "С2: the step stands in the summary");
  }
};
