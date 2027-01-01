/**
 * e2e 5169 — #5146, the founder's words of 23.12, every view, by testID:
 * - the bottom of EVERY line, folded and open: «Прибыль $30.00 (23%)» (#5516) ($100 with the tax → $130), the quantity
 *   counts; below the cost — «Убыток»; nothing to count — what is missing, each thing once; on 390 the profit is one line;
 * - an open line with no price or cost: the empty field asks for it — the triangle inside (`-attention`), the words only for the
 *   screen reader, the field no taller; a number typed — it goes; the price stands empty, not «0.00», the sum is «—»;
 * - «Нет цены: 1» / «Нет себестоимости: 2» over the buttons, the row ~56 (#5562): the press goes to the line with no price first, «Далее» — to the cost of
 *   the same line, then to the next line; only the cost missing does not stop the send;
 * - the technician and «Экран для клиента»: no profit, no word about a cost.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const count = (sel) => vis(sel).count();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const input = (f, id) => vis(`[data-testid="est-${f}-${id}"] input`).first();
  const focused = (f, id) => p.waitForFunction((x) => !!document.activeElement?.closest(`[data-testid="${x}"]`), `est-${f}-${id}`, { timeout: 4000 });
  const line = require("../estimateLine.cjs");

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), "octo.db.v5");
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  const L = (id, quantity, unitPriceCents, unitCostCents) => ({ id, group: "material", name: `Line ${id}`, quantity, unit: "ea", unitPriceCents, ...(unitCostCents === undefined ? {} : { unitCostCents }) });
  const doc = JSON.parse(JSON.stringify(base.doc));
  // «none»: its price is forgotten — the item of the price list has one (#5571)
  raw.db.catalog.push({ id: "i5169", kind: "service", name: "Item 5169", unit: "ea", priceCents: 500 });
  // «nocost» stands ABOVE «none»: the way still starts at the line with no price
  doc.options = [{ ...doc.options[0], sections: undefined, lines: [L("nocost", "2", 4850), { ...L("none", "24", 0), catalogItemId: "i5169" }, L("full", "1", 13000, 10000), L("three", "3", 13000, 10000), L("loss", "2", 8000, 9500)] }];
  raw.db.estimates.push({ ...base, id: "e-5169", number: "EST-5169", title: "5169", status: "draft", approval: undefined, countersign: undefined, doc });
  await h.seed("octo.db.v5", raw);
  await h.go("/estimate/new?id=e-5169");
  await tid("est-line-full").waitFor({ timeout: 8000 });

  /* folded: the figures, the loss, what is missing */
  h.expect((await flat("est-profit-full")).endsWith("Прибыль $30.00 (23%)") && !/наценка|маржа/i.test(await flat("est-line-full")), `$100 → $130 (${await flat("est-profit-full")})`); // i18n-old: ok — these words must be gone
  h.expect(/Прибыль \$90\.00/.test(await flat("est-profit-three")), `three of them (${await flat("est-profit-three")})`);
  h.expect((await flat("est-profit-loss")).endsWith("Убыток −$30.00 (−19%)"), `sold below the cost (${await flat("est-profit-loss")})`);
  h.expect((await tid("est-profit-full").boundingBox()).height < 24, "the profit is one line");
  h.expect((await count('[data-testid="est-profit-none"], [data-testid="est-profit-nocost"]')) === 0, "nothing to count: no figures");
  const none = await flat("est-line-none");
  h.expect((none.match(/Нет цены/g) || []).length === 1 && (none.match(/Нет себестоимости/g) || []).length === 1 && !/\$0\.00/.test(none), `each missing thing once, no $0.00 (${none})`);
  h.expect((await flat("est-sum-none")) === "—", `no price: the sum is «—» (${await flat("est-sum-none")})`);
  const both = await flat("est-problems");
  h.expect(/Нет цены: 1/.test(both) && /Нет себестоимости: 2/.test(both), `both troubles over the buttons (${both})`);
  h.expect((await tid("est-problems").boundingBox()).height <= 64, "the row ~56 over the buttons, two lines (#5562)");
  h.expect((await tid("est-missing-none").boundingBox()).height < 24, "what is missing is one line");
  await h.shot("list");
  // the folded line read aloud: the name, the sum, the profit or what is missing
  const heard = (id) => tid(`est-line-${id}`).getAttribute("aria-label");
  h.expect((await heard("full")) === "Line full, $130.00, Прибыль $30.00 (23%)", `heard: the profit (${await heard("full")})`);
  h.expect((await heard("none")) === "Line none, Нет цены, Нет себестоимости", `heard: what is missing (${await heard("none")})`);

  /* the way: no price first, then the cost of the same line, then the next line */
  await tid("est-problems-action").getByRole("button").click();
  await focused("price", "none");
  h.expect((await input("price", "none").inputValue()) === "", "no price: the field is empty, not «0.00»");
  await tid("est-price-none-attention").waitFor({ timeout: 3000 });
  await tid("est-cost-none-attention").waitFor({ timeout: 3000 });
  h.expect(/Впишите цену/.test(await input("price", "none").getAttribute("aria-label")) && /Впишите себестоимость/.test(await input("cost", "none").getAttribute("aria-label")), "the screen reader hears what to type");
  h.expect(!/Впишите/.test(await flat("est-line-none")), "no words under the fields");
  const [fb, ib] = [await tid("est-price-none").boundingBox(), await tid("est-price-none-attention").boundingBox()];
  const inp = await input("price", "none").boundingBox();
  h.expect(fb.height <= 46 && ib.x + ib.width <= fb.x + fb.width && inp.x + inp.width <= ib.x, `the triangle is inside, at the right end, after the input (${Math.round(inp.x + inp.width)} ≤ ${Math.round(ib.x)}), the field ${Math.round(fb.height)}`);
  h.expect((await count('[data-testid="est-profit-wait-none"]')) === 1, "the bottom says what the profit waits for");
  await h.shot("empty");
  const places = () => p.evaluate(() => ["name", "qty", "price", "kind", "cost"].map((f) => { const e = [...document.querySelectorAll(`[data-testid^="est-${f}-none"]`)].find((x) => x.offsetParent); const r = e.getBoundingClientRect(); return `${f} ${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.height)}`; }).join(" · "));
  // the way to the field scrolls the page: measure when it stands still (10 frames in a row)
  await p.evaluate(() => new Promise((done) => {
    const y = () => [...document.querySelectorAll('[data-testid="est-price-none"]')].find((x) => x.offsetParent).getBoundingClientRect().top;
    let last = y(), still = 0;
    const tick = () => { const now = y(); still = Math.abs(now - last) < 0.5 ? still + 1 : 0; last = now; if (still >= 10) done(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }));
  const was = await places();
  await input("price", "none").fill("5");
  await p.waitForFunction(() => !document.querySelector('[data-testid="est-price-none-attention"]'), null, { timeout: 3000 });
  h.expect((await count('[data-testid="est-cost-none-attention"]')) === 1, "the price typed: only the cost is asked for");
  h.expect((await places()) === was, `the first digit moves no field (${was} → ${await places()})`);
  // … nor does the save that follows it by itself: the header's state changes its words («сохранено вчера» → «сохраняем» → «сохранено», #5571), not its height
  // (#5381; red before: the state took a second line at 390 and every field went 7 down)
  if (h.layout.width < 820) await p.waitForFunction(() => /· (сохраняем|сохранено)(?! [^ ])/.test([...document.querySelectorAll('[data-testid="screen-head"]')].find((x) => x.offsetParent)?.textContent ?? ""), null, { timeout: 5000 });
  else await p.waitForFunction(() => (localStorage.getItem("octo.drafts.v1.demo") || "").length > 2, null, { timeout: 5000 });
  h.expect((await places()) === was, `the save by itself moves no field (${was} → ${await places()})`);
  await p.keyboard.press("Enter");
  await focused("cost", "none");
  await input("cost", "none").fill("0");
  await p.waitForFunction(() => !document.querySelector('[data-testid="est-cost-none-attention"]'), null, { timeout: 3000 });
  h.expect((await flat("est-profit-none")).endsWith("Прибыль $120.00 (100%)"), `$0 is a cost on purpose: all profit (${await flat("est-profit-none")})`);
  await p.keyboard.press("Enter");
  await focused("cost", "nocost");
  h.expect(/Нет себестоимости: 1\b/.test(await flat("est-problems")) && !/Нет цены/.test(await flat("est-problems")), `only the cost is left (${await flat("est-problems")})`);
  await line.fold(h);
  h.expect((await tid("est-bar-send").getAttribute("aria-disabled")) !== "true", "a missing cost does not stop the send");

  /* open and full */
  await tid("est-line-full").click();
  await tid("est-collapse-full").waitFor({ timeout: 3000 });
  h.expect(/Прибыль \$30\.00 \(23%\)/.test(await flat("est-profit-full")) && (await count('[data-testid="est-price-full-attention"], [data-testid="est-cost-full-attention"]')) === 0, "open: the same figures, no field asks");
  await h.shot("full");
  await line.fold(h);

  /* «Как увидит клиент» (its own e2e: 5375) and the technician: nothing of ours */
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").waitFor({ timeout: 3000 });
  h.expect(!/прибыль|наценка|маржа|себестоимост|убыток/i.test(await tid("est-client-view").innerText()) && (await vis('[data-testid="est-client-view"] [data-testid^="est-profit-"], [data-testid="est-client-view"] [data-testid="est-tot-own"]').count()) === 0, "«Как увидит клиент»: no profit, no cost"); // i18n-old: ok — these words must be gone
  // #5294: the technician opens in the editor only an estimate he made himself
  const his = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  his.db.estimates.find((e) => e.id === "e-5169").createdBy = his.db.me;
  await h.seed("octo.db.v5", his);
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/new?id=e-5169");
  await tid("est-line-full").waitFor({ timeout: 8000 });
  h.expect((await count('[data-testid^="est-profit-"], [data-testid^="est-nocost-"]')) === 0, "the technician: no profit, no missing cost");
  h.expect(!/прибыль|наценка|маржа|себестоимост/i.test(await vis('[data-testid^="est-line-"]').allInnerTexts().then((x) => x.join(" "))), "the technician: no such words in the lines"); // i18n-old: ok — these words must be gone
  h.expect(!/прибыль|себестоимост/i.test(await heard("full")), "the technician: nothing of it aloud");

  /* long words are read whole (design review): the name, «кол-во × цена», a variant and its difference, the cost's label */
  await h.seed("octo.role.v1", "director");
  const long = JSON.parse(JSON.stringify(doc));
  const two = (id, x) => ({ ...L(`${id}1`, "186", 1450, 610), name: "Seamless gutter 6 in K-style · Aluminum .032 · Royal Brown", ...x });
  long.options = [
    { ...doc.options[0], id: "g", name: "Good", recommended: undefined, lines: [two("g", { unitPriceCents: 1000 })] },
    { ...doc.options[0], id: "b", name: "Better with leaf guards and new downspouts", recommended: true, lines: [two("b"), { ...L("opt", "120", 860, 500), name: "Leaf guard upgrade", optional: true }] },
  ];
  raw.db.estimates.push({ ...base, id: "e-5169l", number: "EST-5170", title: "5170", status: "draft", approval: undefined, countersign: undefined, doc: long });
  await h.seed("octo.db.v5", raw);
  if (h.layout.width < 820) await p.setViewportSize({ width: 375, height: 844 });
  await h.go("/estimate/new?id=e-5169l");
  await tid("est-line-b1").waitFor({ timeout: 8000 });
  const cut = (sel) => p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length).flatMap((e) => [e, ...e.querySelectorAll("*")]).filter((x) => x.scrollHeight > x.clientHeight + 2 && getComputedStyle(x).webkitLineClamp !== "none" || (x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).textOverflow === "ellipsis")).map((x) => x.textContent), sel);
  const lost = await cut('[data-testid^="est-title-"], [data-testid^="est-times-"], [data-testid^="est-var-total-"]');
  h.expect(!lost.length, `nothing cut in the lines and the variants (${lost.join(" / ")})`);
  h.expect(/дороже Good/.test(await flat("est-var-gap-b")), "the variant says how much dearer it is");
  const star = await tid("est-var-rec-b").locator("svg").first().boundingBox();
  h.expect(star.width >= 11, `the star keeps its size (${star.width})`);
  await h.shot("long");
  await tid("est-line-b1").click();
  await tid("est-cost-b1").waitFor({ timeout: 3000 });
  await p.waitForFunction(() => {
    const r = (x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].find((e) => e.offsetParent)?.getBoundingClientRect();
    const [a, b] = [r("est-kind-b1-button"), r("est-cost-b1")];
    return a && b && Math.abs(a.bottom - b.bottom) <= 2;
  }, null, { timeout: 3000 });
  // #5481: the label stands on the field's frame — «Себестоимость», whole even at 375
  const label = tid("est-cost-b1-label");
  const got = await label.evaluate((x) => ({ t: x.textContent, need: x.scrollWidth, have: x.clientWidth, field: x.parentElement.getBoundingClientRect().width }));
  h.expect(got.t === "Себестоимость" && got.need <= got.have + 1, `«Себестоимость» is whole (${JSON.stringify(got)})`);
  await h.shot("long-open");
};
