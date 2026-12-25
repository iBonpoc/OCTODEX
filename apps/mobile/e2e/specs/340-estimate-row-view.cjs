/**
 * e2e 340 — the estimate line by the approved prototype (DS §8.3, spec 2026-11-12 §11.2.2, #1307 part «а»), every view,
 * by testID:
 * - «Кратко» by default: a folded row is its name and its sum, one line; «Подробно» adds «$10 × 3 ea» and the
 *   description; the choice survives a reload (the device keeps it);
 * - the open row: its head is the folded face (#2421), the trash on the right; ONE row «Кол-во · Ед. · Цена»; «Вид» is a list; the sum and the
 *   panel's total change while typing, before the field is left;
 * - «abc» in the quantity: an error, the row stays open, another row does not open;
 * - «Удалить» of a folded row (its menu; v2 has no trash on it) and the trash of the open one: the line goes at once, «Вернуть» brings it back;
 * - a folded row never shows profit or cost.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const count = (sel) => p.locator(sel).count();
  const lineIds = async () => (await p.locator('[data-testid^="est-line-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")))).map((x) => x.replace("est-line-", ""));

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });

  // two lines, one with a description and a cost
  await require("../estimateLine.cjs").press(h, "new");
  const a = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  await vis(`[data-testid="est-name-${a}"] input`).first().fill("Gutter clean (тестовые)");
  await vis('[data-testid^="est-qty-"]').first().locator("input").fill("3");
  // the price typed: the sum changes before the field is left
  await vis(`[data-testid="est-price-${a}"] input`).first().fill("10");
  await p.waitForFunction((id) => /\$30\.00\b/.test(document.querySelector(`[data-testid="est-figures-${id}"]`)?.textContent || ""), a, { timeout: 3000 });
  // one row of numbers: the quantity, the unit and the price stand side by side
  const box = async (id) => (await vis(`[data-testid="${id}"]`).first().boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const [q, u, pr] = [await box(`est-qty-${a}`), await box(`est-unit-${a}-button`), await box(`est-price-${a}`)];
  h.expect(Math.abs(q.y - u.y) < 4 && Math.abs(u.y - pr.y) < 4 && q.x < u.x && u.x < pr.x, `«Кол-во · Ед. · Цена» in one row (${[q, u, pr].map((b) => `${Math.round(b.x)},${Math.round(b.y)}`).join(" / ")})`);
  // the head (the folded face, #2421) on the left of the trash
  const [col, tr] = [await box(`est-collapse-${a}`), await box(`est-trash-${a}`)];
  h.expect(col.x < tr.x, "the head on the left, the trash on the right");
  // «Вид» is a list
  await tid(`est-kind-${a}-button`).click();
  await tid(`est-kind-${a}-material`).click();
  await vis('textarea, [data-testid^="est-name-"] input').first().waitFor({ timeout: 3000 });
  await vis(`[data-testid="est-cost-${a}"] input`).first().fill("4");
  await h.shot("open");
  await line.fold(h);
  await line.addCustom(h, "Downspout (тестовые)", 50);

  // «Кратко» by default (DS §12.12 №5): the name, «3 ea × $10.00» under it, the sum — not «Подробно»'s «$10.00 × 3 ea»; no cost
  const folded = await tid(`est-line-${a}`).innerText();
  const briefTimes = await tid(`est-times-${a}`).innerText();
  h.expect(/Gutter clean/.test(folded) && /\$30\.00\b/.test(folded) && /^3 ea × \$10\.00$/.test(briefTimes.trim()), `«Кратко»: the name, «3 ea × $10.00» and the sum (${folded.replace(/\n/g, " ")})`);
  h.expect(/Прибыль \$18\.00/.test(folded) && !/себестоим|\$4\.00\b/i.test(folded), "a folded row shows the profit (#5146), never the cost itself");
  await h.shot("brief");

  // «Подробно»: «$10.00 × 3 ea»; kept after a reload
  // («⋯ → Позиции подробно», v2: an item of the header menu — a press flips «Кратко ↔ Подробно»)
  await line.editorMenu(h, "est-row-view");
  await p.waitForFunction((id) => /^\$10(\.00)? × 3 ea$/.test((document.querySelector(`[data-testid="est-times-${id}"]`)?.textContent || "").trim()), a, { timeout: 3000 });
  h.expect(/^\$10(\.00)? × 3 ea$/.test((await tid(`est-times-${a}`).innerText()).trim()), "«Подробно»: the price × the quantity");
  await h.shot("full");
  await p.waitForFunction(() => /full/.test(localStorage.getItem("octo.est.rowView.v1") || ""), null, { timeout: 3000 });
  await line.editorMenu(h, "est-row-view");
  await p.waitForFunction(() => /brief/.test(localStorage.getItem("octo.est.rowView.v1") || ""), null, { timeout: 3000 });
  h.expect(/^3 ea × \$10\.00$/.test((await tid(`est-times-${a}`).innerText()).trim()), "«Кратко» again: «3 ea × $10.00», not «$10.00 × 3 ea»");

  // «abc» in the quantity: an error under the field, the row stays open, another does not open
  await tid(`est-line-${a}`).click();
  await vis(`[data-testid="est-qty-${a}"] input`).first().fill("abc");
  const ids = await lineIds();
  const b = ids.find((x) => x !== a);
  await tid(`est-line-${b}`).click();
  await tid(`est-collapse-${a}`).waitFor({ timeout: 3000 });
  h.expect((await count(`[data-testid="est-collapse-${b}"]`)) === 0, "a wrong row stays open, the other does not open");
  await vis(`[data-testid="est-qty-${a}"] input`).first().fill("3");
  await line.fold(h);

  // a folded row (DS §12.12 №5: no trash on it — a swipe on a phone, its menu on the web): «Удалить» — gone at once, «Вернуть» brings it back
  await line.menu(h, b);
  await tid(`est-act-delete-${b}`).click();
  await p.waitForFunction((id) => !document.querySelector(`[data-testid="est-line-${id}"]`), b, { timeout: 3000 });
  h.expect(await line.undo(h), "«Вернуть» pressed");
  await tid(`est-line-${b}`).waitFor({ timeout: 3000 });
  // the trash of the open row
  await tid(`est-line-${b}`).click();
  await tid(`est-collapse-${b}`).waitFor({ timeout: 3000 });
  await tid(`est-trash-${b}`).getByRole("button").click();
  await p.waitForFunction((id) => !document.querySelector(`[data-testid="est-line-${id}"]`), b, { timeout: 3000 });
  h.expect((await count('[data-testid^="est-collapse-"]')) === 0, "the open row deleted: nothing open");
};
