/**
 * e2e 4751 — the estimate card's bottom bar on a phone (#4692, SPEC «Вёрстка шаблона»).
 * С1. ДАНО отправленная смета e6, директор. КОГДА телефон (390). ТОГДА внизу панель `est-bar`: Call · Text · Route клиента
 *     (`est-contact-call/sms/map`) и жёлтая «Напомнить» (`est-send`) — под вкладками разделов; строки клиента (`est-contact`) нет;
 *     в итоге (`est-summary`) кнопок шага нет — «Подписать здесь» это вкладка полосы.
 * С2. ДАНО то же. КОГДА 820 / 1280. ТОГДА панели нет, «Напомнить» и «Подписать здесь» — пара в итоге, строка клиента на месте.
 * С3. ДАНО смета e6 на 390. КОГДА «Подпись на месте». ТОГДА панель убрана (площадка подписи — на весь экран), строка клиента не
 *     возвращается и вкладки разделов не двигаются.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();

  await h.go("/estimate/e6");
  await tid("est-summary").waitFor({ timeout: 8000 });
  if (w < 820) {
    await tid("est-bar").waitFor({ timeout: 5000 });
    for (const id of ["est-contact-call", "est-contact-sms", "est-contact-map"]) h.expect((await vis(id).count()) === 1, `С1: «${id}» is a button of the bar, once`);
    h.expect((await vis("est-contact").count()) === 0, "С1: no client's row on a phone — the bar holds Call · Text · Route");
    const bar = await tid("est-bar").boundingBox();
    const send = await tid("est-send").boundingBox();
    const secs = await tid("estimate-screen-sections").boundingBox();
    h.expect(send.y >= bar.y - 1 && send.y > secs.y, `С1: «Напомнить» is the bar's yellow button, under the strip (${send.y} / ${bar.y} / ${secs.y})`);
    h.expect(/Напомнить/.test((await tid("est-send").innerText()) || ""), "С1: the sent estimate's step is «Напомнить»");
    // one step — one place (design review 19.12, rule 34): no step button in the summary; «Подписать здесь» is the strip's tab
    h.expect((await vis("est-sign-here").count()) === 0 && (await vis("estimate-screen-sections-sign").count()) === 1, "С1: no «Подписать здесь» button in the summary — it is the strip's tab");
    await h.shot("bar");
    // С3: the signature section gives the pad the whole screen
    const strip = await tid("estimate-screen-sections").boundingBox();
    await tid("estimate-screen-sections-sign").click();
    await tid("sign-client-doc").waitFor({ timeout: 4000 });
    h.expect((await vis("est-bar").count()) === 0 && (await vis("est-contact").count()) === 0, "С3: no bar and no client's row on «Подпись на месте»");
    const strip2 = await tid("estimate-screen-sections").boundingBox();
    h.expect(Math.abs(strip.y - strip2.y) <= 1, `С3: the strip does not move (${strip.y} → ${strip2.y})`);
  } else {
    h.expect((await vis("est-bar").count()) === 0, "С2: no bottom bar from 820");
    await tid("est-contact").waitFor({ timeout: 5000 });
    const sum = await tid("est-summary").boundingBox();
    const send = await tid("est-send").boundingBox();
    h.expect(send.y >= sum.y - 1 && send.y + send.height <= sum.y + sum.height + 1, "С2: «Напомнить» stands in the summary");
    h.expect((await vis("est-sign-here").count()) === 1, "С2: «Подписать здесь» is the pair's second");
  }
};
