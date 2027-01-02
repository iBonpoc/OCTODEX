/**
 * e2e 4403 — the lines with a problem are marked in the estimate editor (founder 14.12: «не открывать каждую позицию»), every view,
 * by testID:
 * - a visible $0 line whose item has a price (#5571): the chip «Нет цены»; a line without a cost: the chip «Нет себестоимости» (the owner only, no figure);
 *   (quantity 0 cannot be typed by hand — the editor refuses it; that rule is the unit test's, test/lineProblems.test.ts);
 * - one banner names both troubles, each on its line (#5562): «Нет цены: 1» / «Нет себестоимости: 1», «Исправить» at the right; the technician — the price only;
 *   a phone — in the bottom bar over the buttons; from 820 — over «Итого», one line;
 * - a press on it opens the line at the price, the cursor in it, the line on the screen; the price typed — the chip and «Нет цены» go;
 * - «next» by id in the document order (a fixed line does not make it skip one) — the unit test's (test/lineProblems.test.ts);
 * - the technician does not see costs: no cost chip; the price line stays;
 * - #4415: a line from a measurement at $0 says «Нет цены» once (the row's chip; the module's mark steps aside), «Из замера» stays.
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
    await require("../estimateLine.cjs").press(h, "new");
    const id = await idOfOpen();
    await vis(`[data-testid="est-name-${id}"] textarea`).first().fill(name);
    await vis(`[data-testid="est-qty-${id}"] input`).first().fill(String(qty));
    await vis(`[data-testid="est-price-${id}"] input`).first().fill(String(price));
    if (cost !== undefined) await vis(`[data-testid="est-cost-${id}"] input`).first().fill(String(cost));
    await p.keyboard.press("Tab");
    await fold().catch(async (e) => { throw new Error(`fold of «${name}»: ${e.message.split("\n")[0]} — open: ${await vis('[data-testid^="est-collapse-"]').count()}`); });
    return id;
  };
  const pressBanner = async () => tid("est-problems-action").getByRole("button").click();
  const focusedIn = (id) => p.evaluate((x) => !!document.activeElement?.closest(`[data-testid="${x}"]`), id);

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  const a = await require("../estimateLine.cjs").addFromList(h, "Haul-away (тестовые)", 0, 140, 2); // no price: its item of the price list has one (#5571)
  const b = await add("Hangers (тестовые)", 4, 25); // no cost

  await tid(`est-noprice-${a}`).waitFor({ timeout: 3000 });
  h.expect(/Нет цены/.test(await tid(`est-noprice-${a}`).innerText()), "the $0 line carries «Нет цены»");
  await tid(`est-nocost-${b}`).waitFor({ timeout: 3000 });
  h.expect(/Нет себестоимости/.test(await tid(`est-nocost-${b}`).innerText()), "the line without a cost carries «Нет себестоимости»");
  h.expect(!/\$/.test(await tid(`est-nocost-${b}`).innerText()), "the cost chip has no figure of the cost (DS §8.3)");
  h.expect((await count(`[data-testid="est-nocost-${a}"]`)) === 0, "a line with a cost has no cost chip");
  const both = (await tid("est-problems").innerText()).replace(/\s+/g, " ");
  h.expect(/Нет цены: 1\b/.test(both) && /Нет себестоимости: 1\b/.test(both), `the line names both troubles (${both})`);
  // the line is whole and small: nothing cut with «…», and from 820 «Отправить» stays on the first screen under it
  h.expect(await tid("est-problems").evaluate((el) => [...el.querySelectorAll("*")].every((x) => !(x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).textOverflow === "ellipsis"))), "the line is not cut with «…»");
  if (h.layout.width >= 820) {
    await p.evaluate(() => {
      let e = document.querySelector('[data-testid^="est-line-"]') ?? document.body;
      while (e && !(e.scrollHeight > e.clientHeight + 50)) e = e.parentElement;
      if (e) e.scrollTop = 0;
    });
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const send = await tid("est-bar-send").boundingBox();
    const vh = await p.evaluate(() => innerHeight);
    h.expect(send && send.y + send.height <= vh, `«Отправить» is on the first screen with the line (${send && Math.round(send.y + send.height)} ≤ ${vh})`);
  }
  await h.shot("marked");
  // the technician: no cost chip, no cost banner; the price banner stays
  // #5571: it has saved itself — the address is this estimate's now
  const own = await require("../estimateLine.cjs").made(h);
  await h.seed("octo.role.v1", "tech");
  await h.go(own);
  await tid(`est-line-${a}`).waitFor({ timeout: 8000 });
  h.expect((await count(`[data-testid^="est-nocost-"]`)) === 0, "the technician: nothing about costs");
  await tid("est-problems").waitFor({ timeout: 3000 });
  h.expect(/Нет цены: 1/.test(await tid("est-problems").innerText()) && !/себестоимост/i.test(await tid("est-problems").innerText()), "the technician: the price only, nothing about the cost");
  await h.seed("octo.role.v1", "director");
  await h.go(own);
  await tid("est-problems").waitFor({ timeout: 8000 });

  // the banner's button: the price field of the line
  await pressBanner();
  await tid(`est-collapse-${a}`).waitFor({ timeout: 3000 });
  await p.waitForFunction((x) => !!document.activeElement?.closest(`[data-testid="${x}"]`), `est-price-${a}`, { timeout: 4000 });
  h.expect(await focusedIn(`est-price-${a}`), "the cursor stands in the price field of the line");
  await p.waitForFunction((id) => { const r = document.querySelector(`[data-testid="est-collapse-${id}"]`)?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight; }, a, { timeout: 3000 });
  await vis(`[data-testid="est-price-${a}"] input`).first().fill("30");
  await fold();
  h.expect(!/Нет цены/.test(await tid("est-problems").innerText()) && /Нет себестоимости: 1/.test(await tid("est-problems").innerText()), "price typed: only the cost is left in the line");
  await h.shot("fixed");

  // #4415 (founder 15.12: «А зачем тут дважды надпись?»): a line from a measurement at $0 — «Нет цены» ONCE on the row (the row's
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
  await require("../estimateLine.cjs").open(h, eid);
  await tid("est-line-l-4415").waitFor({ timeout: 8000 });
  const rowText = await tid("est-line-l-4415").innerText();
  const said = (rowText.match(/Нет цены/g) ?? []).length;
  h.expect(said === 1, `#4415 the line from a measurement says «Нет цены» once (${said}: ${rowText.replace(/\n/g, " | ")})`);
  h.expect((await count(`[data-testid="est-noprice-l-4415"]`)) === 1, "#4415 the one «Нет цены» is the row's chip");
  h.expect((await count(`[data-testid="ue-line-mark-module-l-4415"]`)) > 0, "#4415 «Из замера» stays");
  await h.shot("from-measure");
};
