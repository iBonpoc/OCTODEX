/**
 * e2e 5591 (#5571 PR 3, founder 31.12) — a line WITH A PRICE hidden from the client, every view, by testID:
 * - the eye of the open line and «⋯ → Скрыть от клиента» hide it at once, no question; the dashed frame, «Скрыто от клиента», its sum in the row and in «Итого» — the same;
 *   «Вернуть» shows it (the swipe — 5517, 309, 302);
 * - a new price typed in leaves it hidden; «На выбор клиента» and hidden — one takes the other off, «Вернуть» brings both back;
 * - «Как увидит клиент»: «Other labor», «Other services» with the sum, no name, the same total;
 * - sent: the page /p/ — the same, and in Spanish for a client who reads it; the estimate's name is not made of hidden lines; the office still reads the names.
 * - saved as a template: the marks are kept; the estimate made from it — hidden still, the same total, no name for the client.
 * Every name that must not go out has «SECRET» in it.
 */
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const gone = (id) => p.waitForFunction((x) => ![...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getBoundingClientRect().height > 0), id, { timeout: 4000 });
  const flat = async (loc) => (await loc.innerText()).replace(/\s+/g, " ");

  /** a line typed by hand; its id, folded */
  const add = async (name, price, qty, kind) => {
    await line.press(h, "new");
    const id = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
    await vis(`[data-testid="est-name-${id}"] textarea`).first().fill(name);
    await vis(`[data-testid="est-qty-${id}"] input`).first().fill(qty);
    await vis(`[data-testid="est-price-${id}"] input`).first().fill(price);
    if (kind) {
      await tid(`est-kind-${id}-button`).click();
      await tid(`est-kind-${id}-${kind}`).click();
    }
    await line.fold(h);
    return id;
  };
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await line.ready(h);
  await add("Gutter cleaning", "100", "1");
  const screws = await add("SECRET screws", "12.50", "3");
  const crew = await add("SECRET crew", "300", "1", "labor");
  const total = () => flat(tid("est-totals"));
  await tid("est-totals").waitFor({ timeout: 5000 });
  const open = await total();
  h.expect(/\$437\.50/.test(open), `the total before: ${open}`);

  // the eye of the open line: hidden at once, no question; «Вернуть»; again
  await tid(`est-line-${screws}`).click();
  await h.shot("open-eye");
  const eye = () => tid(`est-eye-${screws}`).getByRole("button");
  h.expect(/Скрыть от клиента/.test((await eye().getAttribute("aria-label")) ?? ""), "the eye says what it does");
  await eye().click();
  await tid(`sort-frame-l:${screws}`).waitFor({ timeout: 4000 });
  h.expect(await line.undo(h), "«Вернуть» of the eye");
  await gone(`sort-frame-l:${screws}`);
  await eye().click();
  await tid(`sort-frame-l:${screws}`).waitFor({ timeout: 4000 });
  h.expect(/Видно клиенту/.test((await eye().getAttribute("aria-label")) ?? ""), "hidden: the eye shows it back");
  // another price: hidden still
  await vis(`[data-testid="est-price-${screws}"] input`).first().fill("20");
  await h.shot("open-hidden");
  await line.fold(h);
  await tid(`est-hidden-${screws}`).waitFor({ timeout: 4000 });
  h.expect(/Скрыто от клиента/.test(await flat(tid(`est-hidden-${screws}`))) && /\$60\.00/.test(await flat(tid(`est-sum-${screws}`))), "the folded row: the mark and its own sum");
  h.expect((await tid(`sort-frame-l:${screws}`).evaluate((e) => getComputedStyle(e).borderTopStyle)) === "dashed", "the one frame of a hidden line");

  // from «⋯»; the total is the same
  await line.menu(h, crew);
  await tid(`est-act-hide-${crew}`).waitFor({ timeout: 4000 });
  await require("../settle.cjs").settle(p);
  await h.shot("menu");
  await tid(`est-act-hide-${crew}`).click();
  await tid(`est-hidden-${crew}`).waitFor({ timeout: 4000 });
  const hid = await total();
  h.expect(/\$460\.00/.test(hid), `hidden lines stay in the total: ${hid}`);
  await require("../settle.cjs").settle(p);
  await h.shot("rows");

  // «На выбор клиента»: what he chooses he sees — and hiding takes the choice off; one «Вернуть» for both
  await tid(`est-line-${crew}`).click();
  const choice = p.getByRole("switch", { name: "На выбор клиента" }).first();
  await choice.click();
  await gone(`sort-frame-l:${crew}`);
  await eyeOf(crew).click();
  await tid(`sort-frame-l:${crew}`).waitFor({ timeout: 4000 });
  h.expect((await choice.getAttribute("aria-checked")) === "false", "hidden: the client does not choose it");
  h.expect(await line.undo(h), "«Вернуть»");
  await gone(`sort-frame-l:${crew}`);
  h.expect((await choice.getAttribute("aria-checked")) === "true", "«Вернуть»: his to choose again");
  await eyeOf(crew).click();
  await tid(`sort-frame-l:${crew}`).waitFor({ timeout: 4000 });
  await line.fold(h);
  h.expect(/\$460\.00/.test(await total()), "in the total again");

  // what the client will see
  const page = async (where, text, words) => {
    h.expect(!/SECRET/.test(text), `${where}: no name of a hidden line`);
    for (const w of words) h.expect(text.includes(w), `${where}: «${w}» (${text.slice(0, 600)})`);
  };
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").waitFor({ timeout: 5000 });
  await tid("est-client-view").getByTestId("est-client-total").waitFor({ timeout: 5000 });
  await require("../settle.cjs").settle(p);
  await page("«Как увидит клиент»", await flat(tid("est-client-view")), ["Gutter cleaning", "Other labor", "$300.00", "Other services", "$60.00", "$460.00"]);
  await tid("est-client-view").getByTestId("est-client-line-rest-1").scrollIntoViewIfNeeded();
  await h.shot("client-view");
  await tid("est-client-view").getByTestId("sheet-close").click();
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });

  // sent: the client's page
  await line.saveSend(h);
  await tid("send-copy").click();
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates?.some((e) => e.status === "sent" && e.token && e.doc?.options?.[0]?.lines?.some((l) => l.name === "SECRET crew")), KEY, { timeout: 8000 });
  const est = (await h.db()).estimates.find((e) => e.doc?.options?.[0]?.lines?.some((l) => l.name === "SECRET crew"));
  h.expect(est.title === "Gutter cleaning", `the estimate's name: ${est.title}`);
  h.expect(est.totalCents === 46000, `the total kept: ${est.totalCents}`);
  h.expect(JSON.stringify(est.doc.options[0].lines.map((l) => [l.name, !!l.bundled, l.clientVisible !== false])) === JSON.stringify([["Gutter cleaning", false, true], ["SECRET screws", true, true], ["SECRET crew", true, true]]), "the office keeps the names and the marks");
  await h.go(`/p/${est.token}`);
  await tid("est-client-total").waitFor({ timeout: 8000 });
  await page("/p/", await flat(p.locator("body")), ["Gutter cleaning", "Other labor", "$300.00", "Other services", "$60.00", "$460.00"]);
  await h.shot("portal");

  // a client who reads Spanish
  const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const e = s.db.estimates.find((x) => x.id === est.id), c = s.db.customers.find((x) => x.id === e.customerId);
  c.people = [{ ...(c.people?.[0] ?? { id: `${c.id}-main`, name: c.name, role: "main", phones: [], emails: [] }), language: "es" }, ...(c.people ?? []).slice(1)];
  s.db.estimates.push({ ...e, id: "es-5591", number: "EST-5591", token: "es5591es5591es5591es5591es5591es", status: "draft", sentAt: undefined });
  await h.seed(KEY, s);
  await h.go("/estimate/new?id=es-5591");
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").getByTestId("est-client-total").waitFor({ timeout: 8000 });
  await page("in Spanish", await flat(tid("est-client-view")), ["Otra mano de obra", "Otros servicios", "$460.00"]);

  // saved as a template, and an estimate made from it: hidden still, the client reads no name (PR 4)
  await h.go(`/estimate/${est.id}`);
  await require("../estimateMenu.cjs").estAct(p, "template");
  await tid("est-tpl-save-sheet").waitFor({ timeout: 8000 });
  await tid("est-tpl-save-name").locator("input").fill("Tpl 5591");
  await tid("est-tpl-save").getByRole("button").click();
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).db.estimateTemplates?.some((x) => x.name === "Tpl 5591"), KEY, { timeout: 8000 });
  const tpl = (await h.db()).estimateTemplates.find((x) => x.name === "Tpl 5591");
  h.expect(tpl.doc.options[0].lines.filter((l) => l.bundled === true).map((l) => l.name).join() === "SECRET screws,SECRET crew", "the template keeps both marks");
  await h.go(`/estimate/new?customerId=c2&propertyId=p2&template=${tpl.id}`);
  await tid("est-totals").waitFor({ timeout: 10000 });
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid^="est-hidden-"]')].filter((x) => x.offsetParent && !x.dataset.testid.startsWith("est-hidden-frame")).length === 2, null, { timeout: 5000 });
  h.expect(/\$460\.00/.test(await total()), "from the template: the same total");
  await h.shot("from-template");
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").getByTestId("est-client-total").waitFor({ timeout: 8000 });
  await page("from the template", await flat(tid("est-client-view")), ["Otra mano de obra", "$300.00", "Otros servicios", "$60.00", "$460.00"]);

  function eyeOf(id) {
    return tid(`est-eye-${id}`).getByRole("button");
  }
};
