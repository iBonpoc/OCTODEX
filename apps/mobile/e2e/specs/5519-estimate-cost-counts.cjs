/**
 * e2e 5519 — #5146, the founder's words of 26.12 («если я вписал себестоимость… оно сразу уже должно пересчитывать всю смету»):
 * a position with a cost and no price (salaries, ads) is an expense and is taken from the profit AT ONCE — the client sees the line or
 * not, the field still has the focus; its section says «Расходы $…», never «Убыток»; the line says «расход».
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const says = (id, re, why) => p.waitForFunction(([i, r]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => new RegExp(r).test(e.innerText.replace(/\s+/g, " "))), [id, re.source], { timeout: 5000 }).catch(async () => h.expect(false, `${why} (${await flat(id)})`));

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), "octo.db.v5");
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  const L = (id, unitPriceCents, unitCostCents, sectionId) => ({ id, group: "service", name: `Line ${id}`, quantity: "1", unit: "ea", unitPriceCents, sectionId, ...(unitCostCents === undefined ? {} : { unitCostCents }) });
  const doc = JSON.parse(JSON.stringify(base.doc));
  doc.settings = { ...doc.settings, discount: null };
  doc.options = [{ ...doc.options[0], sections: [{ id: "g", title: "Gutters" }, { id: "x", title: "Office" }], lines: [L("mat", 183593, 70433, "g"), L("pay", 0, undefined, "x"), L("ads", 0, 25000, "x")] }];
  raw.db.estimates.push({ ...base, id: "e-5519", number: "EST-5519", title: "5519", status: "draft", approval: undefined, countersign: undefined, doc });
  await h.seed("octo.db.v5", raw);
  await require("../estimateLine.cjs").open(h, "e-5519");
  await tid("est-line-ads").waitFor({ timeout: 8000 });

  // an expense the client still sees: counted, and the line says so; typed by hand, it asks for no price (#5571)
  await says("est-sum-ads", /^−\$250\.00$/, "the line says its expense");
  h.expect(!/Нет цены/.test(await flat("est-line-ads")), "an expense asks for no price");
  await says("est-tot-profit", /^Прибыль до \$881\.60$/, "the ads are taken off, the salary has no cost yet");
  await says("est-own-missing", /Нет себестоимости: 1$/, "and it says so");

  // the cost typed: the totals change while the field is in focus
  await tid("est-line-pay").click();
  const cost = p.locator('[data-testid="est-cost-pay"] input').locator("visible=true").first();
  await cost.fill("800");
  await says("est-tot-profit", /^Прибыль \$81\.60 \(4%\)$/, "typed — counted at once");
  h.expect(await cost.evaluate((e) => e === document.activeElement), "the field still has the focus");
  await says("est-profit-wait-pay", /Расход уже вычтен из прибыли сметы/, "the open line says what became of the cost");
  await require("../estimateLine.cjs").fold(h);

  await says("est-tot-revenue", /Выручка \$1,835\.93/, "what the client pays");
  await says("est-own-service", /^Другие расходы −\$1,754\.33$/, "all the costs");
  await tid("est-own-sections").click();
  await says("est-tot-profit", /\$81\.60/, "what is left");
  const sec = await flat("est-own-sec-x");
  h.expect(/Расходы \$1,050\.00/.test(sec) && !/Убыток|наценка|маржа/i.test(sec), `a section of expenses (${sec})`); // i18n-old: ok — these words must be gone
  await tid("est-own-sec-x").scrollIntoViewIfNeeded();
  await h.shot("own");
};
