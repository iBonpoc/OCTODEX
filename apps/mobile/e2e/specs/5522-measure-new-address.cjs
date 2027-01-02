/**
 * e2e 5522 — the address of a new measurement (#5511; founder 26.12: the general contractor «дает там 10, допустим, адресов в месяц… мне некуда
 * вписать адрес»). Every view, by testID.
 * А1 ДАНО клиент с ОДНИМ адресом; КОГДА «＋ → Новый замер» и его строка (одна на клиента) ТОГДА «По какому адресу?»: «Новый адрес» и его адрес;
 *    КОГДА «‹ Назад» ТОГДА снова клиенты; КОГДА форма закрыта «‹» без сохранения ТОГДА снова адреса, у клиента по-прежнему один.
 * А2 КОГДА «Новый адрес» вписан ТОГДА чертёж этого адреса, адрес у клиента; КОГДА с чертежа вышли ТОГДА смета на этот адрес, заказчик — клиент,
 *    а экран — тот, откуда начали («Сегодня»).
 * А3 КОГДА клиента с двумя адресами ищут по улице ТОГДА в его строке этот адрес; КОГДА «новым» вписан уже записанный (другой регистр, пробелы)
 *    ТОГДА взят тот же, второго нет, тост говорит об этом; адрес без города — без одинокого «CA».
 * А4 ДАНО лид с клиентом; КОГДА «Новый замер» и лид ТОГДА тоже вопрос, адрес лида первым и отмечен; новый — у клиента, замер помнит и лида, и адрес.
 * А5 КОГДА этот замер привязали к другому адресу того же клиента ТОГДА лид у замера остался.
 * А6 КОГДА на карточке лида нажат «Новый замер» ТОГДА адреса его клиента; закрыли — снова карточка, ничего не заведено; КОГДА выбран адрес Б, а у
 *    лида уже черновик на А, ТОГДА на Б своя смета, прежняя на А не тронута, у лида видны обе.
 * А7 ДАНО клиент с одним адресом, замер есть; на карточке «Чертёж» его открывает, «Новый замер» спрашивает адрес; «назад» — карточка.
 */
const { enableGutters, skipLength, savedOnce, linkToClient, pickTool } = require("../gutters.cjs");
const { objCreate } = require("../objectScreen.cjs");
const { pressEscUntilClosed, sheetGone } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";
const GC = "c-e2e-gc", ONE = "p-e2e-gc-one", PRO = "c-e2e-pro", PRO1 = "p-e2e-pro-one", LEAD = "l-e2e-pro";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const db = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null")?.db, KEY);
  const until = (f, arg, what) => p.waitForFunction(([k, fn, a]) => new Function("db", "a", `return (${fn})(db, a)`)(JSON.parse(localStorage.getItem(k) || "null")?.db ?? {}, a), [KEY, f.toString(), arg], { timeout: 8000 }).then(() => h.expect(true, what), () => h.expect(false, what));
  // the picture once the sheet has come to rest
  const shot = async (name) => { await settle(p, { quietMs: 400, maxMs: 2000 }); await h.shot(name); };
  const street = () => p.getByPlaceholder("Улица и дом", { exact: true }).locator("visible=true").first();
  const save = async (address) => {
    await street().waitFor({ timeout: 5000 });
    await street().fill(address);
    await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  };
  const plus = async () => {
    await h.go("/today");
    await tid("today-create").getByRole("button").click();
    await tid("fab-module.gutters.here").click();
    await tid("est-client-pick").waitFor({ timeout: 8000 });
  };
  const pick = async (key, words) => {
    await tid("est-client-pick-search").locator("input").fill(words);
    await tid(`est-client-pick-${key}`).getByRole("button").click();
    await tid("measure-places").waitFor({ timeout: 5000 });
  };
  const drawRun = async () => {
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await sheetGone(p);
    const b = await tid("draw-surface").boundingBox(), y = b.y + b.height * 0.4;
    await pickTool(p, "line");
    await p.mouse.move(b.x + b.width * 0.25, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
    await p.mouse.up();
    await skipLength(p);
    await savedOnce(p);
    return new URL(p.url()).searchParams.get("m");
  };
  const made = (d, a) => d.properties.some((x) => x.customerId === a.c && x.address === a.address);
  /** the measurement and its one estimate stand at this address of this client */
  const together = (d, a) => {
    const at = d.properties.find((x) => x.customerId === a.c && x.address === a.address);
    const m = d.moduleData.gutters.measurements.find((x) => x.id === a.m);
    const es = d.estimates.filter((e) => (e.doc?.options ?? []).some((o) => o.lines.some((l) => l.source?.measurementId === a.m)));
    return !!at && m?.propertyId === at.id && (a.lead ?? null) === (m.leadId ?? null) && es.length === 1 && es[0].propertyId === at.id && es[0].customerId === a.c;
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await until((d) => !!d.company?.modules?.gutters?.enabled, null, "the module is on");
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = { ...st.db.customers[0], people: undefined, email: undefined, mergedIntoId: undefined };
  st.db.customers.push({ ...base, id: GC, number: "CLT-5522", name: "Gus Contractor", phone: "6265555522", status: "active" }, { ...base, id: PRO, number: "CLT-5523", name: "Pia Prospect", phone: "6265555523", status: "prospect" });
  st.db.properties.push({ ...st.db.properties[0], id: ONE, customerId: GC, address: "1 Oak St", city: "Pasadena, CA" }, { ...st.db.properties[0], id: PRO1, customerId: PRO, address: "5 Pine St", city: "Pasadena, CA" });
  st.db.leads.push({ ...st.db.leads[0], id: LEAD, name: "Pia Prospect", phone: "6265555523", status: "replied", customerId: PRO, propertyId: PRO1, address: "5 Pine St" });
  await h.seed(KEY, st);

  // А1
  await plus();
  await tid("est-client-pick-search").locator("input").fill("Oak St");
  h.expect(/Gus Contractor[\s\S]*1 Oak St/.test(await tid(`est-client-pick-client:${GC}`).innerText()), "А1: one row per client, found by his address");
  await shot("who");
  await tid(`est-client-pick-client:${GC}`).getByRole("button").click();
  await tid("measure-places").waitFor({ timeout: 5000 });
  h.expect((await tid(`measure-place-${ONE}`).count()) === 1 && /Новый адрес/.test(await tid("measure-place-new").innerText()), "А1: his one address and «Новый адрес»");
  const closers = () => p.getByRole("button", { name: "Закрыть", exact: true }).locator("visible=true").count();
  const onList = await closers(); // with the list's «✕»
  await shot("places");
  await tid("sheet-back").click();
  await tid("est-client-pick").waitFor({ timeout: 5000 });
  await pick(`client:${GC}`, "Gus");
  await tid("measure-place-new").getByRole("button").click();
  await street().waitFor({ timeout: 5000 });
  await shot("new-address");
  h.expect((await closers()) === onList - 1, "А1: the form has «‹» in place of «✕»"); // the scrim and the handle are named so too
  await tid("sheet-back").click();
  await tid("measure-places").waitFor({ timeout: 5000 });
  h.expect((await db()).properties.filter((x) => x.customerId === GC).length === 1, "А1: closed unsaved — his addresses again, still one");

  // А2
  await tid("measure-place-new").getByRole("button").click();
  await save("77 New St");
  await p.waitForURL(/\/module\/gutters\/draw\?property=/, { timeout: 8000 });
  await until(made, { c: GC, address: "77 New St" }, "А2: the address is the client's");
  const m = await drawRun();
  h.expect(/77 New St/.test(await tid("draw-place").innerText()), "А2: the canvas is of the new address");
  await shot("canvas");
  await tid("draw-back").getByRole("button").click();
  await p.waitForURL((u) => u.pathname === "/today", { timeout: 8000 });
  await until(together, { m, c: GC, address: "77 New St" }, "А2: the estimate is at the new address, the customer is the client");

  // А3
  const toast = (re) => p.waitForFunction((x) => [...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => e.getClientRects().length && new RegExp(x).test(e.textContent)), re, { timeout: 5000 }).then(() => h.expect(true, `the toast «${re}»`), () => h.expect(false, `the toast «${re}»`));
  await plus();
  await tid("est-client-pick-search").locator("input").fill("New St");
  h.expect(/77 New St$/m.test(await tid(`est-client-pick-client:${GC}`).innerText()), "А3: the row says the address he was found by");
  await shot("found-by");
  await tid(`est-client-pick-client:${GC}`).getByRole("button").click();
  await tid("measure-places").waitFor({ timeout: 5000 });
  const rows = await tid("measure-places").innerText();
  h.expect(/77 New St/.test(rows) && !/^CA$/m.test(rows), `А3: no lone «CA» under a street without a town (${rows})`);
  await tid("measure-place-new").getByRole("button").click();
  await save("1  oak st");
  await p.waitForURL((u) => u.pathname === "/module/gutters/draw" && u.searchParams.get("property") === ONE, { timeout: 8000 });
  await toast("Этот адрес уже есть у клиента: 1 Oak St, Pasadena, CA");
  h.expect((await db()).properties.filter((x) => x.customerId === GC).length === 2, "А3: no second record of one house");

  // А4
  await plus();
  await pick(`lead:${LEAD}`, "Pia");
  h.expect((await tid(`measure-place-${PRO1}`).count()) === 1, "А4: the lead's client's address");
  h.expect((await tid(`measure-place-${PRO1}`).locator('[aria-selected="true"]').count()) > 0 && /^Новый адрес\s+5 Pine St/.test((await tid("measure-places").innerText()).trim()), "А4: the lead's own address is first and marked");
  await shot("lead-places");
  await tid("measure-place-new").getByRole("button").click();
  await save("6 Lead Ave");
  await p.waitForURL((u) => u.pathname === "/module/gutters/draw" && u.searchParams.get("lead") === LEAD && !!u.searchParams.get("property"), { timeout: 8000 });
  const ml = await drawRun();
  await tid("draw-back").getByRole("button").click();
  await until(together, { m: ml, c: PRO, address: "6 Lead Ave", lead: LEAD }, "А4: the measurement keeps the lead and the address, the estimate is there");

  // А6
  const estOf = (d, mid) => d.estimates.filter((e) => (e.doc?.options ?? []).some((o) => o.lines.some((l) => l.source?.measurementId === mid)));
  /** «Новый замер» pressed on a card: his addresses; the form and the addresses closed — the card again */
  const askedFrom = async (card, press, n) => {
    const had = (await db()).properties.filter((x) => x.customerId === n).length;
    await press();
    await tid("measure-places").waitFor({ timeout: 8000 });
    await tid("measure-place-new").getByRole("button").click();
    await street().waitFor({ timeout: 5000 });
    await tid("sheet-back").click();
    await tid("measure-places").waitFor({ timeout: 5000 });
    await pressEscUntilClosed(p, tid("measure-places"));
    await p.waitForURL((u) => u.pathname === card, { timeout: 8000 });
    h.expect((await db()).properties.filter((x) => x.customerId === n).length === had, `closed at every step — ${card} again, nothing is made`);
  };
  const fromLead = async () => {
    await tid("module-gutters-measure-new").waitFor({ timeout: 8000 });
    await sheetGone(p);
    await tid("module-gutters-measure-new").getByRole("button").click();
  };
  await h.go(`/lead/${LEAD}`);
  await askedFrom(`/lead/${LEAD}`, fromLead, PRO);
  const before = estOf(await db(), ml)[0];
  await fromLead();
  await tid(`measure-place-${PRO1}`).getByRole("button").click();
  const mb = await drawRun();
  h.expect(mb !== ml, "А6: a measurement of its own");
  await tid("draw-back").getByRole("button").click();
  await p.waitForURL((u) => u.pathname === `/lead/${LEAD}`, { timeout: 8000 });
  await until(together, { m: mb, c: PRO, address: "5 Pine St", lead: LEAD }, "А6: an estimate of its own at the second address");
  await until(together, { m: ml, c: PRO, address: "6 Lead Ave", lead: LEAD }, "А6: the first stays at the first");
  const d6 = await db();
  const [ea, eb] = [estOf(d6, ml)[0], estOf(d6, mb)[0]];
  h.expect(ea.id === before.id && eb.id !== ea.id && JSON.stringify(ea.doc) === JSON.stringify(before.doc), "А6: the draft of the first address is as it was");
  await h.go(`/lead/${LEAD}?section=estimates`);
  if (!(await tid(`lead-estimate-${ea.id}`).count())) await p.getByRole("tab", { name: /^Сметы/ }).locator("visible=true").first().click();
  for (const [e, at] of [[ea, "6 Lead Ave"], [eb, "5 Pine St"]]) {
    await tid(`lead-estimate-${e.id}`).waitFor({ timeout: 8000 });
    h.expect((await tid(`lead-estimate-${e.id}`).innerText()).includes(at), `А6: the lead shows the estimate of ${at}`);
  }
  await shot("lead-two-estimates");

  // А7
  const st7 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = st7.db.moduleData.gutters;
  st7.db.customers.push({ ...base, id: "c-e2e-solo", number: "CLT-5524", name: "Sol Solo", phone: "6265555524", status: "active" });
  st7.db.properties.push({ ...st7.db.properties[0], id: "p-e2e-solo", customerId: "c-e2e-solo", address: "8 Solo Ct", city: "Pasadena, CA" });
  g.measurements.push({ ...g.measurements.find((x) => x.id === mb), id: "m-e2e-solo", propertyId: "p-e2e-solo", leadId: null });
  g.elements.push(...g.elements.filter((x) => x.measurementId === mb).map((x) => ({ ...x, id: `${x.id}-solo`, measurementId: "m-e2e-solo" })));
  await h.seed(KEY, st7);
  await h.go("/client/c-e2e-solo");
  await askedFrom("/client/c-e2e-solo", () => objCreate(p, "client-screen", "client-measure-new"), "c-e2e-solo");
  await sheetGone(p);
  await objCreate(p, "client-screen", "client-measure");
  await p.waitForURL((u) => u.pathname === "/module/gutters/view" && u.searchParams.get("m") === "m-e2e-solo", { timeout: 8000 });

  // А5
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(ml)}`);
  await tid("draw-who").getByRole("button").click();
  await p.getByRole("menuitem", { name: "Сменить клиента…", exact: true }).click();
  await tid("link-sheet").waitFor({ timeout: 5000 });
  await tid("link-tabs").getByRole("tab").nth(1).click();
  await tid("link-search").locator("input").fill("Pia");
  await linkToClient(p, PRO, PRO1);
  await until((d, a) => { const x = d.moduleData.gutters.measurements.find((y) => y.id === a.ml); return x.propertyId === a.at && x.leadId === a.lead; }, { ml, at: PRO1, lead: LEAD }, "А5: another address of the same client — the lead stays");

};
