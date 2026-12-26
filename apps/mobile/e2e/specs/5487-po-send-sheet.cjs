/**
 * #5411 — «Отправить поставщику», in the demo: the app itself sends nothing.
 * - the sheet: «Письмо», «SMS», «PDF», «Уже заказал по телефону»; no email / phone — no such row;
 * - a letter and an SMS open the phone with the text in English; «Отправили?» — «Нет» marks nothing and gives the ways again,
 *   «✕» marks nothing, «Да» marks (once, also on a double press) with «Вернуть» → a draft again;
 * - «Уже заказал по телефону» marks at once; a second sending («версия 2») has no «Вернуть»;
 * - a window that did not open, or an order changed while the question stands: nothing is marked, said in the sheet;
 * - the unsaved form is saved before the letter; a new order closed unsent stands on its own screen.
 */
const { chooseWay, answer, step } = require("../poSend.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const press = (id) => tid(id).locator('[role="button"]').first().click();
  const toastSays = (text) => p.getByTestId("toast").filter({ hasText: text }).first().waitFor({ timeout: 6000 });
  const order = async (id = "po-5487") => (await h.db()).purchaseOrders.find((o) => o.id === id);
  const when = async (ok, what, id) => {
    await p.waitForFunction(([src, id]) => {
      const o = (JSON.parse(localStorage.getItem("octo.db.v5")).db.purchaseOrders ?? []).find((x) => x.id === id);
      return !!o && new Function("o", `return ${src}`)(o);
    }, [ok, id ?? "po-5487"], { timeout: 6000 }).catch(() => h.expect(false, what));
    return order(id);
  };
  const DRAFT = 'o.status === "draft"';
  const SENT = 'o.status === "sent"';
  // the phone's mail / SMS: what would be opened is kept (a fresh page each time — set after every go)
  const windows = (fail) => p.evaluate((fail) => {
    window.__opened = [];
    window.open = (u) => { if (fail) throw new Error("blocked"); window.__opened.push(String(u)); return null; };
  }, fail);
  const opened = () => p.evaluate(() => window.__opened);
  const gone = () => p.getByTestId("po-way-pick").waitFor({ state: "detached", timeout: 6000 });

  const line = { catalogItemId: "cat-railing", name: "Railing bracket", supplierSku: "RB-7", unit: "ea", receivedQty: "0", checkPack: false, costCents: 1000 };
  const draft = (id) => ({ id, supplierId: "sup-hd", jobId: "j2", status: "draft", revision: 0, rowVersion: 2, fulfillment: "delivery", deliverTo: "12 Oak St", printPrices: false, taxRatePpm: 102500, createdAt: new Date().toISOString(), lines: [{ ...line, id: `${id}-1`, position: 0, qty: "12" }] });
  await h.go("/today");
  const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  box.db.suppliers = box.db.suppliers.map((s) => (s.id === "sup-hd" ? { ...s, email: "orders@example.com", phone: "(555) 010-0100" } : s.id === "sup-sw" ? { ...s, email: "", phone: "" } : s));
  box.db.purchaseOrders = [...(box.db.purchaseOrders ?? []), draft("po-5487"), { ...draft("po-5487-b"), supplierId: "sup-sw" }];
  await h.seed("octo.db.v5", box);
  const open = async (id = "po-5487", fail = false) => {
    await h.go(`/purchase-order/${id}`);
    await tid("po-qty-0").waitFor({ timeout: 8000 });
    await windows(fail);
    await press("po-send");
    await step(p, "pick");
  };

  // a letter: the form is saved first, the text is the supplier's (English), «Нет» marks nothing
  await h.go("/purchase-order/po-5487");
  await windows(false);
  await p.getByPlaceholder("Примечание для поставщика").last().fill("Gate code 12");
  await press("po-send");
  await step(p, "pick");
  h.expect((await order()).note === "Gate code 12", "the form is saved before the letter");
  for (const way of ["email", "sms", "pdf", "phone"]) h.expect(await p.getByTestId(`po-way-${way}`).count() === 1, `the row «${way}»`);
  await h.shot("ways");
  await chooseWay(p, "email");
  await step(p, "ask");
  const [mail] = await opened();
  const letter = decodeURIComponent(mail || "");
  h.expect(/^mailto:orders@example\.com\?subject=Purchase order/.test(letter), `a letter to the supplier: ${letter.slice(0, 120)}`);
  for (const part of ["Deliver to: 12 Oak St", "12 ea · Railing bracket · SKU RB-7", "$10.00 / ea · $120.00", "Total: $132.30", "Note: Gate code 12"]) h.expect(letter.includes(part), `the letter holds «${part}»: ${letter}`);
  h.expect(/Home Depot · заказ/.test(await tid("po-way-ask").innerText()), "asked about this supplier's order");
  h.expect((await order()).status === "draft", "nothing is marked while asked");
  await h.shot("asked");
  await answer(p, false);
  await step(p, "pick");
  h.expect((await order()).status === "draft" && (await order()).revision === 0, "«Нет»: nothing is marked, the ways again");
  // «✕» on the question
  await chooseWay(p, "email");
  await step(p, "ask");
  await h.sheet().getByTestId("sheet-close").click();
  await p.getByTestId("po-way-ask").waitFor({ state: "detached", timeout: 6000 });
  h.expect((await order()).status === "draft", "«✕»: nothing is marked");

  // the window did not open: nothing is marked, said
  await open("po-5487", true);
  await chooseWay(p, "sms");
  await tid("po-way-note").waitFor({ timeout: 6000 });
  h.expect(/SMS не открылись, заказ не отмечен/.test(await tid("po-way-note").innerText()) && (await order()).status === "draft", "a window that did not open: said, not marked");
  // «Повторить» — the same way again, now that the window opens
  await windows(false);
  await step(p, "pick");
  await tid("po-way-retry").click();
  await step(p, "ask");
  h.expect(/^sms:/.test((await opened())[0] || ""), "«Повторить»: the SMS is opened");

  // SMS → «Да» (pressed twice) → sent once → «Вернуть» → a draft
  await open();
  await chooseWay(p, "sms");
  await step(p, "ask");
  h.expect(/^sms:5550100100\?body=Purchase%20order/.test((await opened())[0] || ""), `an SMS with the text: ${(await opened())[0]}`);
  const yes = tid("po-way-yes").locator('[role="button"]').first();
  const b = await yes.boundingBox();
  await yes.click();
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  let o = await when(SENT, "«Да»: marked");
  h.expect(o.revision === 1 && o.supplierName === "Home Depot", `one marking (revision ${o.revision})`);
  await toastSays("Отмечен отправленным");
  h.expect(!/Отправлено/.test(await p.locator("body").innerText()), "never «Отправлено»: the app sends nothing");
  await h.shot("marked");
  await p.locator('[data-testid="toast-undo"]:not([aria-busy="true"])').click();
  o = await when(DRAFT, "«Вернуть»: a draft again");
  h.expect(o.revision === 0, "…as before the sending");

  // the order changes while the question stands: «Да» does not mark another content
  await open();
  await chooseWay(p, "email");
  await step(p, "ask");
  const other = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  other.db.purchaseOrders = other.db.purchaseOrders.map((x) => (x.id === "po-5487" ? { ...x, lines: x.lines.map((l) => ({ ...l, qty: "20" })) } : x));
  await h.seedFromOtherWindow("octo.db.v5", other);
  await p.getByTestId("po-qty-0").locator("input").first().and(p.locator('[value="20"]')).waitFor({ state: "attached", timeout: 6000 });
  await answer(p, true);
  await tid("po-way-note").waitFor({ timeout: 6000 });
  h.expect(/Заказ изменился/.test(await tid("po-way-note").innerText()) && (await order()).status === "draft", "changed: said, not marked, the way again");
  await windows(false);
  await chooseWay(p, "email");
  h.expect(decodeURIComponent((await opened())[0] || "").includes("20 ea · Railing bracket"), "the new text");
  await h.sheet().getByTestId("sheet-close").click();

  // by phone: no question; a double press is one marking
  await open();
  await step(p, "pick");
  const phone = tid("po-way-phone");
  const at = await phone.boundingBox();
  await phone.click();
  await p.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await gone();
  o = await when(SENT, "by phone: marked at once");
  h.expect(o.revision === 1 && !(await p.getByTestId("po-way-ask").count()), "no question, one marking");
  await toastSays("Отмечен отправленным");
  h.expect(await p.getByTestId("toast-undo").count() === 1, "«Вернуть» for the first sending");

  // sent again: «версия 2», no «Вернуть»
  await h.go("/purchase-order/po-5487");
  await press("po-more");
  await tid("po-send-again").click();
  await chooseWay(p, "phone");
  await when('o.revision === 2', "a second sending");
  await toastSays("Отмечен отправленным");
  h.expect(await p.getByTestId("toast-undo").count() === 0, "no «Вернуть» for «версия 2»");

  // edits of a sent order saved by «Отправить снова», and nothing sent: said
  await h.go("/purchase-order/po-5487");
  await p.getByPlaceholder("Примечание для поставщика").last().fill("Gate code 14");
  await press("po-send");
  await step(p, "pick");
  await h.sheet().getByTestId("sheet-close").click();
  await toastSays("Правки сохранены, поставщику не отправлены");
  h.expect((await order()).note === "Gate code 14" && (await order()).revision === 2, "saved, not marked once more");

  // «версия N» marked on another phone while the ways are open: said, not marked once more without a word
  const fromOther = async (patch) => {
    const x = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    x.db.purchaseOrders = x.db.purchaseOrders.map((q) => (q.id === "po-5487" ? { ...q, ...patch } : q));
    await h.seedFromOtherWindow("octo.db.v5", x);
  };
  await h.go("/purchase-order/po-5487");
  await press("po-more");
  await tid("po-send-again").click();
  await step(p, "pick");
  await fromOther({ revision: 3 });
  await chooseWay(p, "phone");
  await tid("po-way-note").waitFor({ timeout: 6000 });
  h.expect((await order()).revision === 3, "sent again on another phone: not marked over it");
  await h.sheet().getByTestId("sheet-close").click();

  // the form of a sent order is edited, and the sending is taken back on another phone: no sheet, the draft is not sent
  await h.go("/purchase-order/po-5487");
  await p.getByPlaceholder("Примечание для поставщика").last().fill("typed over the sent one");
  await fromOther({ status: "draft", revision: 0, sentAt: undefined });
  await tid("po-send").waitFor({ timeout: 6000 });
  await press("po-send");
  await toastSays("заказ снова черновик");
  h.expect(await p.getByTestId("po-way-pick").count() === 0 && (await order()).status === "draft" && (await order()).note !== "typed over the sent one", "taken back: said, nothing is opened, sent or written over it");

  // a supplier with no email and no phone
  await open("po-5487-b");
  h.expect(await p.getByTestId("po-way-email").count() === 0 && (await p.getByTestId("po-way-sms").count()) === 0, "no rows the supplier cannot take");
  h.expect(await p.getByTestId("po-way-pdf").count() === 1 && (await p.getByTestId("po-way-phone").count()) === 1, "PDF and «по телефону» stay");
  await h.shot("no-contacts");
  await tid("po-way-nocontact").getByText("Открыть поставщика").click();
  await p.waitForURL((u) => u.pathname === "/suppliers/sup-sw", { timeout: 6000 });

  // a new order, saved by «Отправить» and closed unsent: its own screen
  await h.go("/purchase-order/new");
  await press("po-supplier");
  await h.sheet().getByTestId("sup-pick-sup-hd").locator('[role="button"]').first().click();
  await press("po-add");
  await h.sheet().getByPlaceholder(/Найти|Search|Поиск/).first().fill("GFCI");
  await h.sheet().getByText("GFCI outlet 20A", { exact: true }).first().click();
  await press("po-send");
  await step(p, "pick");
  await h.sheet().getByTestId("sheet-close").click();
  await p.waitForURL((u) => /\/purchase-order\/(?!new)/.test(u.pathname), { timeout: 6000 });
  const made = p.url().split("/purchase-order/")[1].split("?")[0];
  h.expect((await order(made))?.status === "draft", "saved, not sent, on its own screen");
};
