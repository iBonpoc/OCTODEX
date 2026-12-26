/**
 * e2e 5495 — «Впишите цены» (#5428). Every view.
 * С1 ДАНО замер и пустой прайс КОГДА обзор ТОГДА одна плашка «Впишите цены: осталось N», одна кнопка «Вписать цены», суммы нет — «без N цен»; ничего не создано.
 * С2 КОГДА «Вписать цены» ТОГДА все поля пустые, под ними серым «Для примера: $…»; «‹» — в прайсе по-прежнему ничего нового.
 * С3 КОГДА вписана одна цена и «Сохранить цену» ТОГДА плашка осталась и считает N−1, после перезагрузки тоже; в сумме только вписанное.
 * С4 КОГДА «Сделать смету» ТОГДА «без N цен», «Отправить» закрыта, кнопка «Вписать цены»; вписали всё — цены в строках, «Отправить» открыта.
 * С5 ДАНО старый неотправленный черновик со строкой по примерной цене ТОГДА «Отправить» закрыта, цена в строке на месте; вписали цену — открыта.
 */
const { skipLength, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const inputs = p.locator('[data-testid="cp"] input').locator("visible=true");
  const db = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const items = async () => (await db()).db.catalog.length;

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await tid("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForURL(/[?&]m=/, { timeout: 8000 });
  const mid = new URL(p.url()).searchParams.get("m");
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt), KEY, { timeout: 8000 });

  const see = async () => {
    await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
    await tid("view-screen").waitFor({ timeout: 8000 });
  };
  const off = (id) => tid(id).evaluate((el) => !!(el.closest('[aria-disabled="true"]') || el.querySelector('[aria-disabled="true"]')));
  const plateN = async () => Number((await tid("view-noprice").innerText()).match(/осталось (\d+)/)?.[1] ?? 0);
  const gone = (id) => p.waitForFunction((i) => ![...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.getClientRects().length), id, { timeout: 8000 });

  // С1
  await see();
  await tid("view-noprice").waitFor({ timeout: 8000 });
  h.expect((await tid("view-noprice").getByRole("button").count()) === 1, "С1: one button");
  h.expect((await tid("view-noprice").getByRole("button").innerText()).trim() === "Вписать цены", "С1: «Вписать цены»");
  const left = await plateN();
  h.expect(left > 1, `С1: «осталось N» (${left})`);
  const card = await tid("view-total").innerText();
  h.expect(!/\$\d/.test(card) && /без \d+ цен/.test(card), `С1: no sum of examples, «без N цен» (${card})`);
  const before = await items();
  await h.shot("plate");

  // С2
  await tid("view-noprice").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  const n = await inputs.count();
  for (let i = 0; i < n; i++) h.expect((await inputs.nth(i).inputValue()) === "", `С2: field ${i} is empty`);
  h.expect(/Для примера: \$\d/.test(await tid("cp").innerText()), "С2: the example in grey");
  await h.shot("screen-empty");
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-noprice").waitFor({ timeout: 8000 });
  h.expect((await items()) === before, "С2: nothing is made before «Сохранить»");

  // С3
  await tid("view-noprice").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  await inputs.nth(0).fill("3.50");
  h.expect((await tid("cp-save").innerText()).includes("Сохранить цену"), "С3: the button counts what is written");
  await h.shot("screen-part");
  await tid("cp-save").click();
  await h.expectText(/Цены сохранены/);
  await see();
  await tid("view-noprice").waitFor({ timeout: 8000 });
  h.expect((await plateN()) === left - 1, `С3: one less (${await plateN()} of ${left})`);
  await h.shot("plate-part");
  await p.reload();
  await tid("view-noprice").waitFor({ timeout: 8000 });
  h.expect((await plateN()) === left - 1, "С3: the plate is still there after a reload");
  h.expect(/\$\d[\s\S]*без \d+ цен/.test(await tid("view-total").innerText()), "С3: the sum of the written one and «без N цен»");

  // С4: the measurement gets its client (an estimate is made for somebody)
  const linked = await db();
  const prop = linked.db.properties.find((x) => !linked.db.estimates.some((e) => e.propertyId === x.id && e.status !== "declined"));
  linked.db.moduleData.gutters.measurements = linked.db.moduleData.gutters.measurements.map((x) => (x.id === mid ? { ...x, propertyId: prop.id } : x));
  await h.seed(KEY, linked);
  await see();
  await p.getByRole("button", { name: "Сделать смету" }).locator("visible=true").first().click();
  await p.waitForURL(/\/estimate\/new\?id=/, { timeout: 8000 });
  const eid = new URL(p.url()).searchParams.get("id");
  await p.waitForFunction(([k, id]) => (JSON.parse(localStorage.getItem(k))?.db?.estimates ?? []).some((e) => e.id === id), [KEY, eid], { timeout: 8000 });
  await h.go(`/estimate/${eid}`);
  await tid("est-noprice").waitFor({ timeout: 8000 });
  h.expect(await off("est-send"), "С4: «Отправить» is closed");
  h.expect(/нет цены|без \d+ цен/i.test(await tid("est-money").innerText()), "С4: the sum says what is not in it");
  await h.shot("estimate");
  await tid("est-noprice").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  const m = await inputs.count();
  for (let i = 0; i < m; i++) await inputs.nth(i).fill("2.00");
  await tid("cp-save").click();
  await p.waitForURL(new RegExp(`/estimate/${eid}`), { timeout: 8000 });
  await gone("est-noprice");
  h.expect(!(await off("est-send")), "С4: all written — «Отправить» is open");

  // С5: an old draft, a line still on an example price
  const raw = await db();
  const item = raw.db.catalog.find((x) => x.attributes?.part && x.kind === "material");
  raw.db.catalog = raw.db.catalog.map((x) => (x.id === item.id ? { ...x, placeholder: true } : x));
  raw.db.company.modules.gutters.settings = { ...raw.db.company.modules.gutters.settings, samplesOk: [] };
  const base = raw.db.estimates.find((e) => e.id === eid);
  const doc = JSON.parse(JSON.stringify(base.doc));
  const old = { id: "old-line", group: "material", name: item.name, quantity: "10", unit: item.unit, unitPriceCents: 193, catalogItemId: item.id, source: { module: "gutters", key: "k.old", testPrice: true, priceCents: 193, measurementId: mid } };
  doc.options = [{ ...doc.options[0], lines: [old] }];
  raw.db.estimates.push({ ...base, id: "e-old-5428", number: "EST-5428", status: "draft", totalCents: 1930, doc });
  await h.seed(KEY, raw);
  await h.go("/estimate/e-old-5428");
  await tid("est-noprice").waitFor({ timeout: 8000 });
  h.expect(await off("est-send"), "С5: «Отправить» is closed");
  h.expect((await tid("est-noprice").getByRole("button").innerText()).trim() === "Вписать цены", "С5: the same button");
  h.expect(/\$1\.93/.test(await tid("est-client-line-old-line").innerText()), "С5: the price stays in the line");
  await h.shot("refused");
  await tid("est-noprice").getByRole("button").click();
  await tid("cp-save").waitFor({ timeout: 8000 });
  await inputs.nth(0).fill("2.50");
  await tid("cp-save").click();
  await p.waitForURL(/\/estimate\/e-old-5428/, { timeout: 8000 });
  await gone("est-noprice");
  h.expect(/\$2\.88/.test(await tid("est-client-line-old-line").innerText()), "С5: the written cost (2.50 + 15 %) is the line's price");
  h.expect(!(await off("est-send")), "С5: «Отправить» is open");
};
