/**
 * e2e 5569 — founder 31.12: «открыть в каталоге… ставлю 1 цент… сохранено, но все равно не исчезает вот это вот себестоимость». Every view, by testID.
 * ДАНО черновик: две строки одной работы без себестоимости (у второй цена вписана руками), она же во втором варианте, и работа с вписанной себестоимостью.
 * КОГДА из строки «Открыть в каталоге» → себестоимость и цена → «Сохранить». ТОГДА все строки позиции её взяли, предупреждение ушло, вписанное руками и
 * несохранённое количество на месте; «Вернуть» — как было; «Готово» пишет взятое. Приложение закрыли на каталоге — то же, и без других правок: поход в
 * каталог сам не правка (черновика нет). Строка из замера — так же, «Вернуть» тоже; скрытая с ценой 0 получила цену — снова видна, с отметкой.
 * Позицию изменил другой телефон — в открытой смете ничего, черновика нет. Кто не видит себестоимость — у того ничего не меняется.
 */
exports.moduleDemo = "on"; // the demo's measurement and its price list
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const read = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const input = (id) => vis(`[data-testid="${id}"] input`).first();
  const value = (id, v, why) => p.waitForFunction(([i, x]) => [...document.querySelectorAll(`[data-testid="${i}"] input`)].some((e) => e.getBoundingClientRect().height > 0 && e.value === x), [id, v], { timeout: 5000 })
    .catch(async () => h.expect(false, `${why} (${await input(id).inputValue().catch(() => "no field")})`));
  /** an item's fields as the person fills them, saved */
  const save = async (id, cost, price) => {
    await p.waitForURL(new RegExp(`/catalog/${id}`), { timeout: 8000 });
    await input("catalog-cost").fill(cost);
    if (price) await input("catalog-price").fill(price);
    await tid("catalog-save").getByRole("button").click();
  };
  /** the item is remembered on the phone, as it was */
  const trip = (id) => p.waitForFunction((i) => (localStorage.getItem("octo.trips.v1.demo") || "").includes(`"id":"${i}"`), id, { timeout: 4000 });
  const drafts = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.drafts.v1.demo") || "[]").map((d) => d.estimateId));
  const openItem = async (l) => {
    await tid(`est-open-catalog-${l}`).scrollIntoViewIfNeeded();
    await tid(`est-open-catalog-${l}`).getByRole("button").click();
  };

  await h.go("/today");
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, KEY, { timeout: 8000 });
  const raw = await read();
  const base = raw.db.estimates.find((e) => e.doc && e.customerId);
  const L = (id, item, x) => ({ id, group: "labor", name: `Line ${id}`, quantity: "1", unit: "ea", unitPriceCents: 6500, catalogItemId: item, ...x });
  raw.db.catalog.push({ id: "w5569", kind: "labor", name: "Install 5569", unit: "ea", priceCents: 6500 }, { id: "o5569", kind: "labor", name: "Other 5569", unit: "ea", priceCents: 6500, costCents: 100 });
  const doc = JSON.parse(JSON.stringify(base.doc));
  doc.options = [
    { ...doc.options[0], id: "good", name: "Good", sections: [], lines: [L("a", "w5569"), L("b", "w5569", { unitPriceCents: 9900 }), L("c", "o5569", { unitCostCents: 4242 })] },
    { ...doc.options[0], id: "better", name: "Better", recommended: false, sections: [], lines: [L("d", "w5569")] },
  ];
  const plant = (id, more) => raw.db.estimates.push({ ...base, id, number: id.toUpperCase(), title: id, status: "draft", approval: undefined, countersign: undefined, doc, ...more });
  plant("e-5569");
  await h.seed(KEY, raw);
  await line.open(h, "e-5569", "&option=good");
  await tid("est-line-a").waitFor({ timeout: 8000 });
  const said = (await tid("est-problems").innerText()).replace(/\s+/g, " ");
  h.expect(/ебестоимости: \d/.test(said), `lines wait for a cost (${said})`);

  // the founder's way; a quantity typed and not saved stays
  await tid("est-line-a").click();
  await input("est-qty-a").fill("3");
  await openItem("a");
  await save("w5569", "0.01", "70");
  await value("est-cost-a", "0.01", "back from the price list — the open line has the cost");
  await value("est-price-a", "70.00", "…and the price nobody typed");
  await value("est-qty-a", "3", "the quantity typed before is there");
  await p.getByTestId("toast-text").filter({ hasText: "Смета обновлена из каталога" }).first().waitFor({ timeout: 4000 });
  h.expect((await vis('[data-testid="est-problems"]').count()) === 0, "the warning is gone");
  // (drawn whole: the plate comes in with a fade)
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => {
    let o = 1;
    for (let x = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
    return o > 0.99 && /Смета обновлена из каталога/.test(e.textContent);
  }), null, { timeout: 4000 });
  await h.shot("taken");
  await line.fold(h);

  // «Вернуть» of it: as it was, the quantity stays
  await line.undo(h);
  await tid("est-problems").waitFor({ timeout: 4000 });
  await tid("est-line-a").click();
  await value("est-cost-a", "", "«Вернуть»: no cost again");
  await value("est-price-a", "65.00", "«Вернуть»: the price as it was");
  await value("est-qty-a", "3", "«Вернуть»: the quantity stays");

  // the app is closed over the price list and opened again on the draft: the item as it was is on the phone with it
  await openItem("a");
  await p.waitForURL(/\/catalog\/w5569/, { timeout: 8000 });
  await trip("w5569");
  await h.go("/catalog/w5569");
  await tid("catalog-save").waitFor({ timeout: 8000 });
  await save("w5569", "0.02", "71");
  await line.open(h, "e-5569", "&option=good");
  await tid("est-line-a").waitFor({ timeout: 8000 });
  await tid("est-line-a").click();
  await value("est-cost-a", "0.02", "opened again — the line has the cost of now");
  await value("est-qty-a", "3", "…and the quantity typed before");
  await line.fold(h);
  await line.save(h);
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === "e-5569").doc.options[0].lines[0].unitCostCents === 2, KEY, { timeout: 8000 });
  const saved = (await read()).db.estimates.find((e) => e.id === "e-5569").doc.options.flatMap((o) => o.lines).map((l) => [l.id, l.quantity, l.unitPriceCents, l.unitCostCents].join(" "));
  h.expect(saved.join(" | ") === "a 3 6500 2 | b 1 9900 2 | c 1 6500 4242 | d 1 6500 2" || saved.join(" | ") === "a 3 7100 2 | b 1 9900 2 | c 1 6500 4242 | d 1 7100 2", `every line of the item in both variants, what was typed by hand stays (${saved.join(" | ")})`);

  // a line of a measurement: the module's own way, the same for the person
  const mid = raw.db.moduleData.gutters.measurements[0].id;
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-action-make").click();
  // #5571: a draft's own screen (`/estimate/<id>`), also by the address «Сделать смету» gives
  await p.waitForURL(/\/estimate\/(new\?id=|(?!new)[^/?]+)/, { timeout: 8000 });
  const made = new URL(p.url());
  const eid = made.searchParams.get("id") ?? made.pathname.split("/").pop();
  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.some((e) => e.id === i), [KEY, eid], { timeout: 8000 });
  const st = await read();
  const e = st.db.estimates.find((x) => x.id === eid);
  // (a price of its own unit, a cost not written: what the founder had)
  const mine = e.doc.options[0].lines.find((l) => l.source && l.group !== "material" && l.catalogItemId && l.unitPriceCents > 0);
  const it = st.db.catalog.find((c) => c.id === mine.catalogItemId);
  delete it.costCents;
  for (const l of e.doc.options[0].lines) if (l.catalogItemId === it.id) delete l.unitCostCents;
  await h.seed(KEY, st);
  await line.open(h, eid, `&line=${mine.id}`);
  await tid(`est-line-${mine.id}`).or(tid(`est-collapse-${mine.id}`)).first().waitFor({ timeout: 8000 });
  if ((await vis(`[data-testid="est-collapse-${mine.id}"]`).count()) === 0) await tid(`est-line-${mine.id}`).click();
  await openItem(mine.id);
  await save(it.id, "0.01");
  await value(`est-cost-${mine.id}`, "0.01", "a measurement's line has the cost too");
  await h.shot("measured");
  await line.undo(h);
  await value(`est-cost-${mine.id}`, "", "«Вернуть» of a measurement's line: no cost again");

  // the app is closed over the price list with nothing else edited: no draft (to go and look is not an edit), the change is taken all the same
  const still = await read();
  still.db.catalog.push({ id: "h5569", kind: "labor", name: "Hidden 5569", unit: "ea", priceCents: 0 });
  still.db.estimates.push({ ...base, id: "f-5569", number: "F-5569", title: "f-5569", status: "draft", approval: undefined, countersign: undefined, doc: { ...doc, options: [{ ...doc.options[0], lines: [L("a", "w5569", { unitCostCents: 7 }), L("h", "h5569", { unitPriceCents: 0, clientVisible: false })] }] } });
  await h.seed(KEY, still);
  await line.open(h, "f-5569");
  await tid("est-line-h").waitFor({ timeout: 8000 });
  await tid("est-line-h").click();
  await openItem("h");
  await p.waitForURL(/\/catalog\/h5569/, { timeout: 8000 });
  await trip("h5569");
  h.expect(!(await drafts()).includes("f-5569"), "went to look — not an edit");
  await h.go("/catalog/h5569");
  await tid("catalog-save").waitFor({ timeout: 8000 });
  await save("h5569", "0.03", "50");
  await line.open(h, "f-5569");
  await tid("est-line-h").waitFor({ timeout: 8000 });
  await p.getByTestId("est-unhidden-h").first().waitFor({ timeout: 5000 });
  await tid("est-line-h").click();
  await value("est-cost-h", "0.03", "no other edits — the cost is taken too");
  await value("est-price-h", "50.00", "hidden with no price — it has one, and is shown again");

  // another phone changes the items while the estimate is open: nothing under the hands, no draft of it
  const calm = await read();
  calm.db.estimates.push({ ...calm.db.estimates.find((x) => x.id === "f-5569"), id: "g-5569", number: "G-5569", title: "g-5569", doc: { ...doc, options: [{ ...doc.options[0], lines: [L("a", "w5569"), L("c", "o5569", { unitCostCents: 4242 })] }] } });
  await h.seed(KEY, calm);
  await line.open(h, "g-5569");
  await tid("est-line-a").waitFor({ timeout: 8000 });
  const far = await read();
  for (const i of ["w5569", "o5569"]) Object.assign(far.db.catalog.find((c) => c.id === i), { priceCents: 12300, costCents: 4500 });
  await h.seedFromOtherWindow(KEY, far);
  // (it has come: the other item's card shows it; to look at that one takes nothing of this one)
  await tid("est-line-c").click();
  await openItem("c");
  await p.waitForURL(/\/catalog\/o5569/, { timeout: 8000 });
  await value("catalog-price", "123", "the other phone's change is here");
  await p.goBack();
  await tid("est-line-a").waitFor({ timeout: 8000 });
  await line.fold(h);
  await tid("est-line-a").click();
  await value("est-price-a", "65.00", "the other phone's change: the price as it was");
  await value("est-cost-a", "", "…and no cost");
  h.expect(!(await drafts()).includes("g-5569"), "…and no edit nobody made");

  // who does not see our costs: a change of the item (from another phone) takes and wipes nothing
  const hid = await read();
  hid.db.costsVisible = false;
  await h.seed(KEY, hid);
  await line.open(h, "e-5569", "&option=good");
  await tid("est-line-a").waitFor({ timeout: 8000 });
  await tid("est-line-a").click();
  await openItem("a");
  await p.waitForURL(/\/catalog\/w5569/, { timeout: 8000 });
  await input("catalog-price").fill("80");
  await tid("catalog-save").getByRole("button").click();
  await tid("est-line-b").waitFor({ timeout: 8000 });
  const price = await input("est-price-a").inputValue();
  h.expect(price !== "80.00" && (await p.getByTestId("toast-text").filter({ hasText: "Смета обновлена из каталога" }).count()) === 0, `without the right to costs — nothing changes (${price})`);
};
