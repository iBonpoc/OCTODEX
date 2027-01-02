/**
 * e2e 5571 — a draft of an estimate is one screen: its editor (spec 93; the founder 31.12: «если это черновик… у нас смета всегда в одном типа виде»).
 * С1. ДАНО черновик КОГДА открыли `/estimate/<id>` ТОГДА поля и «‹», карандаша и «Готово» нет; нажатие на позицию раскрывает её здесь же, адрес прежний.
 * С2. ДАНО старая ссылка `/estimate/new?id=&line=` КОГДА открыли ТОГДА адрес `/estimate/<id>`, строка раскрыта.
 * С4. ДАНО черновик с правкой КОГДА сразу «Отправить» ТОГДА в окне новая сумма, правка записана, экран прежний.
 * С5. ДАНО мастер и смета офиса КОГДА открыли любой из двух адресов ТОГДА просмотр, полей, «⋯ → Подписать сейчас» и расходов нет.
 * С6. ДАНО черновик с незаписанной правкой КОГДА «Подписать сейчас» ТОГДА в документе новая сумма, прибыли нет; подписал — «Подпись получена», «Готово», просмотр подписанной.
 * С6а. ДАНО черновик с незаписанной правкой КОГДА сразу «⋯ → PDF» ТОГДА в документе новая сумма, не прежняя.
 * С6б. ДАНО позиция без цены КОГДА «Подписать сейчас → Исправить» ТОГДА окно закрыто, эта позиция раскрыта.
 * С7. ДАНО раскрытая строка КОГДА смету отправили в другом окне ТОГДА набранное на месте, экран сам не сменился.
 * С8. ДАНО отправленная КОГДА открыли ТОГДА просмотр, как раньше.
 * С10. ДАНО черновик КОГДА `?send=1` ТОГДА редактор с окном отправки.
 * С11. ДАНО черновик КОГДА ушли к клиенту и открыли ту же смету ТОГДА тот же экран, второго редактора нет.
 * С12. ДАНО мастер и его черновик КОГДА открыли ТОГДА правка, «Отправит офис», «Отправить» нет, «Подписать сейчас» объясняет, когда подпишут.
 * С13. ДАНО черновик с правкой КОГДА «⋯ → Удалить» ТОГДА смета в Корзине, «Вернуть» возвращает её с правкой.
 * С13а. ДАНО черновик с неверным числом КОГДА «⋯ → Удалить» ТОГДА удалён всё равно.
 * С14. ДАНО черновик, который уходил клиенту КОГДА открыли ТОГДА над кнопкой сказано, что у клиента прежняя версия или когда отправляли.
 */
const line = require("../estimateLine.cjs");
const { objSection } = require("../objectScreen.cjs");
const { openedDoc, closeDoc } = require("../docView.cjs");
const { settle } = require("../settle.cjs");

const setRole = (h, r) => h.seed("octo.role.v1", r);

exports.run = async (h) => {
  const p = h.page;
  const phone = h.layout.width < 820;
  const KEY = "octo.db.v5", ID = "e-5571", URL1 = `/estimate/${ID}`;
  const all = (x) => p.getByTestId(x).locator("visible=true");
  const tid = (x) => all(x).first();
  const no = async (x, what) => h.expect((await all(x).count()) === 0, what);
  const path = () => new URL(p.url()).pathname;
  const state = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const mine = async () => (await state()).db.estimates.find((e) => e.id === ID);
  const qtyIs = (q) => p.waitForFunction(([k, id, v]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === id)?.doc.options[0].lines.find((l) => l.id === "r")?.quantity === v, [KEY, ID, q], { timeout: 8000 });
  const qty = () => p.locator('[data-testid="est-qty-r"] input').locator("visible=true").first();

  await h.go("/today");
  const first = await state();
  const base = first.db.estimates.find((e) => e.doc && e.customerId && e.propertyId);
  const made = (over = {}) => {
    const doc = JSON.parse(JSON.stringify(base.doc));
    doc.options = [{ ...doc.options[0], sections: undefined, lines: [
      { id: "g", group: "material", name: "Gutter 5571", quantity: "10", unit: "ft", unitPriceCents: 1000, unitCostCents: 500 },
      { id: "r", group: "labor", name: "Removal 5571", quantity: "1", unit: "ea", unitPriceCents: 35000, unitCostCents: 9000 },
    ] }];
    doc.settings = { ...doc.settings, discount: null, tax: { ...doc.settings.tax, enabled: false }, deposit: { kind: "none" } };
    return { ...base, id: ID, number: "EST-5571", title: "Work 5571", status: "draft", leadId: undefined, sentAt: undefined, lastSentAt: undefined, viewedAt: undefined, token: undefined, approval: undefined, countersign: undefined, createdBy: undefined, totalCents: 45000, doc, ...over };
  };
  /** the phone as it was, with this estimate */
  const put = async (over) => {
    const st = JSON.parse(JSON.stringify(first));
    st.db.estimates = [...st.db.estimates, made(over)];
    await h.seed(KEY, st);
  };
  const openR = async () => { await tid("est-line-r").click(); await qty().waitFor({ timeout: 8000 }); };
  const back = async () => { await line.leave(h); await settle(p); };

  // С1
  await put();
  await h.go(URL1);
  await line.ready(h);
  for (const x of ["ue-save", "est-edit", "hdr-close", "estimate-head-status"]) await no(x, `С1: no «${x}» on a draft`);
  h.expect((await all("est-bar-send").count()) === 1, "С1: one «Отправить»");
  const home1 = base && first.db.properties.find((x) => x.id === base.propertyId), town = home1.city.split(",")[0];
  h.expect((await tid("est-client-card").innerText()).replace(/\s+/g, " ").includes(town), `С1: the client with the street and the town (${town})`);
  await no("est-send-reason", "С1: never sent — «Черновик» in the header says it, nothing over the button");
  await no("ue-save-reason", "С1: … on the wide screens too");
  // #5571: no window «Сведения» — «Направление» is a row of the card «Замер и направление», in the page
  await tid("est-links").getByText(/^Направление$/).first().waitFor({ timeout: 8000 });
  h.expect((await tid("est-links").getByTestId("dir-row").count()) === 1 && (await all("est-facts-open").count()) === 0, "С1: «Направление» once, in the page");
  await openR();
  h.expect(path() === URL1, "С1: the line opens here");

  // С2
  await h.go(`/estimate/new?id=${ID}&line=r`);
  await qty().waitFor({ timeout: 8000 });
  h.expect(path() === URL1, "С2: the old link leads to the one screen");

  // С4: typed and sent at once
  await qty().fill("2");
  await tid("est-bar-send").click();
  await h.sheet().getByText(/\$800/).first().waitFor({ timeout: 8000 });
  await qtyIs("2");
  h.expect(path() === URL1 && (await all("estimate-editor").count()) === 1, "С4: the same screen under the sheet");
  await h.shot("send");

  // С10
  await put();
  await h.go(`${URL1}?send=1`);
  await h.sheet().getByText(/\$450/).first().waitFor({ timeout: 8000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, h.sheet());
  await tid("est-bar-send").waitFor({ timeout: 5000 });

  // С6
  await openR();
  await qty().fill("3");
  await line.editorMenu(h, "est-act-sign");
  const sign = tid("est-sign-now");
  await sign.getByText(/\$1,150/).first().waitFor({ timeout: 8000 });
  h.expect(!/Прибыль|Себестоимость|Profit|\$270\.00/.test(await sign.innerText()), "С6: no costs on the client's page");
  await h.sign("Linda 5571");
  await tid("est-sign-done").waitFor({ timeout: 8000 });
  await h.shot("signed");
  h.expect((await mine()).status === "awaiting_countersign" && !!(await mine()).approval, "С6: signed");
  await tid("est-sign-done-ok").click();
  await tid("estimate-head-status").waitFor({ timeout: 8000 });
  await no("estimate-editor", "С6: the signed one is read");

  // С6а
  await put();
  await h.go(URL1);
  await openR();
  await qty().fill("5");
  await line.editorMenu(h, "est-act-pdf");
  const pdf = await openedDoc(p, "Removal 5571");
  h.expect(/1,850/.test(pdf), "С6а: the PDF has the new sum");
  await closeDoc(p);

  // С6б
  const noPrice = made();
  noPrice.doc.options[0].lines[1] = { ...noPrice.doc.options[0].lines[1], unitPriceCents: 0, source: { module: "gutters", key: "k.5571", noPrice: true } };
  await put({ doc: noPrice.doc });
  await h.go(URL1);
  await line.ready(h);
  const textX = (await tid("est-times-r").boundingBox()).x, markX = (await p.locator('[data-testid="ue-line-mark-module-r"] svg').locator("visible=true").first().boundingBox()).x;
  h.expect(Math.abs(textX - markX) <= 2, `«Из замера» stands on the left line of the text (${textX}, ${markX})`);
  await line.editorMenu(h, "est-act-sign");
  await tid("sign-check-edit").getByRole("button").click();
  await tid("est-price-r").waitFor({ timeout: 8000 });
  await all("est-sign-now").first().waitFor({ state: "hidden", timeout: 5000 }); // the client's window is closed

  // С7: sent in another window of this browser while a line is open here
  await put();
  await h.go(URL1);
  await openR();
  await qty().fill("7");
  const st = await state();
  const now = new Date().toISOString();
  st.db.estimates = st.db.estimates.map((e) => (e.id === ID ? { ...e, status: "sent", sentAt: now, lastSentAt: now } : e));
  await h.seedFromOtherWindow(KEY, st);
  await p.clock.runFor(1500);
  h.expect((await qty().inputValue()) === "7" && path() === URL1, "С7: what is typed stays on the screen");

  // С8
  await put({ status: "sent", sentAt: now, lastSentAt: now });
  await h.go(URL1);
  await tid("estimate-head-status").waitFor({ timeout: 8000 });
  await no("estimate-editor", "С8: a sent one is read");
  await no("est-qty-r", "С8: no fields");

  // С14
  await put({ lastSentAt: now });
  await h.go(URL1);
  await line.ready(h);
  const why = "est-send-reason"; // over the buttons of the pinned bar (#5571: every width)
  const said = (await tid(why).innerText()).trim();
  h.expect(said.length > 3 && !/не видел/.test(said), `С14: what the client has is said over the button (${said})`);

  // С11: the client's card over the draft, the draft again from there
  await put();
  await h.go(URL1);
  await line.ready(h);
  await tid("est-client-card").click();
  await p.waitForURL(/\/client\//, { timeout: 8000 });
  await objSection(p, "client-screen", "estimates");
  await p.getByText(/EST-5571/).locator("visible=true").first().click();
  await p.waitForURL((u) => u.pathname === URL1, { timeout: 8000 });
  await line.ready(h);
  h.expect((await p.getByTestId("estimate-editor").count()) === 1, "С11: the same editor, never a second one");
  await back();
  h.expect(/\/client\//.test(path()), `С11: «‹» goes back to the client, not «${path()}»`);

  // С13а: thrown away though it cannot be saved (no line left)
  await put();
  await h.go(URL1);
  await openR();
  await qty().fill("abc");
  await line.editorMenu(h, "est-act-delete");
  const yes0 = all("trash-confirm").or(h.sheet().getByRole("button", { name: /Удалить/ }));
  if (await yes0.count()) await yes0.last().click();
  await p.waitForFunction((u) => location.pathname !== u, URL1, { timeout: 8000 });

  // С13
  await put();
  await h.go(URL1);
  await openR();
  await qty().fill("4");
  await line.editorMenu(h, "est-act-delete");
  const yes = all("trash-confirm").or(h.sheet().getByRole("button", { name: /Удалить/ }));
  if (await yes.count()) await yes.last().click();
  await p.waitForFunction((u) => location.pathname !== u, URL1, { timeout: 8000 });
  h.expect(await line.undo(h), "С13: «Вернуть»");
  await qtyIs("4");

  // С12: the technician's own
  await put({ createdBy: first.db.me });
  await h.go("/today");
  await setRole(h, "tech");
  await h.go("/today");
  const me = (await state()).db.me;
  const st2 = await state();
  st2.db.estimates = st2.db.estimates.map((e) => (e.id === ID ? { ...e, createdBy: me } : e));
  await h.seed(KEY, st2);
  await h.go(URL1);
  await line.ready(h);
  await no("est-bar-send", "С12: no «Отправить»");
  await p.getByText(/тправит офис/).locator("visible=true").first().waitFor({ timeout: 5000 });
  await h.shot("tech");
  await line.editorMenu(h, "est-act-sign");
  await tid("sign-after-send").waitFor({ timeout: 8000 });

  // С5: the office's
  const st3 = await state();
  st3.db.estimates = st3.db.estimates.map((e) => (e.id === ID ? { ...e, createdBy: "someone-else" } : e));
  await h.seed(KEY, st3);
  for (const u of [URL1, `/estimate/new?id=${ID}`]) {
    await h.go(u);
    await no("estimate-editor", `С5: no editor at ${u}`);
    await no("est-act-sign", "С5: no draft's menu");
  }
};
