/**
 * e2e 5522 — the address of a new measurement (#5511; founder 26.12: the general contractor «дает там 10, допустим, адресов в месяц… мне некуда
 * вписать адрес»). Every view, by testID.
 * А1 ДАНО клиент с ОДНИМ адресом; КОГДА «＋ → Новый замер» и его строка (одна на клиента) ТОГДА «Для какого адреса замер?»: «Новый адрес» и его адрес;
 *    КОГДА «‹ Назад» ТОГДА снова клиенты; КОГДА форму адреса закрыли без сохранения ТОГДА снова адреса, у клиента по-прежнему один.
 * А2 КОГДА «Новый адрес» вписан ТОГДА чертёж этого адреса, адрес у клиента; КОГДА с чертежа вышли ТОГДА смета на этот адрес, заказчик — клиент,
 *    а экран — тот, откуда начали («Сегодня»).
 * А3 КОГДА в замере «⋯ → Сменить адрес» и прежний адрес ТОГДА замер и его черновик сметы — там, тост об обоих; «Вернуть» — оба обратно.
 * А4 ДАНО смета отправлена; КОГДА адрес замера сменили ТОГДА смета прежняя, замер говорит, что она на другой адрес; «Взять адрес сметы» — снова вместе.
 * А5 ДАНО лид с клиентом; КОГДА «Новый замер» и лид ТОГДА тоже вопрос об адресе; новый адрес — у клиента, замер помнит и лида, и адрес.
 * А6 ДАНО у клиента два адреса; КОГДА «Замер» с его карточки ТОГДА в выборе есть «Новый адрес», он открывает форму; закрыли — адреса, ещё раз — карточка.
 */
const { enableGutters, skipLength, savedOnce, pressUndo } = require("../gutters.cjs");
const { objCreate, objMore } = require("../objectScreen.cjs");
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
  await shot("places");
  await tid("sheet-back").click();
  await tid("est-client-pick").waitFor({ timeout: 5000 });
  await pick(`client:${GC}`, "Gus");
  await tid("measure-place-new").getByRole("button").click();
  await street().waitFor({ timeout: 5000 });
  await shot("new-address");
  await pressEscUntilClosed(p, street());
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
  const view = async () => {
    await h.go(`/module/gutters/view?m=${encodeURIComponent(m)}`);
    await tid("view-head").waitFor({ timeout: 8000 });
  };
  const change = async () => {
    await objMore(p, "view", "view-more-address");
    await tid("link-places").waitFor({ timeout: 5000 });
  };
  const toast = (re) => p.waitForFunction((x) => [...document.querySelectorAll('[data-testid="toast-text"]')].some((e) => e.getClientRects().length && new RegExp(x).test(e.textContent)), re, { timeout: 5000 }).then(() => h.expect(true, `the toast «${re}»`), () => h.expect(false, `the toast «${re}»`));
  await view();
  await change();
  await shot("change");
  await tid(`link-place-${ONE}`).getByRole("button").click();
  await toast("Адрес замера и сметы: 1 Oak St");
  await until(together, { m, c: GC, address: "1 Oak St" }, "А3: the measurement and its draft went together");
  await pressUndo(p);
  await until(together, { m, c: GC, address: "77 New St" }, "А3: «Вернуть» — both back");

  // А4
  const st2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const est = st2.db.estimates.find((e) => (e.doc?.options ?? []).some((o) => o.lines.some((l) => l.source?.measurementId === m)));
  est.status = "sent";
  est.sentAt = est.lastSentAt = new Date().toISOString();
  await h.seed(KEY, st2);
  await view();
  h.expect((await p.getByTestId("view-elsewhere").count()) === 0, "А4: together — nothing is said");
  await change();
  await tid(`link-place-${ONE}`).getByRole("button").click();
  await toast("осталась на прежнем");
  await tid("view-elsewhere").waitFor({ timeout: 5000 });
  h.expect(/77 New St/.test(await tid("view-elsewhere").innerText()), "А4: the measurement says where its estimate is");
  await sheetGone(p);
  await shot("elsewhere");
  const d4 = await db();
  h.expect(d4.estimates.find((e) => e.id === est.id).status === "sent" && d4.properties.find((x) => x.id === d4.estimates.find((e) => e.id === est.id).propertyId).address === "77 New St", "А4: the sent estimate is as it was");
  await tid("view-elsewhere").getByRole("button", { name: "Взять адрес сметы" }).click();
  await until(together, { m, c: GC, address: "77 New St" }, "А4: together again");
  await tid("view-elsewhere").waitFor({ state: "hidden", timeout: 5000 });

  // А5
  await plus();
  await pick(`lead:${LEAD}`, "Pia");
  h.expect((await tid(`measure-place-${PRO1}`).count()) === 1, "А5: the lead's client's address");
  await tid("measure-place-new").getByRole("button").click();
  await save("6 Lead Ave");
  await p.waitForURL((u) => u.pathname === "/module/gutters/draw" && u.searchParams.get("lead") === LEAD && !!u.searchParams.get("property"), { timeout: 8000 });
  const ml = await drawRun();
  await tid("draw-back").getByRole("button").click();
  await until(together, { m: ml, c: PRO, address: "6 Lead Ave", lead: LEAD }, "А5: the measurement keeps the lead and the address, the estimate is there");

  // А6
  await h.go(`/client/${GC}`);
  await objCreate(p, "client-screen", "client-measure");
  await tid("module-gutters-measure-pick-new").waitFor({ timeout: 5000 });
  await shot("client-pick");
  await tid("module-gutters-measure-pick-new").getByRole("button").click();
  await street().waitFor({ timeout: 8000 });
  await pressEscUntilClosed(p, street());
  await tid("measure-places").waitFor({ timeout: 5000 });
  await pressEscUntilClosed(p, tid("measure-places"));
  await p.waitForURL((u) => u.pathname === `/client/${GC}`, { timeout: 8000 });
  h.expect((await db()).properties.filter((x) => x.customerId === GC).length === 2, "А6: closed at every step — nothing is made");
};
