/**
 * e2e 4403 — the lines with a problem are marked in the estimate editor (founder 14.12: «не открывать каждую позицию»), every view,
 * by testID:
 * - a visible $0 line: the chip «Без цены»; a line without a cost: the chip «Нет себестоимости» (the owner only, no figure);
 *   (quantity 0 cannot be typed by hand — the editor refuses it; that rule is the unit test's, test/lineProblems.test.ts);
 * - over the lines: one banner per kind with the number — «Строк без цены: 1», «Без себестоимости: 1»;
 * - the banner's button opens the line at the field to fix, the cursor in it; the line fixed — the chip and the banner are gone;
 * - the technician does not see costs: no cost chip, no cost banner; the price banner stays.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const count = (sel) => p.locator(sel).count();
  const idOfOpen = async () => (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  const fold = async () => {
    await vis('[data-testid^="est-collapse-"]').first().getByRole("button").click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-collapse-"]').length === 0, null, { timeout: 3000 });
  };
  const add = async (name, qty, price, cost) => {
    await tid("est-add-new").getByRole("button").click();
    const id = await idOfOpen();
    await vis(`[data-testid="est-name-${id}"] input`).first().fill(name);
    await vis(`[data-testid="est-qty-${id}"] input`).first().fill(String(qty));
    await vis(`[data-testid="est-price-${id}"] input`).first().fill(String(price));
    if (cost !== undefined) await vis(`[data-testid="est-cost-${id}"] input`).first().fill(String(cost));
    await p.keyboard.press("Tab");
    await fold().catch(async (e) => { throw new Error(`fold of «${name}»: ${e.message.split("\n")[0]} — open: ${await vis('[data-testid^="est-collapse-"]').count()}`); });
    return id;
  };
  const focusedIn = (id) => p.evaluate((x) => !!document.activeElement?.closest(`[data-testid="${x}"]`), id);

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  const a = await add("Haul-away (тестовые)", 2, 0, 140); // no price
  const b = await add("Hangers (тестовые)", 4, 25); // no cost

  await tid(`est-noprice-${a}`).waitFor({ timeout: 3000 });
  h.expect(/Без цены/.test(await tid(`est-noprice-${a}`).innerText()), "the $0 line carries «Без цены»");
  await tid(`est-nocost-${b}`).waitFor({ timeout: 3000 });
  h.expect(/Нет себестоимости/.test(await tid(`est-nocost-${b}`).innerText()), "the line without a cost carries «Нет себестоимости»");
  h.expect(!/\$/.test(await tid(`est-nocost-${b}`).innerText()), "the cost chip has no figure of the cost (DS §8.3)");
  h.expect((await count(`[data-testid="est-nocost-${a}"]`)) === 0, "a line with a cost has no cost chip");
  h.expect(/Строк без цены: 1\b/.test(await tid("est-problem-noPrice").innerText()), "the price banner counts 1");
  h.expect(/Без себестоимости: 1\b/.test(await tid("est-problem-noCost").innerText()), "the cost banner counts 1 ");
  await h.shot("marked");

  // the technician: no cost chip, no cost banner; the price banner stays
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid(`est-line-${a}`).waitFor({ timeout: 8000 });
  h.expect((await count(`[data-testid^="est-nocost-"], [data-testid="est-problem-noCost"]`)) === 0, "the technician: nothing about costs");
  h.expect((await count(`[data-testid="est-problem-noPrice"]`)) > 0, "the technician still sees the price banner");
  await h.seed("octo.role.v1", "director");
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-problem-noCost").waitFor({ timeout: 8000 });

  // the cost banner's button: the line opens, the cursor in its cost; typed → the chip and the banner go
  await tid("est-problem-noCost").getByRole("button").click();
  await tid(`est-collapse-${b}`).waitFor({ timeout: 3000 });
  h.expect(await focusedIn(`est-cost-${b}`), "the cursor stands in the cost field of the line");
  await vis(`[data-testid="est-cost-${b}"] input`).first().fill("12");
  await fold();
  h.expect((await count(`[data-testid="est-nocost-${b}"]`)) === 0, "cost typed: the chip is gone");
  h.expect((await count(`[data-testid="est-problem-noCost"]`)) === 0, "cost typed: the banner is gone");

  // the price banner's button: the price field
  await tid("est-problem-noPrice").getByRole("button").click();
  await tid(`est-collapse-${a}`).waitFor({ timeout: 3000 });
  h.expect(await focusedIn(`est-price-${a}`), "the cursor stands in the price field of the line");
  await vis(`[data-testid="est-price-${a}"] input`).first().fill("30");
  await fold();
  h.expect((await count(`[data-testid="est-problem-noPrice"]`)) === 0, "price typed: the banner is gone");
  await h.shot("fixed");
};
