/**
 * e2e 4751 — the estimate card's bottom bar on a phone (#4692, SPEC «Вёрстка шаблона»).
 * С1. ДАНО отправленная смета e6, директор. КОГДА телефон (390). ТОГДА внизу панель `est-bar`: Call · Text · Route клиента
 *     (`est-contact-call/sms/map`) и жёлтая «Напомнить» (`est-send`); строки клиента (`est-contact`) нет; кнопки «Подписать здесь» нет.
 * С2. ДАНО то же. КОГДА 820 / 1280. ТОГДА панели нет, «Напомнить» — в содержимом под карточкой суммы (1280 — в правой колонке), строка клиента на месте.
 * С3. ДАНО смета e6 на 390. КОГДА прокрутка к подписи в конце сметы (#4822 п.Б). ТОГДА панель на месте, строки клиента нет.
 * С4. КОГДА клиент включает согласие E-SIGN. ТОГДА панели и «Напомнить» нет нигде; выключил — панель с шагом вернулась.
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();

  await h.go("/estimate/e6");
  await tid("est-money").waitFor({ timeout: 8000 });
  if (w < 820) {
    await tid("est-bar").waitFor({ timeout: 5000 });
    for (const id of ["est-contact-call", "est-contact-sms", "est-contact-map"]) h.expect((await vis(id).count()) === 1, `С1: «${id}» is a button of the bar, once`);
    h.expect((await vis("est-contact").count()) === 0, "С1: no client's row on a phone — the bar holds Call · Text · Route");
    const bar = await tid("est-bar").boundingBox();
    const send = await tid("est-send").boundingBox();
    const sum = await tid("est-money").boundingBox();
    h.expect(send.y >= bar.y - 1 && send.y > sum.y, `С1: «Напомнить» is the bar's yellow button (${send.y} / ${bar.y})`);
    h.expect(/Напомнить/.test((await tid("est-send").innerText()) || ""), "С1: the sent estimate's step is «Напомнить»");
    // one step — one place (rule 34); #4822 п.Б: no «Подписать здесь» button — the signature is at the end of the estimate
    h.expect((await vis("est-sign-here").count()) === 0, "С1: no «Подписать здесь» button");
    await h.shot("bar");
    // С3: the signature at the end, the bar stays (no section of its own any more)
    await tid("onsite-sign").scrollIntoViewIfNeeded();
    await tid("sign-client-doc").waitFor({ timeout: 4000 });
    h.expect((await vis("est-bar").count()) === 1 && (await vis("est-contact").count()) === 0, "С3: at the signature the bar stays, no client's row");
    // С4 (#4822 п.Б, code review): the client turns the consent on — the phone is theirs: no office bar, no office step anywhere
    const consent = p.getByTestId("sign-consent").locator("visible=true").first();
    await consent.scrollIntoViewIfNeeded();
    h.expect((await vis("signature-pad").count()) === 0, "С4 (#5146): on site too — no field before the consent");
    await consent.click();
    await vis("signature-pad").first().waitFor({ timeout: 4000 });
    await vis("est-bar").first().waitFor({ state: "hidden", timeout: 4000 });
    h.expect((await vis("est-send").count()) === 0, "С4: while the client signs no «Напомнить» anywhere");
    await consent.click();
    await vis("est-bar").first().waitFor({ timeout: 4000 });
    h.expect((await vis("est-send").count()) === 1, "С4: the consent off — the bar and its step are back");
  } else {
    h.expect((await vis("est-bar").count()) === 0, "С2: no bottom bar from 820");
    await tid("est-contact").waitFor({ timeout: 5000 });
    const send = await tid("est-send").boundingBox();
    const sum = await tid("est-money").boundingBox();
    if (w >= 1280) {
      const side = await tid("estimate-screen-side").boundingBox();
      h.expect(send.x >= side.x - 1 && send.x + send.width <= side.x + side.width + 1, "С2: 1280 — «Напомнить» stands in the right column");
    } else h.expect(send.y >= sum.y + sum.height - 1, "С2: 820 — «Напомнить» stands in the content under the money card");
    h.expect((await vis("est-sign-here").count()) === 0, "С2: no «Подписать здесь» button — the signature is at the end");
  }
};
