/**
 * e2e 5530 — #5516, four mistakes of the catalog and the templates. Every view:
 * С1. ДАНО услуга с себестоимостью и без цены КОГДА она добавлена из каталога ТОГДА позиция «Скрыто от клиента», себестоимость посчитана,
 *     тост «Zz ads — скрыта от клиента» с «Показать»; нажата — позиция видна;
 * С2. ДАНО шаблон: скрытая позиция с себестоимостью, а у позиции каталога теперь есть цена и нет себестоимости КОГДА смета из шаблона
 *     ТОГДА позиция скрыта, итог клиента без неё, себестоимость — из шаблона;
 * С3. ДАНО услуга КОГДА в «Себестоимость» вписан 0 ТОГДА он сохранён и виден при открытии; поле стёрто — себестоимости нет;
 * С4. ДАНО старый шаблон с видимой позицией за $0 КОГДА в редакторе шаблона её скрыли и сохранили ТОГДА она скрыта в шаблоне и в новой
 *     смете из него; сама она не прячется;
 * С5. ДАНО позиция «на выбор» КОГДА её заменили расходом ТОГДА она не «на выбор», её себестоимость — в прибыли; «Вернуть» — как было.
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const says = (id, text, why) => p.waitForFunction(([i, x]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.offsetParent && e.innerText.replace(/\s+/g, " ").trim() === x), [id, text], { timeout: 8000 }).catch(async () => h.expect(false, `${why}: «${text}» (${await flat(id)})`));
  const line = require("../estimateLine.cjs");
  const hiddenAre = (n, why) => p.waitForFunction((x) => [...document.querySelectorAll('[data-testid^="est-hidden-"]')].filter((e) => e.offsetParent).length === x, n, { timeout: 5000 }).catch(() => h.expect(false, why));
  const toast = async (text, why) => {
    await says("toast", text, why);
    // the picker has gone and the button answers: what the person sees
    await p.waitForFunction(() => document.querySelector('[data-testid="toast-undo"][aria-busy="false"]') && !document.querySelector('[aria-modal="true"]'), null, { timeout: 4000 });
  };
  const item = (id) => p.evaluate(([k, i]) => JSON.parse(localStorage.getItem(k)).db.catalog.find((x) => x.id === i), [KEY, id]);

  await h.go("/today");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  raw.db.catalog.push({ id: "c-ads", kind: "service", name: "Zz ads", unit: "ea", priceCents: 0, costCents: 15000 }, { id: "c-visit", kind: "service", name: "Zz visit", unit: "ea", priceCents: 12000 });
  const settings = { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: false } }, deposit: { kind: "none" } };
  const L = (id, unitPriceCents, more) => ({ id, group: "service", name: `Line ${id}`, quantity: "1", unit: "ea", unitPriceCents, ...more });
  raw.db.estimateTemplates = [{ id: "t-5530", name: "Tpl 5530", rowVersion: 1, doc: { options: [{ id: "o", name: "A", recommended: true, lines: [L("a", 100000), L("v", 0, { catalogItemId: "c-visit", clientVisible: false })] }], settings }, costs: { a: 60000, v: 5000 } },
    { id: "t-5530b", name: "Tpl 5530b", rowVersion: 1, doc: { options: [{ id: "ob", name: "A", recommended: true, lines: [L("a", 100000), L("w", 0)] }], settings }, costs: { a: 60000, w: 15000 } },
    { id: "t-5530c", name: "Tpl 5530c", rowVersion: 1, doc: { options: [{ id: "oc", name: "A", recommended: true, lines: [L("a", 100000), L("opt", 20000, { optional: true })] }], settings }, costs: { a: 60000, opt: 5000 } }];
  await h.seed(KEY, raw);

  // С2
  await h.go("/estimate/new?customerId=c2&propertyId=p2&template=t-5530");
  await tid("est-tot-own").waitFor({ timeout: 10000 });
  await says("est-tot-revenue", "Выручка $1,000.00", "С2: the client does not pay for a hidden line");
  await says("est-own-sec-loose", "Себестоимость −$650.00", "С2: the template's cost is kept");
  await says("est-tot-profit", "Прибыль $350.00 (35%)", "С2: the profit");
  h.expect((await p.locator('[data-testid^="est-hidden-"]').locator("visible=true").count()) === 1, "С2: the line is hidden");
  await p.locator('[data-testid^="est-hidden-"]').locator("visible=true").first().scrollIntoViewIfNeeded();
  await h.shot("from-template");

  // С1
  await line.addCatalog(h, "Zz ads", "Zz ads");
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid^="est-hidden-"]')].filter((e) => e.offsetParent).length === 2, null, { timeout: 5000 });
  await says("est-own-sec-loose", "Себестоимость −$800.00", "С1: its cost is counted at once");
  await says("est-tot-revenue", "Выручка $1,000.00", "С1: the client's total stands");
  await toast("Zz ads — скрыта от клиента Показать", "С1: said, with the way to show it");
  await h.shot("from-catalog");
  h.expect(await line.undo(h), "С1: «Показать» answers");
  await hiddenAre(1, "С1: shown again");
  await says("est-own-sec-loose", "Себестоимость −$800.00", "С1: shown — its cost stands");

  // С4
  await h.go("/estimate/new?editTemplate=t-5530b");
  await tid("est-line-w").waitFor({ timeout: 10000 });
  await hiddenAre(0, "С4: an old shown line is not hidden by itself");
  await tid("est-line-w").click();
  await tid("est-collapse-w").waitFor({ timeout: 3000 });
  h.expect(!/скрытие позиции пока не сохраняется/i.test(await h.text()), "С4: the old wrong words are gone"); // i18n-old: ok — these words must be gone
  await line.menu(h, "w");
  await tid("est-act-hide-w").click();
  await line.hidden(h, "w").catch(() => h.expect(false, "С4: hidden in the editor"));
  await h.shot("template-editor");
  await tid("est-tpl-save").getByRole("button").click();
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.estimateTemplates.find((x) => x.id === "t-5530b").doc.options[0].lines.some((l) => l.id === "w" && l.clientVisible === false), KEY, { timeout: 8000 }).catch(() => h.expect(false, "С4: the template keeps the line hidden"));
  await h.go("/estimate/new?customerId=c2&propertyId=p2&template=t-5530b");
  await tid("est-tot-own").waitFor({ timeout: 10000 });
  await hiddenAre(1, "С4: hidden in the estimate too");
  await says("est-tot-profit", "Прибыль $250.00 (25%)", "С4: its cost is counted");

  // С5
  await h.go("/estimate/new?customerId=c2&propertyId=p2&template=t-5530c");
  await tid("est-tot-own").waitFor({ timeout: 10000 });
  await says("est-tot-profit", "Прибыль $400.00 (40%)", "С5: an add-on not taken is out");
  const row = p.locator('[data-testid^="est-line-"]').filter({ hasText: "Line opt" }).locator("visible=true").first();
  const opt = (await row.getAttribute("data-testid")).replace("est-line-", "");
  await row.click();
  await tid(`est-collapse-${opt}`).waitFor({ timeout: 3000 });
  await line.menu(h, opt);
  await tid(`est-act-replace-${opt}`).click();
  await h.sheet().locator("input").first().fill("Zz ads");
  await h.sheet().getByText("Zz ads", { exact: true }).first().click();
  await says("est-tot-profit", "Прибыль $250.00 (25%)", "С5: the expense is in the profit");
  await toast("Zz ads — скрыта от клиента Вернуть", "С5: said, the replacement can be taken back");
  await h.shot("replaced");
  h.expect(await line.undo(h), "С5: «Вернуть» answers");
  await says("est-tot-profit", "Прибыль $400.00 (40%)", "С5: as it was");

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
