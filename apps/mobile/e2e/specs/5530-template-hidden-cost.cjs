/**
 * e2e 5530 — #5516, four mistakes of the catalog and the templates. Every view:
 * С1. ДАНО услуга с себестоимостью и без цены КОГДА она добавлена из каталога ТОГДА позиция «Скрыто от клиента», себестоимость посчитана;
 * С2. ДАНО шаблон: скрытая позиция с себестоимостью, а у позиции каталога теперь есть цена и нет себестоимости КОГДА смета из шаблона
 *     ТОГДА позиция скрыта, итог клиента без неё, себестоимость — из шаблона;
 * С3. ДАНО услуга КОГДА в «Себестоимость» вписан 0 ТОГДА он сохранён и виден при открытии; поле стёрто — себестоимости нет.
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const says = (id, text, why) => p.waitForFunction(([i, x]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.offsetParent && e.innerText.replace(/\s+/g, " ").trim() === x), [id, text], { timeout: 8000 }).catch(async () => h.expect(false, `${why}: «${text}» (${await flat(id)})`));
  const item = (id) => p.evaluate(([k, i]) => JSON.parse(localStorage.getItem(k)).db.catalog.find((x) => x.id === i), [KEY, id]);

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.catalog.push({ id: "c-ads", kind: "service", name: "Zz ads", unit: "ea", priceCents: 0, costCents: 15000 }, { id: "c-visit", kind: "service", name: "Zz visit", unit: "ea", priceCents: 12000 });
  const settings = { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: false } }, deposit: { kind: "none" } };
  const L = (id, unitPriceCents, more) => ({ id, group: "service", name: `Line ${id}`, quantity: "1", unit: "ea", unitPriceCents, ...more });
  raw.db.estimateTemplates = [{ id: "t-5530", name: "Tpl 5530", rowVersion: 1, doc: { options: [{ id: "o", name: "A", recommended: true, lines: [L("a", 100000), L("v", 0, { catalogItemId: "c-visit", clientVisible: false })] }], settings }, costs: { a: 60000, v: 5000 } }];
  await h.seed(KEY, raw);

  // С2
  await h.go("/estimate/new?customerId=c2&propertyId=p2&template=t-5530");
  await tid("est-tot-own").waitFor({ timeout: 10000 });
  await says("est-tot-revenue", "Выручка $1,000.00", "С2: the client does not pay for a hidden line");
  await says("est-own", "Себестоимость −$650.00", "С2: the template's cost is kept");
  await says("est-tot-profit", "Прибыль $350.00 (35%)", "С2: the profit");
  h.expect((await p.locator('[data-testid^="est-hidden-"]').locator("visible=true").count()) === 1, "С2: the line is hidden");
  await p.locator('[data-testid^="est-hidden-"]').locator("visible=true").first().scrollIntoViewIfNeeded();
  await h.shot("from-template");

  // С1
  const line = require("../estimateLine.cjs");
  await line.addCatalog(h, "Zz ads", "Zz ads");
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid^="est-hidden-"]')].filter((e) => e.offsetParent).length === 2, null, { timeout: 5000 });
  await says("est-own", "Себестоимость −$800.00", "С1: its cost is counted at once");
  await says("est-tot-revenue", "Выручка $1,000.00", "С1: the client's total stands");
  await h.shot("from-catalog");

  // С3
  const cost = p.locator('[data-testid="catalog-cost"] input').locator("visible=true").first();
  const save = () => tid("catalog-save").click();
  const kept = (v) => p.waitForFunction(([k, x]) => { const it = JSON.parse(localStorage.getItem(k)).db.catalog.find((c) => c.id === "c-visit"); return x === null ? it.costCents === undefined || it.costCents === null : it.costCents === x; }, [KEY, v], { timeout: 5000 }).catch(async () => h.expect(false, `С3: the cost kept is ${v} (${JSON.stringify((await item("c-visit")).costCents)})`));
  await h.go("/catalog/c-visit");
  await cost.waitFor({ timeout: 8000 });
  h.expect((await cost.inputValue()) === "", "С3: no cost written — the field is empty");
  await cost.fill("0");
  await tid("est-profit-catalog").getByText(/\(100%\)/).first().waitFor({ timeout: 3000 });
  await save();
  await kept(0);
  await h.go("/catalog/c-visit");
  await cost.waitFor({ timeout: 8000 });
  h.expect(/^0(\.00)?$/.test(await cost.inputValue()), `С3: $0 is seen again (${await cost.inputValue()})`);
  await h.shot("zero-cost");
  await cost.fill("");
  await save();
  await kept(null);
};
