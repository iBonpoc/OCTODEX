/**
 * e2e 4403 — the lines with a problem are marked in the estimate editor (founder 14.12: «не открывать каждую позицию»), every view,
 * by testID:
 * - a visible $0 line: the chip «Без цены»; a line without a cost: the chip «Нет себестоимости» (the owner only, no figure);
 *   (quantity 0 cannot be typed by hand — the editor refuses it; that rule is the unit test's, test/lineProblems.test.ts);
 * - one banner per kind with the number — «Позиций без цены: 1», «Без себестоимости: 1» — over «Итого», never over the lines (a phone:
 *   under the last line; from 820: in the totals' column beside the list, one compact line each, the title whole — «Отправить»
 *   stays on the first screen) — a banner that comes or goes moves no row (the redo after #4408);
 * - the banner's button opens the line at the field to fix, the cursor in it, the line on the screen; the line fixed — the chip and
 *   the banner are gone; a phone: at the page's end the last banner's button is over the bottom bar;
 * - «next» by id in the document order (a fixed line does not make it skip one) — the unit test's (test/lineProblems.test.ts);
 * - the technician does not see costs: no cost chip, no cost banner; the price banner stays;
 * - #4415: a line from a measurement at $0 says «Без цены» once (the row's chip; the module's mark steps aside), «Из замера» stays.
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
  // the banner's action: the phone — its button; from 820 the banner is one compact line in the totals' column — a press on the line
  // itself is the action (DS §15.3 «Компактный баннер», the words are in its «⋯»), pressed by its title, away from the «⋯»
  const pressBanner = async (k) => {
    if (h.layout.width < 820) return tid(`est-problem-${k}`).getByRole("button").click();
    return tid(`est-problem-${k}`).click({ position: { x: 60, y: 22 } });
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
  h.expect(/Позиций без цены: 1\b/.test(await tid("est-problem-noPrice").innerText()), "the price banner counts 1");
  h.expect(/Без себестоимости: 1\b/.test(await tid("est-problem-noCost").innerText()), "the cost banner counts 1 ");
  // the banners stand under the lines (390) or beside them (820/1280) — never over a row
  const box = async (id) => (await tid(id).boundingBox());
  const lastRow = await box(`est-line-${b}`);
  const ban = await box("est-problem-noPrice");
  if (h.layout.width < 820) h.expect(ban.y >= lastRow.y + lastRow.height, `the banner is under the last line (${Math.round(ban.y)} ≥ ${Math.round(lastRow.y + lastRow.height)})`);
  else h.expect(ban.x >= lastRow.x + lastRow.width, `the banner is beside the list (${Math.round(ban.x)} ≥ ${Math.round(lastRow.x + lastRow.width)})`);
  if (h.layout.width >= 820) {
    // from 820 each banner is one compact line (two full ones pushed «Отправить» under the first screen — design review of #4403 №2):
    // at the page's top, with both banners, «Отправить» stands whole in the window
    h.expect(ban.height <= 64, `the banner is one compact line from 820 (${Math.round(ban.height)} ≤ 64)`);
    // its title is whole — the count is not cut by a button beside it (`wordsInMenu`: the words are in its «⋯»)
    h.expect(/Позиций без цены: 1/.test(await tid("est-problem-noPrice").innerText()), "the compact title keeps its count");
    // the line leads to the fix: «›» at its right end, both in one column; no «⋯» holding the very press of the line (design review:
    // rules 33 and 34 — the action seen, in one place)
    const chev = async (k) => (await tid(`est-problem-${k}-chevron`).boundingBox());
    const [m1, m2] = [await chev("noPrice"), await chev("noCost")];
    h.expect(Math.abs(m1.x - m2.x) <= 2, `the two «›» stand in one column (${Math.round(m1.x)} / ${Math.round(m2.x)})`);
    h.expect(ban.x + ban.width - (m1.x + m1.width) <= 24, `the «›» is at the banner's right end (${Math.round(ban.x + ban.width - (m1.x + m1.width))} ≤ 24)`);
    h.expect((await tid("est-problem-noPrice").getByRole("button").count()) === 0, "no «⋯» in the compact line: the line itself is the action");
    h.expect(await tid("est-problem-noPrice").evaluate((el) => [...el.querySelectorAll("*")].every((x) => !(x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).textOverflow === "ellipsis"))), "the compact title is not cut with «…»");
    await p.evaluate(() => {
      let e = document.querySelector('[data-testid^="est-line-"]') ?? document.body;
      while (e && !(e.scrollHeight > e.clientHeight + 50)) e = e.parentElement;
      if (e) e.scrollTop = 0;
    });
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const send = await tid("est-bar-send").boundingBox();
    const vh = await p.evaluate(() => innerHeight);
    h.expect(send && send.y + send.height <= vh, `«Отправить» is on the first screen with two banners (${send && Math.round(send.y + send.height)} ≤ ${vh})`);
  }
  await h.shot("marked");
  // a phone: at the end of the page the last banner's button stands whole over the bottom bar («Итого · Готово»), not under it
  if (h.layout.width < 820) {
    await p.evaluate(() => {
      let e = document.querySelector('[data-testid^="est-line-"]') ?? document.body;
      while (e && !(e.scrollHeight > e.clientHeight + 50)) e = e.parentElement;
      if (e) e.scrollTop = e.scrollHeight;
    });
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const btn = await tid("est-problem-noCost").getByRole("button").boundingBox();
    const bar = await tid("ue-save").boundingBox();
    h.expect(btn.y + btn.height <= bar.y, `the last banner's button is over the bar (${Math.round(btn.y + btn.height)} ≤ ${Math.round(bar.y)})`);
  }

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
  await pressBanner("noCost");
  await tid(`est-collapse-${b}`).waitFor({ timeout: 3000 });
  h.expect(await focusedIn(`est-cost-${b}`), "the cursor stands in the cost field of the line");
  // the banner is under the lines: the line it opened is brought onto the screen (its head in the window)
  await p.waitForFunction((id) => { const r = document.querySelector(`[data-testid="est-collapse-${id}"]`)?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight; }, b, { timeout: 3000 });
  await vis(`[data-testid="est-cost-${b}"] input`).first().fill("12");
  await fold();
  h.expect((await count(`[data-testid="est-nocost-${b}"]`)) === 0, "cost typed: the chip is gone");
  h.expect((await count(`[data-testid="est-problem-noCost"]`)) === 0, "cost typed: the banner is gone");

  // the price banner's button: the price field
  await pressBanner("noPrice");
  await tid(`est-collapse-${a}`).waitFor({ timeout: 3000 });
  h.expect(await focusedIn(`est-price-${a}`), "the cursor stands in the price field of the line");
  await vis(`[data-testid="est-price-${a}"] input`).first().fill("30");
  await fold();
  h.expect((await count(`[data-testid="est-problem-noPrice"]`)) === 0, "price typed: the banner is gone");
  await h.shot("fixed");

  // from 820, two lines without a cost: the compact line says which one the press opens — «1 из 2», then «2 из 2» (design review)
  if (h.layout.width >= 820) {
    await add("Elbows (тестовые)", 3, 15);
    await add("Straps (тестовые)", 6, 4);
    await tid("est-problem-noCost-count").waitFor({ timeout: 3000 });
    h.expect(/1 из 2/.test(await tid("est-problem-noCost-count").innerText()), "the compact line: «1 из 2»");
    await h.shot("count");
    await pressBanner("noCost");
    await p.waitForFunction(() => /2 из 2/.test(document.querySelector('[data-testid="est-problem-noCost-count"]')?.innerText ?? ""), null, { timeout: 3000 });
    h.expect(true, "after a press the next one: «2 из 2»");
    await fold();
  }

  // #4415 (founder 15.12: «А зачем тут дважды надпись?»): a line from a measurement at $0 — «Без цены» ONCE on the row (the row's
  // chip), «Из замера» stays beside it
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), "octo.db.v5");
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  const doc = JSON.parse(JSON.stringify(base.doc));
  doc.options = [{ ...doc.options[0], lines: [
    { id: "l-4415", group: "material", name: "Outlet 3x4", quantity: "2", unit: "ea", unitPriceCents: 0, unitCostCents: 300, source: { module: "gutters", key: "k.outlet", noPrice: true } },
  ] }];
  const eid = "e-4415";
  raw.db.estimates.push({ ...base, id: eid, number: "EST-4415", title: "4415", status: "draft", approval: undefined, countersign: undefined, doc });
  await h.seed("octo.db.v5", raw);
  await h.go(`/estimate/new?id=${eid}`);
  await tid("est-line-l-4415").waitFor({ timeout: 8000 });
  const rowText = await tid("est-line-l-4415").innerText();
  const said = (rowText.match(/Без цены/g) ?? []).length;
  h.expect(said === 1, `#4415 the line from a measurement says «Без цены» once (${said}: ${rowText.replace(/\n/g, " | ")})`);
  h.expect((await count(`[data-testid="est-noprice-l-4415"]`)) === 1, "#4415 the one «Без цены» is the row's chip");
  h.expect((await count(`[data-testid="ue-line-mark-module-l-4415"]`)) > 0, "#4415 «Из замера» stays");
  await h.shot("from-measure");
};
