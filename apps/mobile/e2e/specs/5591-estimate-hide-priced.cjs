/**
 * e2e 5591 (#5571; founder 01.01.2027: «позиции, у которых есть продажная стоимость … договаривались, что так никогда не будет») — every view, by testID:
 * С1. ДАНО позиция с ценой КОГДА глаз, «⋯ → Скрыть от клиента» ТОГДА оба бледные, сказано «Скрыть можно позицию с ценой $0», позиция видна, «Итого» прежнее.
 * С2. ДАНО позиция за $0 КОГДА глаз ТОГДА скрыта сразу, «Вернуть» показывает; вписали цену ТОГДА снова видна, сказано.
 * С3. ДАНО позиция скрыта с ценой раньше (31.12–01.01) КОГДА смету открыли, правили и отправили ТОГДА она скрыта, клиент читает «Other …» с суммой, имени нет.
 * С4. ДАНО такая позиция КОГДА «Показать» ТОГДА видна клиенту; «Вернуть» — скрыта как была.
 * С5. ДАНО шаблон с такой позицией КОГДА смета из него ТОГДА позиция видна, на строке «Снова видна клиенту».
 * (the swipe — 5517, 309.) Every name that must not go out has «SECRET» in it.
 */
const KEY = "octo.db.v5";

const { settle } = require("../settle.cjs");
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

  // С1: the eye and «⋯» of a line with a price — pale, a press says why, nothing changes
  const eye = (id) => tid(`est-eye-${id}`).getByRole("button");
  const pale = (loc) => loc.evaluate((el) => Math.min(...[el, ...el.querySelectorAll("*")].map((n) => Number(getComputedStyle(n).opacity))) < 1);
  const why = async (what) => {
    const said = p.getByTestId("toast-text").filter({ hasText: "Скрыть можно позицию с ценой $0" });
    await said.first().waitFor({ timeout: 10000 }).catch(() => h.expect(false, `${what}: said why`));
    h.expect((await p.locator('[data-testid^="sort-frame-l:"]').count()) === 0 && (await p.getByRole("button", { name: "Видно клиенту" }).count()) === 0, `${what}: a priced line is not hidden`);
    await said.first().waitFor({ state: "hidden", timeout: 15000 });
  };
  await tid(`est-line-${screws}`).click();
  await settle(p);
  h.expect(await pale(eye(screws)), "the eye of a priced line is pale");
  const reads = await eye(screws).evaluate((el) => document.getElementById(el.getAttribute("aria-describedby") ?? "")?.textContent);
  h.expect(reads === "Скрыть можно позицию с ценой $0", `the screen reader says why: ${reads}`);
  await h.shot("open-eye");
  await eye(screws).click();
  await why("the eye");
  await line.fold(h);
  await line.menu(h, crew);
  await tid(`est-act-hide-${crew}`).waitFor({ timeout: 4000 });
  await settle(p);
  h.expect(/Скрыть можно позицию с ценой \$0/.test(await flat(tid(`est-act-hide-${crew}-note`))), "the item says why");
  await h.shot("menu");
  await tid(`est-act-hide-${crew}`).click();
  await why("«⋯»");
  h.expect((await total()) === open, "the total is the same");

  // С2: at $0 — hidden at once, «Вернуть»; a price typed in shows it
  const gift = await add("SECRET gift", "0", "1");
  await tid(`est-line-${gift}`).click();
  await settle(p);
  h.expect(!(await pale(eye(gift))), "the eye of a $0 line");
  await eye(gift).click();
  await line.hidden(h, gift, true, 4000);
  h.expect(await line.undo(h), "«Вернуть» of the eye");
  await line.hidden(h, gift, false);
  await eye(gift).click();
  await line.hidden(h, gift, true, 4000);
  // one sign of it while it is open: the eye, no mark beside it (founder 01.01)
  h.expect((await vis(`[data-testid="est-hidden-${gift}"]`).count()) === 0, "an open hidden line: the eye alone says it");
  await h.shot("open-hidden");
  await vis(`[data-testid="est-price-${gift}"] input`).first().fill("5");
  await line.hidden(h, gift, false);
  await p.getByText(/снова видна клиенту/i).locator("visible=true").first().waitFor({ timeout: 12000 });
  await tid(`est-trash-${gift}`).getByRole("button").click();
  await gone(`est-line-${gift}`);

  // С3: hidden with their prices while it was allowed — kept so
  await line.save(h);
  const mine = (e) => e.doc?.options?.[0]?.lines?.some((l) => l.name === "SECRET crew");
  await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates?.some((e) => e.doc?.options?.[0]?.lines?.some((l) => l.name === "SECRET crew") && !e.doc.options[0].lines.some((l) => l.name === "SECRET gift")), KEY, { timeout: 8000 });
  const old = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const was = old.db.estimates.find(mine);
  was.title = "Gutter cleaning";
  for (const l of was.doc.options[0].lines) if (/SECRET/.test(l.name)) l.bundled = true;
  await h.seed(KEY, old);
  await h.go(`/estimate/new?id=${was.id}`);
  await line.ready(h);
  await line.hidden(h, screws, true, 8000);
  h.expect(/Скрыто от клиента/.test(await flat(tid(`est-hidden-${screws}`))) && /\$37\.50/.test(await flat(tid(`est-sum-${screws}`))), "kept hidden: the mark and its own sum");
  h.expect((await tid(`sort-frame-l:${screws}`).evaluate((x) => getComputedStyle(x).borderTopStyle)) === "dashed", "the one frame of a hidden line");
  await tid(`est-line-${crew}`).click();
  await settle(p);
  h.expect(!(await pale(eye(crew))) && /Видно клиенту/.test((await eye(crew).getAttribute("aria-label")) ?? ""), "hidden before: the eye shows it");
  // С4
  await eye(crew).click();
  await line.hidden(h, crew, false);
  h.expect(await line.undo(h), "«Вернуть» of «Показать»");
  await line.hidden(h, crew, true, 4000);
  // another edit of it leaves it hidden
  await vis(`[data-testid="est-qty-${crew}"] input`).first().fill("2");
  await line.fold(h);
  await line.hidden(h, crew, true, 4000);
  h.expect(/\$737\.50/.test(await total()), `hidden lines stay in the total: ${await total()}`);
  await settle(p);
  await h.shot("rows");

  // what the client will see
  const page = async (where, text, words) => {
    h.expect(!/SECRET/.test(text), `${where}: no name of a hidden line`);
    for (const w of words) h.expect(text.includes(w), `${where}: «${w}» (${text.slice(0, 600)})`);
  };
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").waitFor({ timeout: 5000 });
  await tid("est-client-view").getByTestId("est-client-total").waitFor({ timeout: 5000 });
  await require("../settle.cjs").settle(p);
  await page("«Как увидит клиент»", await flat(tid("est-client-view")), ["Gutter cleaning", "Other labor", "$600.00", "Other services", "$37.50", "$737.50"]);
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
  h.expect(est.totalCents === 73750, `the total kept: ${est.totalCents}`);
  h.expect(JSON.stringify(est.doc.options[0].lines.map((l) => [l.name, !!l.bundled, l.clientVisible !== false])) === JSON.stringify([["Gutter cleaning", false, true], ["SECRET screws", true, true], ["SECRET crew", true, true]]), "the office keeps the names and the marks");
  await h.go(`/p/${est.token}`);
  await tid("est-client-total").waitFor({ timeout: 8000 });
  await page("/p/", await flat(p.locator("body")), ["Gutter cleaning", "Other labor", "$600.00", "Other services", "$37.50", "$737.50"]);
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
  await page("in Spanish", await flat(tid("est-client-view")), ["Otra mano de obra", "Otros servicios", "$737.50"]);

  // С5: saved as a template (the marks are kept), and an estimate made from it: a new one hides no line with a price — seen, and said on the row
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
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid^="est-unhidden-"]')].filter((x) => x.offsetParent).length === 2, null, { timeout: 5000 });
  h.expect((await p.locator('[data-testid^="sort-frame-l:"]').count()) === 0, "no line with a price is hidden in a new estimate");
  h.expect(/\$737\.50/.test(await total()), "from the template: the same total");
  await h.shot("from-template");
};
