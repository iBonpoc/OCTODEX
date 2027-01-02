/**
 * e2e 341 — a hidden line and «Нет цены» on the folded row (DS §8.3, spec §11.2.2–11.2.3, #1307 part «а»), every view,
 * by testID:
 * - a line typed by hand at $0 is as the person made it: no «Нет цены», shown or hidden (#5571);
 * - hidden at $0 with a cost: «Скрыто от клиента», the dashed frame, the name pale; it is an expense (#5571): on the right —
 *   «−$X» and «cost × quantity» for the owner (who sees costs), $0 for the tech; the client's total has nothing of it;
 * - a price typed in shows the line again: no «Скрыто», no «−$X», no «Нет цены»;
 * - hidden at $0, «На выбор клиента» shows it, «Вернуть» hides it back;
 * - «На выбор клиента»: the mark on the folded row («На выбор клиента»), «на выбор клиента, в итог не входит» in the open one.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const count = (sel) => p.locator(sel).count();

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await require("../estimateLine.cjs").press(h, "new");
  const id = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  await vis(`[data-testid="est-name-${id}"] textarea`).first().fill("Haul-away (тестовые)");
  await vis(`[data-testid="est-qty-${id}"] input`).first().fill("2");
  await vis(`[data-testid="est-price-${id}"] input`).first().fill("0");
  await vis(`[data-testid="est-cost-${id}"] input`).first().fill("140");
  await line.fold(h);

  // visible at $0, typed by hand: its expense, no «Нет цены» (#5571)
  const reads = async (re, why) => h.expect(re.test((await tid(`est-sum-${id}`).innerText()).trim()), `${why} (${await tid(`est-sum-${id}`).innerText()})`);
  await reads(/^−\$280\.00$/, "what it costs, a minus");
  h.expect(/\$140\.00 × 2/.test(await tid(`est-times-${id}`).innerText()), "«cost × quantity»");
  h.expect(!/Нет цены/.test(await tid(`est-line-${id}`).innerText()), "no «Нет цены» on a line typed by hand");

  // hide it (#2424: «⋯ → Скрыть от клиента»): «Скрыто от клиента», «−$280» on the right, no «Нет цены»
  await tid(`est-line-${id}`).click();
  await line.menu(h, id);
  await tid(`est-act-hide-${id}`).click();
  await line.hidden(h, id, true, 3000);
  h.expect((await p.getByTestId(`est-hide-${id}`).count()) === 0, "the open hidden line has no switch «Скрыть от клиента» (#2424)");
  await h.shot("open-hidden");
  await reads(/^−\$280\.00$/, "the open hidden row: «−$280.00»");
  await line.fold(h);
  await tid(`est-hidden-${id}`).waitFor({ timeout: 3000 });
  h.expect(/Скрыто от клиента/.test(await tid(`est-hidden-${id}`).innerText()), "«Скрыто от клиента»");
  await reads(/^−\$280\.00$/, "the owner sees «−$280.00»");
  h.expect(/\$0\.00\b/.test(await tid("est-total").innerText()), `the client pays nothing for it (${await tid("est-total").innerText()})`);
  h.expect((await count(`[data-testid="est-noprice-${id}"]`)) === 0, "a hidden line has no «Нет цены»");
  await h.shot("hidden");
  // in both looks of the list the mark and the expense are on the row, one not over the other
  const apart = async (what) => {
    const m = await tid(`est-hidden-${id}`).boundingBox(), x = await tid(`est-sum-${id}`).boundingBox();
    h.expect(x.x >= m.x + m.width || x.y >= m.y + m.height || x.y + x.height <= m.y, `${what}: «−$280.00» does not lie over «Скрыто от клиента» (${JSON.stringify([m, x])})`);
    await reads(/^−\$280\.00$/, `${what}: the expense`);
  };
  await apart("as the list opens");
  await line.editorMenu(h, "est-row-view");
  await apart("the other look");
  await line.editorMenu(h, "est-row-view");

  // the tech does not see costs: $0 on the right, no expense
  // (this new estimate has saved itself: it opens again for the tech, then for the owner)
  // #5571: it has saved itself — the address is this estimate's now
  const own = await require("../estimateLine.cjs").made(h);
  await h.seed("octo.role.v1", "tech");
  await h.go(own);
  await tid(`est-line-${id}`).waitFor({ timeout: 8000 });
  const right = await tid(`est-sum-${id}`).innerText();
  h.expect(/^\$0\.00$/.test(right.trim()), `the tech: $0, no expense (${right})`);
  // open for the tech: «Сумма $0», no «ваш расход»
  await tid(`est-line-${id}`).click();
  await tid(`est-collapse-${id}`).waitFor({ timeout: 3000 });
  const techRow = await tid(`est-line-${id}`).innerText();
  h.expect(/\$0\.00\b/.test(await tid(`est-sum-${id}`).innerText()) && !/расход|−\$|140\.00|280\.00/.test(techRow), `the tech's open hidden row: no expense (${techRow})`);
  await line.fold(h);
  await h.seed("octo.role.v1", "director");
  await h.go(own);
  await tid(`est-line-${id}`).waitFor({ timeout: 8000 });

  // a price typed in: shown again
  await tid(`est-line-${id}`).click();
  const price = (v) => vis(`[data-testid="est-price-${id}"] input`).first().fill(v);
  await price("30");
  await p.getByText(/снова видна клиенту/i).first().waitFor({ timeout: 3000 });
  await line.fold(h);
  h.expect((await count(`[data-testid="est-hidden-${id}"]`)) === 0, "shown again: no «Скрыто от клиента»");
  await reads(/^\$60\.00$/, "shown again: its price, no minus");
  h.expect((await count(`[data-testid="est-noprice-${id}"]`)) === 0, "a line with a price: no «Нет цены»");

  // «На выбор клиента»: the mark on the folded row, «в итог не входит» in the open one
  await tid(`est-line-${id}`).click();
  const choose = () => p.getByRole("switch", { name: "На выбор клиента" }).first().click();
  const shown = () => line.hidden(h, id, false);
  // hidden at $0 once more (the eye)
  await price("0");
  await tid(`est-eye-${id}`).getByRole("button").click();
  await line.hidden(h, id, true, 3000);
  await choose();
  // what the client chooses he sees: shown, and «Вернуть» hides it back with the choice off
  await shown();
  h.expect(await line.undo(h), "«Вернуть» of «На выбор клиента»");
  await line.hidden(h, id, true, 3000);
  h.expect((await p.getByRole("switch", { name: "На выбор клиента" }).first().getAttribute("aria-checked")) === "false", "hidden again: not «на выбор клиента»");
  await choose();
  await shown();
  await price("30");
  h.expect(/на выбор клиента, в итог не входит/.test(await tid(`est-figures-${id}`).innerText()), "the open row: «на выбор клиента, в итог не входит»");
  await line.fold(h);
  // («Подробно»: the mark «На выбор клиента»; «Кратко» says it in the second line)
  h.expect(/На выбор клиента/.test(await tid(`est-optional-${id}`).innerText()), `the folded row: «На выбор клиента» (${await tid(`est-optional-${id}`).innerText()})`);
};
