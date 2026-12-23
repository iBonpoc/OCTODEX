/**
 * e2e 4454 — rule 33 (#4454): from 820 the problem banners of the estimate editor are one compact line, their «what to do» only for
 * the screen reader. So the line a banner opens says it under the field it opens at: under «Цена» — «Поставьте цену — без неё смету не
 * отправить. Деталь не нужна — количество 0.», under the row of «Себестоимость» — «Укажите себестоимость…». The words stay while the line is open (the
 * first digit does not jump the fields), gone when it closes; opened again by hand — no words. A phone: the full banner says it — no
 * words in the line. Every view, by testID.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const count = (sel) => vis(sel).count();
  const wide = h.layout.width >= 820;
  const idOfOpen = async () => (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  const fold = async () => {
    await vis('[data-testid^="est-collapse-"]').first().getByRole("button").click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-collapse-"]').length === 0, null, { timeout: 3000 });
  };
  const add = async (name, qty, price, cost) => {
    await tid("est-add-new").getByRole("button").click();
    const id = await idOfOpen();
    // С3: a line opened by hand is $0 until its price is typed — no words under its price
    h.expect((await count(`[data-testid="est-hint-price-${id}"]`)) === 0, "a new line opened by hand: no words under «Цена»");
    await vis(`[data-testid="est-name-${id}"] input`).first().fill(name);
    await vis(`[data-testid="est-qty-${id}"] input`).first().fill(String(qty));
    await vis(`[data-testid="est-price-${id}"] input`).first().fill(String(price));
    if (cost !== undefined) await vis(`[data-testid="est-cost-${id}"] input`).first().fill(String(cost));
    await p.keyboard.press("Tab");
    await fold();
    return id;
  };
  // the field and its words measured at one moment (the banner scrolls the line into view — two calls would see two scrolls)
  const under = (field, hint) =>
    p.evaluate(([f, w]) => {
      const vis = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((x) => x.getClientRects().length);
      const a = vis(f).getBoundingClientRect();
      const b = vis(w).getBoundingClientRect();
      return { gap: Math.round(b.top - a.bottom), h: Math.round(b.height) };
    }, [field, hint]);
  const pressBanner = async (k) => (wide ? tid(`est-problem-${k}`).click({ position: { x: 60, y: 22 } }) : tid(`est-problem-${k}`).getByRole("button").click());

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await tid("est-add-new").waitFor({ timeout: 8000 });
  const a = await add("Haul-away (тестовые)", 2, 0, 140); // no price
  const b = await add("Hangers (тестовые)", 4, 25); // no cost
  await tid("est-problem-noPrice").waitFor({ timeout: 3000 });

  // С1: the price banner opens the line at «Цена» — from 820 the words under the price field
  await pressBanner("noPrice");
  await tid(`est-collapse-${a}`).waitFor({ timeout: 3000 });
  if (wide) {
    const hint = tid(`est-hint-price-${a}`);
    await hint.waitFor({ timeout: 3000 });
    h.expect(/смету не отправить/.test(await hint.innerText()) && /количество 0/.test(await hint.innerText()), "under «Цена»: what to do — a price, or quantity 0");
    const m = await under(`est-price-${a}`, `est-hint-price-${a}`);
    h.expect(m.gap >= -1 && m.gap <= 40, `the words stand right under the price field (gap ${m.gap})`);
    h.expect(m.h <= 60, `a quiet caption, not a block (${m.h} ≤ 60)`);
    await h.shot("price-hint");
  } else {
    // С2: a phone — the full banner says it under the list; not twice
    h.expect((await count(`[data-testid="est-hint-price-${a}"]`)) === 0, "a phone: no words in the line");
    h.expect(/количество 0/.test(await tid("est-problem-noPrice").innerText()), "a phone: the full banner says what to do");
  }
  await fold();

  // С1б: the cost banner opens the line at «Себестоимость» — from 820 the words under the cost field
  await pressBanner("noCost");
  await tid(`est-collapse-${b}`).waitFor({ timeout: 3000 });
  if (wide) {
    const hint = tid(`est-hint-cost-${b}`);
    await hint.waitFor({ timeout: 3000 });
    h.expect(/Укажите себестоимость/.test(await hint.innerText()), "under «Себестоимость»: what to do — enter the cost");
    const m = await under(`est-cost-${b}`, `est-hint-cost-${b}`);
    h.expect(m.gap >= -1 && m.gap <= 40, `the words stand right under the cost field (gap ${m.gap})`);
    // under the whole row, as the price's (design review 2) — from the row's left edge, «Вид»'s
    const col = await p.evaluate((id) => {
      const vis = (x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].find((e) => e.getClientRects().length).getBoundingClientRect();
      return Math.round(vis(`est-hint-cost-${id}`).left - vis(`est-kind-${id}`).left);
    }, b);
    h.expect(Math.abs(col) <= 4, `the words start at the row's left edge (${col})`);
    await h.shot("cost-hint");
    // the first digit typed does not jump the fields: the words stay while the line is open
    // the banner scrolls the line into view smoothly: measure only when it stands still (10 frames in a row)
    await p.evaluate((id) => new Promise((resolve) => {
      const y = () => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((x) => x.getClientRects().length).getBoundingClientRect().top;
      let last = y(), still = 0;
      const tick = () => { const now = y(); still = Math.abs(now - last) < 0.5 ? still + 1 : 0; last = now; if (still >= 10) resolve(); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }), `est-kind-${b}`);
    const before = await tid(`est-kind-${b}`).boundingBox();
    await vis(`[data-testid="est-cost-${b}"] input`).first().fill("12");
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    h.expect((await count(`[data-testid="est-hint-cost-${b}"]`)) === 1, "cost typed: the words stay while the line is open");
    const after = await tid(`est-kind-${b}`).boundingBox();
    h.expect(Math.abs(after.y - before.y) <= 1, `«Вид» did not move (${Math.round(before.y)} → ${Math.round(after.y)})`);
    await fold();
    // opened again by hand — no words
    await tid(`est-line-${a}`).getByText("Haul-away (тестовые)").first().click();
    await tid(`est-collapse-${a}`).waitFor({ timeout: 3000 });
    h.expect((await count(`[data-testid="est-hint-price-${a}"]`)) === 0, "a line opened again by hand: no words");
  } else {
    h.expect((await count(`[data-testid="est-hint-cost-${b}"]`)) === 0, "a phone: no words in the line");
  }
  await fold();
};
