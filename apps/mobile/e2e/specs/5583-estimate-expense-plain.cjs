/**
 * e2e 5583 — #5571 (founder 31.12: «это обыкновенные позиции, ничего не надо с ними делать»): an expense is a plain line. Every view:
 * С1. ДАНО черновик с ценой и себестоимостью КОГДА вписана своя позиция «Wages», в «Себестоимость» — «−800» ТОГДА это $800.00: вычтено из прибыли, «Нет цены»
 *     нет ни на строке, ни над кнопками, итог клиента тот же; строка сама не скрылась;
 * С2. ДАНО она же КОГДА минус вписан в цену клиента ТОГДА ошибка у поля, как была;
 * С3. ДАНО расход из каталога, скрытый, КОГДА нажато «Показать» ТОГДА «Нет цены» нет;
 * С4. ДАНО позиция каталога, у товара которой цена есть, КОГДА в смете $0 ТОГДА «Нет цены: 1» — только про неё;
 * С5. ДАНО «Wages» скрыта КОГДА смета сохранена и отправляется ТОГДА вопросов о расходе нет; ни в «Как увидит клиент», ни на /p/, ни в названии её нет.
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const flat = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const says = (id, re, why) => p.waitForFunction(([i, r]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.offsetParent && new RegExp(r).test(e.innerText.replace(/\s+/g, " "))), [id, re.source], { timeout: 5000 }).catch(async () => h.expect(false, `${why} (${await flat(id)})`));
  const read = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);

  await h.go("/today");
  const raw = await read();
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  const L = (id, unitPriceCents, unitCostCents, more) => ({ id, group: "service", name: `Line ${id}`, quantity: "1", unit: "ea", unitPriceCents, unitCostCents, ...more });
  const doc = JSON.parse(JSON.stringify(base.doc));
  doc.settings = { ...doc.settings, discount: null, tax: { enabled: true, rateBps: 1000, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" } };
  doc.options = [{ ...doc.options[0], sections: undefined, lines: [L("job", 200000, 50000), L("ads", 0, 10000, { catalogItemId: "ads5583", clientVisible: false })] }];
  raw.db.catalog.push({ id: "ads5583", kind: "service", name: "Ads", unit: "ea", priceCents: 0, costCents: 10000 }, { id: "flash5583", kind: "service", name: "Flashing", unit: "ea", priceCents: 4000 });
  raw.db.estimates.push({ ...base, id: "e-5583", number: "EST-5583", title: "House 5583", status: "draft", approval: undefined, countersign: undefined, token: undefined, sentAt: undefined, viewedAt: undefined, doc });
  await h.seed(KEY, raw);
  await line.open(h, "e-5583");
  await tid("est-line-job").waitFor({ timeout: 8000 });
  await says("est-tot-profit", /Прибыль \$1,400\.00/, "before");

  // С1
  await line.press(h, "new");
  const id = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  const input = (f) => vis(`[data-testid="est-${f}-${id}"] input`).first();
  await vis(`[data-testid="est-name-${id}"] textarea`).first().fill("Wages");
  h.expect((await count(`est-price-${id}-attention`)) === 0, "С1: the price field of an own line asks for nothing");
  await input("cost").fill("−800");
  await says("est-tot-profit", /Прибыль \$600\.00/, "С1: «−800» is $800 of expense, taken off at once");
  await p.keyboard.press("Tab");
  await p.waitForFunction((x) => [...document.querySelectorAll(`[data-testid="est-cost-${x}"] input`)].some((e) => e.value === "800.00"), id, { timeout: 4000 });
  h.expect(!/Нет цены/.test(await flat(`est-line-${id}`)), "С1: open — no «Нет цены»");
  // all of it replaced with a minus alone and left: an error in the field, never «-» over the quiet old cost
  await input("cost").selectText();
  await p.keyboard.type("-");
  await p.keyboard.press("Tab");
  await says(`est-line-${id}`, /Введите сумму/, "С1: a minus alone is no number");
  await input("cost").fill("-800");
  await p.keyboard.press("Tab");
  await says("est-tot-profit", /Прибыль \$600\.00/, "С1: $800 again");
  await h.shot("expense-open");

  // С2: the client's price takes no minus
  await input("price").fill("-5");
  await says(`est-line-${id}`, /Введите сумму/, "С2: the client's price takes no minus");
  await input("price").fill("0");
  await line.fold(h);
  await says(`est-sum-${id}`, /^−\$800\.00$/, "С1: folded — what it costs, a minus");
  h.expect(!/Нет цены/.test(await flat(`est-line-${id}`)) && (await count("est-problems")) === 0, "С1: folded — no «Нет цены», nothing over the buttons");
  h.expect((await count(`est-hidden-${id}`)) === 0, "С1: nothing hides it by itself");
  await h.shot("expense");

  // С3
  await tid("est-line-ads").click();
  await line.menu(h, "ads");
  await tid("est-act-show-ads").click();
  await line.fold(h);
  await p.getByTestId("est-hidden-ads").waitFor({ state: "detached", timeout: 4000 });
  h.expect(!/Нет цены/.test(await flat("est-line-ads")) && (await count("est-problems")) === 0, "С3: an expense of the price list, shown — no «Нет цены»");

  // С4
  await line.addCatalog(h, "Flashing", "Flashing");
  const f = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  await vis(`[data-testid="est-price-${f}"] input`).first().fill("0");
  await vis(`[data-testid="est-cost-${f}"] input`).first().fill("15");
  await line.fold(h);
  await says("est-problems", /Нет цены: 1( Исправить)?$/, "С4: the one whose price was forgotten");
  h.expect(/Нет цены/.test(await flat(`est-line-${f}`)), "С4: the line says it");
  await h.shot("forgotten");
  await tid(`est-line-${f}`).click();
  await vis(`[data-testid="est-price-${f}"] input`).first().fill("40");
  await line.fold(h);
  await p.getByTestId("est-problems").waitFor({ state: "detached", timeout: 4000 });

  // С5
  for (const x of [id, "ads"]) {
    await tid(`est-line-${x}`).click();
    await line.menu(h, x);
    await tid(`est-act-hide-${x}`).click();
    await line.fold(h);
    await tid(`est-hidden-${x}`).waitFor({ timeout: 4000 });
  }
  const none = async (id, why) => h.expect(!/Wages|Line ads|\$800|\$0\.00/.test(await flat(id)), `С5: ${why}`);
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").getByTestId("est-client-line-job").waitFor({ timeout: 5000 });
  await none("est-client-view", "«Как увидит клиент» has none of it");
  await tid("est-client-view").getByTestId("sheet-close").click();
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });
  await line.saveSend(h);
  await tid("send-preview").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("send-check").count()) === 0, "С5: the send asks nothing about the expenses");
  h.expect(!/Wages|Line ads/.test(await h.sheet().innerText()), "С5: nor names them");
  await h.shot("send");
  // (2000.00 + 40.00) + 10 %; the store is written a moment after the save
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.estimates.find((x) => x.id === "e-5583").totalCents === 224400, KEY, { timeout: 5000 });
  const st = await read();
  const e = st.db.estimates.find((x) => x.id === "e-5583");
  h.expect(e.totalCents === 224400 && !/Wages|Line ads/.test(e.title), `С5: the client's total and the title (${e.totalCents}, ${e.title})`);
  e.status = "sent";
  e.sentAt = "2026-12-05T17:00:00Z";
  e.token = "tok5583tok5583tok5583tok5583";
  await h.seed(KEY, st);
  await h.go(`/p/${e.token}`);
  await tid("est-client-line-job").waitFor({ timeout: 8000 });
  h.expect(!/Wages|Line ads|\$800|\$0\.00/.test(await h.text()) && /\$2,244\.00/.test(await h.text()), "С5: /p/ — the client's own lines and total");
};
