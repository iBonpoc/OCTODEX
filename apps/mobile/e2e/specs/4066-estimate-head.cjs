/**
 * e2e 4066 — the estimate's head (#4822 п.Б, макет одобрен основателем 19.12; before it — DS §12.13.0, #4015 PR 5), the director, every
 * view, by testID. e6 (EST-0006, universal, sent):
 * - С1: the head is two lines — the status in the kind line, the address under the name; the sum once, in its card `est-money`
 *   (whole dollars, the deposit beside it); no «Итого» card (`est-summary`), no round «PDF»;
 * - С2: no row of actions (#5105): «Изменить» is the pencil of the top bar, «PDF» a button under the name, «Связано» behind «⌄»;
 *   the client's row (☎ · SMS · маршрут) or the bar;
 * - С3: the step «Напомнить» — the bar's yellow button (390), under the money card (820), the right column under the client's row (1280);
 * - С4: no tabs: the lines, then the on-site signature at the end.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();
  await h.go("/estimate/e6");
  await tid("estimate-screen").waitFor({ timeout: 8000 });
  await tid("est-money").waitFor({ timeout: 5000 });
  await p.locator('[data-testid="est-contact"], [data-testid="est-bar"]').locator("visible=true").first().waitFor({ timeout: 5000 });
  // С1: the sum once — in its card, not in the status and not under the name
  const money = (await tid("est-money").innerText()).replace(/\s+/g, " ");
  const figure = (money.match(/\$[\d,]+/) || [""])[0];
  h.expect(!!figure && /Сумма сметы \$[\d,]+(?![\d.])/.test(money) && /Депозит \$/.test(money), `${w}: С1 the sum in whole dollars and the deposit in the card (${money})`);
  h.expect(!(await tid("estimate-head-status").innerText()).includes(figure), `${w}: С1 the total is not in the status`);
  h.expect(!(await tid("estimate-screen-subtitle").innerText()).includes(figure), `${w}: С1 the total is not said again under the name`);
  h.expect((await visCount("est-summary")) === 0 && (await visCount("est-pdf")) === 0, `${w}: С1 no «Итого» card, no round «PDF»`);
  // С2: no row of actions — the pencil in the top bar, «PDF» under the name, «⌄» of the head
  h.expect((await visCount("estimate-screen-actions")) === 0 && (await visCount("est-act-related")) === 0, `${w}: С2 no row of actions`);
  h.expect((await visCount("est-act-edit")) === 1 && (await visCount("est-act-pdf")) === 1 && (await visCount("estimate-head-toggle")) === 1, `${w}: С2 the pencil, «PDF» and «⌄», once each`);
  const edit = await tid("est-act-edit").boundingBox();
  const pdf = await tid("est-act-pdf").boundingBox();
  const title = await tid("screen-title").boundingBox();
  h.expect(edit.y < title.y && pdf.y >= title.y + title.height - 1, `${w}: С2 the pencil over the name, «PDF» under it (${edit.y} / ${title.y} / ${pdf.y})`);
  const sum = await tid("est-money").boundingBox();
  // С3: the step
  const main = await tid("est-send").boundingBox();
  const barOn = (await visCount("est-bar")) > 0;
  if (barOn) {
    const bar = await tid("est-bar").boundingBox();
    h.expect(main.y >= bar.y - 1, `${w}: С3 «Напомнить» in the bottom bar`);
  } else if (w >= 1280) {
    const side = await tid("estimate-screen-side").boundingBox();
    const client = await tid("est-contact").boundingBox();
    h.expect(main.x >= side.x - 1 && main.x + main.width <= side.x + side.width + 1 && main.y > client.y, `1280: С3 the step in the right column under the client's row`);
    h.expect(client.x >= side.x - 1, "1280: the client's row in the right column");
  } else h.expect(main.y >= sum.y + sum.height - 1, `${w}: С3 the step under the money card`);
  h.expect((await visCount("est-sign-here")) === 0, `${w}: С3 no «Подписать здесь» button — the signature is at the end`);
  await h.shot("sent");
  // С4: no tabs; the signature after the lines
  h.expect((await p.getByTestId("estimate-screen-sections").count()) === 0, `${w}: С4 no tabs`);
  const sign = await tid("onsite-sign").boundingBox();
  const doc = await tid("sign-client-doc").boundingBox();
  h.expect(sign.y > doc.y, `${w}: С4 the signature comes after the lines`);
};
