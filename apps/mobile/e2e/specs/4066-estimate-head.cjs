/**
 * e2e 4066 — the estimate's head (#4822 п.Б, макет одобрен основателем 19.12; before it — DS §12.13.0, #4015 PR 5), the director, every
 * view, by testID. e6 (EST-0006, universal, sent):
 * - С1: the head is two lines — the status in the kind line, the facts line under the name with the total once («$772.36 · депозит …»);
 *   no «Итого» card (`est-summary`), no round «PDF»;
 * - С2: the row of actions «Изменить · Открыть PDF · Связано» right under the head, the client's row (☎ · SMS · маршрут) or the bar;
 * - С3: the step «Напомнить» — the bar's yellow button (390), under the row of actions (820), the right column under the client's row (1280);
 * - С4: no tabs: the lines, then the on-site signature at the end.
 */
exports.run = async (h) => {
  const p = h.page;
  const w = h.layout.width;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();
  await h.go("/estimate/e6");
  await tid("estimate-screen").waitFor({ timeout: 8000 });
  await tid("est-act-related").waitFor({ timeout: 5000 });
  await p.locator('[data-testid="est-contact"], [data-testid="est-bar"]').locator("visible=true").first().waitFor({ timeout: 5000 });
  // С1: the total once — in the facts line under the name, not in the status
  const facts = (await tid("estimate-screen-subtitle").innerText()).trim();
  const figure = (facts.match(/\$[\d,]+\.\d\d/) || [""])[0];
  h.expect(!!figure && facts.startsWith(figure), `${w}: С1 the facts line starts with the total (${facts})`);
  h.expect(!(await tid("estimate-head-status").innerText()).includes(figure), `${w}: С1 the total is not in the status`);
  h.expect((await visCount("est-summary")) === 0 && (await visCount("est-pdf")) === 0, `${w}: С1 no «Итого» card, no round «PDF»`);
  // С2: the row of actions under the head, in its order
  const xs = [];
  for (const id of ["est-act-edit", "est-act-pdf", "est-act-related"]) xs.push((await tid(id).boundingBox()).x);
  h.expect(xs[0] < xs[1] && xs[1] < xs[2], `${w}: С2 Изменить · Открыть PDF · Связано (${xs.join(" / ")})`);
  const row = await tid("est-act-related").boundingBox();
  const sub = await tid("estimate-screen-subtitle").boundingBox();
  h.expect(row.y > sub.y, `${w}: С2 the row of actions is under the facts line`);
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
  } else h.expect(main.y > row.y, `${w}: С3 the step under the row of actions`);
  h.expect((await visCount("est-sign-here")) === 0, `${w}: С3 no «Подписать здесь» button — the signature is at the end`);
  await h.shot("sent");
  // С4: no tabs; the signature after the lines
  h.expect((await p.getByTestId("estimate-screen-sections").count()) === 0, `${w}: С4 no tabs`);
  const sign = await tid("onsite-sign").boundingBox();
  const doc = await tid("sign-client-doc").boundingBox();
  h.expect(sign.y > doc.y, `${w}: С4 the signature comes after the lines`);
};
