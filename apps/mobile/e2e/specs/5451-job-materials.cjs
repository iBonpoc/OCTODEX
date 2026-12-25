/**
 * #5318 PR 90-2 (docs/specs/90 §3.1, §3.9): «Материалы для работы», as a person goes through it, on a Gutters job with a measurement.
 * The list → «Сделать заказы» → our own (less to order) → «Не заказывать» → «Вернуть в заказ» → the basket in a draft stays «do not
 * order» → the measurement grows: the draft follows and says so → sent: the list says «В заказе PO-…», «Заказать» makes no second order.
 * Numbers are checked at each step, against what the phone keeps.
 */
const { settle } = require("../settle.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { objSection } = require("../objectScreen.cjs");
const { openedDoc, closeDoc } = require("../docView.cjs");
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const press = (id) => tid(id).locator('[role="button"]').first().click();
  const tap = (id) => tid(id).click();
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")).db);
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const dbWhen = async (ok, what) => {
    let db = await store();
    for (let i = 0; i < 400 && !ok(db); i++) { await frame(); db = await store(); }
    h.expect(ok(db), what);
    return db;
  };
  const textHas = async (id, re, what) => {
    await p.waitForFunction(([i, r]) => new RegExp(r).test([...document.querySelectorAll(`[data-testid="${i}"]`)].filter((e) => e.getClientRects().length).map((e) => e.innerText).join(" ")), [id, re.source], { timeout: 6000 }).catch(async () => {
      h.expect(false, `${what}: «${await tid(id).innerText().catch(() => "—")}»`);
    });
  };
  let job;
  const live = (db) => (db.purchaseOrders || []).filter((o) => o.jobId === job && o.status !== "cancelled");
  const linesOf = (db, item) => live(db).flatMap((o) => o.lines.filter((l) => l.catalogItemId === item));
  const qtyOf = (db, item) => linesOf(db, item).reduce((a, l) => a + Number(l.bomQty ?? l.qty), 0);

  await h.go("/module/gutters/prices");
  await dbWhen((d) => (d.catalog || []).some((c) => c.attributes && c.attributes.part === "gutter"), "the gutter item is made");
  await h.go("/module/gutters/view?m=gm-demo-1&estimate=1");
  await press("view-estimate-ask-action");
  let db = await dbWhen((d) => (d.estimates || []).some((e) => (e.doc?.options || []).some((o) => (o.lines || []).some((l) => l.source && l.source.module === "gutters"))), "the estimate of the measurement");
  const est = db.estimates.find((e) => (e.doc?.options || []).some((o) => (o.lines || []).some((l) => l.source && l.source.module === "gutters")));
  const gutter = db.catalog.find((c) => c.attributes && c.attributes.part === "gutter" && c.attributes.profile);
  const lines = est.doc.options[0].lines;
  const ds = db.catalog.find((c) => c.attributes && c.attributes.part === "downspout" && lines.some((l) => l.catalogItemId === c.id));

  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const busy = new Set((raw.db.purchaseOrders || []).map((o) => o.jobId));
  job = (raw.db.jobs.find((j) => !busy.has(j.id) && j.status !== "done")).id;
  raw.db.jobs = raw.db.jobs.map((j) => (j.id === job ? { ...j, estimateId: est.id } : j));
  // two suppliers: the gutter and the downspout from one, the rest from the other
  raw.db.catalog = raw.db.catalog.map((c) => (c.kind === "material" ? { ...c, supplierId: c.id === gutter.id || c.id === ds.id ? "sup-sw" : "sup-hd" } : c));
  await h.seed("octo.db.v5", raw);
  const toJob = async () => {
    await h.go(`/job/${job}`);
    await objSection(p, "job-screen", "money");
    await tid("job-orders").waitFor({ timeout: 6000 });
  };
  let first = true;
  const toList = async () => {
    await toJob();
    if (first) await h.shot("00-job");
    first = false;
    await tap("job-materials-open");
    await tid("job-materials").waitFor({ timeout: 6000 });
  };
  const openRow = async (item) => {
    await tap(`mat-row-${item}`);
    await tid("mat-sheet").waitFor({ timeout: 5000 });
  };
  const save = async () => {
    await press("mat-save");
    await p.getByTestId("mat-sheet").waitFor({ state: "hidden", timeout: 5000 });
  };

  // 1. the list: what is needed, nothing decided, nothing ordered
  await toList();
  await tid(`mat-row-${gutter.id}`).waitFor({ timeout: 5000 });
  const rowText = await tid(`mat-row-${gutter.id}`).innerText();
  const need = Number(/Заказать\s*([\d.]+) ft/.exec(rowText)?.[1]);
  h.expect(!/Нужно/.test(rowText), "«Нужно» is not said twice where it is the number to order");
  h.expect(need > 56, `the coil's feet are needed, more than the drawn 56 (${rowText})`);
  const dsNeed = Number(/Заказать\s*([\d.]+) ft/.exec(await tid(`mat-row-${ds.id}`).innerText())?.[1]);
  h.expect(dsNeed > 0 && dsNeed % 10 === 0, `the downspout in whole 10′ pieces (${dsNeed})`);
  await h.shot("01-list");

  // 2. the orders are made
  await tap("mat-make");
  db = await dbWhen((d) => qtyOf(d, gutter.id) === need && qtyOf(d, ds.id) === dsNeed, "the drafts hold exactly what the list said");
  h.expect(live(db).every((o) => o.status === "draft"), "drafts only, nothing is sent");
  const drafts = live(db).length;
  h.expect(drafts === 2, "two suppliers — two drafts");
  // the screen stays: the way to each draft by its supplier, no button to choose between two
  await tid("mat-drafts").waitFor({ timeout: 5000 });
  await textHas("mat-drafts", /\d+ позици[яий] · черновик/, "a draft's row says how much is in it and where it stands");
  h.expect(!(await p.getByTestId("mat-make").count()) && !(await p.getByTestId("mat-open-draft").count()), "two drafts: the block, no main button");
  h.expect(await p.locator('[data-testid^="mat-group-draft-"]').count() === 2, "«Черновик ›» at each supplier's group");
  await h.shot("02-after-make");

  // 3. our own: 10 ft less to order, in the window and in the draft
  await toList();
  await openRow(gutter.id);
  await tid("mat-choice-own").click();
  await tid("mat-own").locator("input").first().fill("10");
  await textHas("mat-order", new RegExp(`^${need - 10} ft`), "the window counts the order");
  await settle(p, { quietMs: 400 });
  await h.shot("03-own");
  await save();
  db = await dbWhen((d) => qtyOf(d, gutter.id) === need - 10, "the draft follows our own");
  await textHas(`mat-row-${gutter.id}`, /Со склада: 10 ft/, "the row says our own");
  await textHas(`mat-row-${gutter.id}`, new RegExp(`Заказать\\s*${need - 10} ft`), "the row's number");

  // 4. «Не заказывать», and back
  await openRow(ds.id);
  await tid("mat-choice-skip").click();
  await textHas("mat-order", /^0 ft/, "nothing of it is to be ordered");
  await settle(p, { quietMs: 400 });
  await h.shot("04-skip");
  await save();
  await dbWhen((d) => !linesOf(d, ds.id).length, "its line left the draft");
  await textHas("mat-group-skip", /Не заказываем/, "the group of what is not ordered");
  await h.shot("05-list-skip");
  h.expect(await p.getByTestId("toast").count() === 1, "one toast on the screen: the new one takes the place of the last");
  await tap(`mat-back-${ds.id}`);
  db = await dbWhen((d) => qtyOf(d, ds.id) === dsNeed, "back in the order, the whole quantity");
  await tid("mat-group-skip").waitFor({ state: "hidden", timeout: 5000 });
  h.expect(live(db).length === drafts, "no new draft for it");

  // 5. the basket in a draft is «do not order»: saved, «Заказать» does not bring it back
  const dsOrder = live(db).find((o) => o.lines.some((l) => l.catalogItemId === ds.id));
  await h.go(`/purchase-order/${dsOrder.id}`);
  const at = (await (async () => { await tid("po-line-0").waitFor({ timeout: 5000 }); return dsOrder.lines.slice().sort((a, b) => a.position - b.position).findIndex((l) => l.catalogItemId === ds.id); })());
  await tid(`po-line-${at}`).locator('[role="button"][aria-label="Убрать позицию"]').first().click();
  await press("po-save");
  db = await dbWhen((d) => !linesOf(d, ds.id).length && (d.jobMaterials || []).some((m) => m.jobId === job && m.catalogItemId === ds.id && m.skipped), "removed and saved: «do not order»");
  await toJob();
  await press("job-orders-make");
  await tid("job-materials").waitFor({ timeout: 5000 });
  db = await store();
  h.expect(!linesOf(db, ds.id).length, "«Заказать» did not bring the removed line back");
  await textHas("mat-group-skip", new RegExp(`Нужно ${dsNeed} ft`), "it is listed as not ordered");
  await tap(`mat-back-${ds.id}`);
  await dbWhen((d) => qtyOf(d, ds.id) === dsNeed, "and back again");

  // 6. the measurement grows by 10 ft: the draft follows when opened, and says so
  const seeded = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const run = seeded.db.moduleData.gutters.elements.find((e) => e.id === "gr-demo-2");
  const grow = (o) => { for (const k of Object.keys(o || {})) { if (o[k] && typeof o[k] === "object") grow(o[k]); else if (o[k] === 264) o[k] = 384; } };
  grow(run);
  await h.seed("octo.db.v5", seeded);
  db = await store();
  const gOrder = live(db).find((o) => o.lines.some((l) => l.catalogItemId === gutter.id));
  await h.go(`/purchase-order/${gOrder.id}`);
  await p.waitForFunction(() => /Черновик заказа обновлён/.test(document.body.innerText), null, { timeout: 6000 }).catch(() => h.expect(false, "the draft says it was updated"));
  db = await dbWhen((d) => qtyOf(d, gutter.id) === need - 10 + 10, "10 ft more in the draft, our own stays");
  await h.shot("06-followed");

  // 6b. changed elsewhere while the draft stands open (another window of the site): the strip says the draft is behind, «Пересчитать»
  // brings it to the need; sending does not go over it
  const ownElsewhere = async (ownQty) => {
    const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    box.db.jobMaterials = box.db.jobMaterials.map((m) => (m.jobId === job && m.catalogItemId === gutter.id ? { ...m, ownQty } : m));
    await h.seedFromOtherWindow("octo.db.v5", box);
  };
  h.expect(!(await p.getByTestId("po-recount").count()), "a draft that follows the need has no strip");
  const draftNow = async () => (await store()).purchaseOrders.find((o) => o.id === gOrder.id);
  // with edits of one's own: never sent over it — «Сохраните и пересчитайте» with its button
  await p.getByPlaceholder("Примечание для поставщика").last().fill("к утру");
  await ownElsewhere("5");
  await textHas("po-recount", /Сохраните и пересчитайте/, "edits and a draft behind: said with the way out");
  await h.shot("06b-behind-edited");
  await press("po-send");
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => /Сохраните и пересчитайте/.test(e.innerText)), null, { timeout: 5000 });
  h.expect((await draftNow()).status === "draft", "not sent while the draft is behind and edited");
  await tid("po-recount").getByRole("button", { name: "Сохранить и пересчитать" }).click();
  await dbWhen((d) => qtyOf(d, gutter.id) === need + 5, "saved and counted again");
  h.expect((await draftNow()).note === "к утру", "the edit is kept");
  await tid("po-recount").waitFor({ state: "hidden", timeout: 5000 });
  // no edits: «Отправить» brings the draft to the need and does not send what the person has not seen
  await ownElsewhere("10");
  await textHas("po-recount", /Черновик отстаёт от работы/, "changed elsewhere: said on the open draft");
  h.expect(qtyOf(await store(), gutter.id) === need + 5, "nothing is changed by itself");
  await h.shot("06c-behind");
  h.expect(await p.getByTestId("toast").count() <= 1, "never a pile of toasts over the draft");
  await press("po-send");
  await dbWhen((d) => qtyOf(d, gutter.id) === need, "«Отправить» counts the draft again first");
  h.expect((await draftNow()).status === "draft", "…and does not send yet");
  await p.waitForFunction(() => /Обновили, не отправлено/.test(document.body.innerText), null, { timeout: 5000 }).catch(() => h.expect(false, "said: updated, not sent"));
  await tid("po-recount").waitFor({ state: "hidden", timeout: 5000 });

  // 7. the draft's line opens the same window
  const gAt = live(db).find((o) => o.id === gOrder.id).lines.slice().sort((a, b) => a.position - b.position).findIndex((l) => l.catalogItemId === gutter.id);
  await tap(`po-line-${gAt}-open`);
  await textHas("mat-need", new RegExp(`Нужно ${need + 10} ft`), "the window of the line: the new need");
  await textHas("mat-order", new RegExp(`^${need} ft`), "minus our own");
  await settle(p, { quietMs: 400 });
  await h.shot("07-window-from-draft");
  await pressEscUntilClosed(p, h.sheet());
  await p.getByTestId("mat-sheet").waitFor({ state: "hidden", timeout: 5000 });

  // 7a. a quantity typed by hand and a need that then changed: said on the line, both answers side by side
  const untouched = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  await h.go(`/purchase-order/${gOrder.id}`);
  await tid(`po-line-${gAt}`).locator("input").first().fill("70");
  await press("po-save");
  const typed = (d) => linesOf(d, gutter.id).some((l) => Number(l.qty) === 70);
  await dbWhen(typed, "the typed quantity is saved");
  await ownElsewhere("3");
  const differs = tid(`po-line-${gAt}-behind`);
  await differs.waitFor({ timeout: 5000 });
  await differs.scrollIntoViewIfNeeded();
  const act = await tid(`po-line-${gAt}-behind-action`).boundingBox();
  const keepIt = await tid(`po-line-${gAt}-behind-dismiss`).boundingBox();
  h.expect(!!act && !!keepIt, "the line that differs has both ways out");
  await h.shot("07a-line-differs");
  await tid(`po-line-${gAt}-behind-dismiss`).getByRole("button").click();
  await differs.waitFor({ state: "hidden", timeout: 5000 });
  h.expect(typed(await store()), "«Оставить»: the typed quantity stays");
  await h.seed("octo.db.v5", untouched);

  // 7b. the order is sent or cancelled from another phone while the draft is open and edited: never «Сохранено», the way to the order
  const goneElsewhere = async (status, words, press1, shot) => {
    const before = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    await h.go(`/purchase-order/${gOrder.id}`);
    await tid("po-line-0").waitFor({ timeout: 5000 });
    await p.getByPlaceholder("Примечание для поставщика").last().fill("позвонить заранее");
    const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    box.db.purchaseOrders = box.db.purchaseOrders.map((o) => (o.id === gOrder.id ? { ...o, status, revision: 1, sentAt: new Date().toISOString() } : o));
    await h.seedFromOtherWindow("octo.db.v5", box);
    await textHas("po-gone", words, "said on the open draft");
    await h.shot(shot);
    await press1();
    await p.waitForFunction((r) => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => new RegExp(r).test(e.innerText)), words.source, { timeout: 5000 }).catch(() => h.expect(false, `the toast says what happened (${words.source})`));
    h.expect(!/Сохранено|Отправлено/.test(await p.locator("body").innerText()), "never «Сохранено» over an order that is not a draft");
    await tid("po-gone").waitFor({ state: "hidden", timeout: 5000 });
    const d = await store();
    h.expect(d.purchaseOrders.find((o) => o.id === gOrder.id).status === status, "the order stays as it is");
    await h.seed("octo.db.v5", before);
  };
  await goneElsewhere("sent", /Заказ уже отправлен/, () => press("po-save"), "07b-sent-elsewhere");
  await goneElsewhere("sent", /Заказ уже отправлен/, () => press("po-send"), "07c-sent-elsewhere-send");
  await goneElsewhere("cancelled", /Заказ отменён/, () => tid("po-gone").getByRole("button", { name: "Открыть заказ" }).click(), "07d-cancelled-elsewhere");
  // what was typed is kept (the card «Правка заказа не сохранена» is shown by a cloud company only — the record is checked)
  const kept = await p.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).filter((v) => v && v.includes("po.rej.title") && v.includes("позвонить заранее")).length);
  h.expect(kept > 0, "the typed note is kept in the refused changes");

  // 8. sent: «В заказе PO-…», and «Заказать» makes no second order
  for (const o of live(await store())) {
    await h.go(`/purchase-order/${o.id}`);
    await press("po-send");
    await dbWhen((d) => d.purchaseOrders.find((x) => x.id === o.id).status === "sent", "sent");
    await openedDoc(p);
    await closeDoc(p);
  }
  db = await store();
  const count = live(db).length;
  const sentOrder = live(db).find((o) => o.lines.some((l) => l.catalogItemId === gutter.id));
  await toList();
  await textHas(`mat-row-${gutter.id}`, new RegExp(sentOrder.number ? `В заказе ${sentOrder.number}: ${need} ft` : `Уже заказано: ${need} ft`), "the row says where it is");
  await textHas("mat-all-ordered", /Всё уже заказано/, "said once on top");
  h.expect(await p.locator('[data-testid^="mat-sent-"]').locator("visible=true").count() >= count, "a row for every sent order");
  h.expect(!(await p.getByTestId("mat-make").count()), "nothing to make: no button");
  await textHas("mat-sent", /\d+ позици[яий] · отправлен/, "a sent order's row: how much, and when");
  await h.shot("08-ordered");
  h.expect(!/нет материалов/i.test(await p.locator("body").innerText()), "all ordered is never «нет материалов» on the list");
  await toJob();
  h.expect(!/нет материалов/i.test(await p.locator("body").innerText()), "…nor on the job");
  await press("job-orders-make");
  await tid("job-materials").waitFor({ timeout: 5000 });
  db = await store();
  h.expect(live(db).length === count && live(db).every((o) => o.status === "sent"), "no second order");

  // 9. a sent order's edit, and it starts to be received on another phone: «Сохранить» of the leave question never says «сохранён»
  // opened from the list, so «назад» of the browser is the app's own back on every width (no header arrow on a computer)
  await toList();
  await tap("mat-sent-0");
  await p.waitForURL(/\/purchase-order\//, { timeout: 5000 });
  const openedId = p.url().split("/purchase-order/")[1].split("?")[0];
  await p.getByPlaceholder("Примечание для поставщика").last().fill("ворота сбоку");
  const box9 = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  box9.db.purchaseOrders = box9.db.purchaseOrders.map((o) => (o.id === openedId ? { ...o, status: "partially_received" } : o));
  await h.seedFromOtherWindow("octo.db.v5", box9);
  await p.getByTestId("po-send").waitFor({ state: "hidden", timeout: 5000 });
  await p.goBack();
  await p.getByTestId("unsaved-save").locator("visible=true").click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => /не сохранены/.test(e.innerText)), null, { timeout: 5000 }).catch(() => h.expect(false, "said: not saved"));
  h.expect(!/Заказ сохранён/.test(await p.locator("body").innerText()), "never «Заказ сохранён» over an order that did not take it");

  // 10. the server refused the last change and the order is not read yet (rowVersion -1, isUnreadOrder): nothing says «сохранён» or «отменён»
  const set = async (patch) => {
    const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    box.db.purchaseOrders = box.db.purchaseOrders.map((o) => (o.id === sentOrder.id ? { ...o, ...patch } : o));
    await h.seed("octo.db.v5", box);
  };
  const said = (re, what) => p.waitForFunction((r) => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => new RegExp(r).test(e.innerText)), re.source, { timeout: 5000 }).catch(() => h.expect(false, what));
  const never = async (what) => h.expect(!/Заказ сохранён|Заказ отменён/.test(await p.locator("body").innerText()), what);
  const now = async () => (await store()).purchaseOrders.find((o) => o.id === sentOrder.id);
  await set({ status: "draft", rowVersion: -1 });
  await h.go(`/purchase-order/${sentOrder.id}`);
  await tid("po-unread").waitFor({ timeout: 5000 });
  await h.shot("09-unread");
  await p.getByPlaceholder("Примечание для поставщика").last().fill("к воротам");
  await press("po-save");
  await said(/Не сделано/, "«Сохранить»: not done, said");
  await never("never «Заказ сохранён» while the order is not read");
  await press("po-send");
  await said(/Не сделано/, "«Отправить»: not done, said");
  h.expect((await now()).status === "draft", "not sent");
  await tap("po-more");
  await p.getByTestId("po-cancel").locator("visible=true").first().click();
  await tap("po-cancel-yes", h.sheet());
  await said(/Не сделано/, "«Отменить заказ»: not done, said");
  await never("never «Заказ отменён» while the order is not read");
  h.expect((await now()).status === "draft", "not cancelled");

  // 11. the form was opened on one sending, another phone's sending is here now: «Сохранить» is not «сохранён»
  await set({ status: "sent", rowVersion: 3, sentAt: "2026-12-25T08:00:00.000Z" });
  await h.go(`/purchase-order/${sentOrder.id}`);
  await p.getByPlaceholder("Примечание для поставщика").last().fill("к гаражу");
  const box11 = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  box11.db.purchaseOrders = box11.db.purchaseOrders.map((o) => (o.id === sentOrder.id ? { ...o, sentAt: "2026-12-25T11:00:00.000Z" } : o));
  await h.seedFromOtherWindow("octo.db.v5", box11);
  await press("po-save");
  await said(/отправили с другого телефона/, "said: sent from another phone");
  await never("never «Заказ сохранён» over another phone's sending");

  // 12. «Отметить получение» while not read: the sheet's save is not «отмечено» and not «в очереди»
  await set({ status: "sent", rowVersion: -1 });
  await h.go(`/purchase-order/${sentOrder.id}`);
  await tid("po-unread").waitFor({ timeout: 5000 });
  await press("po-receive");
  await press("po-recv-all");
  await press("po-recv-save");
  await said(/Не сделано/, "«Получение»: not done, said");
  h.expect(!/Получение отмечено|в очереди/i.test(await p.locator("body").innerText()), "never «отмечено» or «в очереди»");
  h.expect((await now()).status === "sent", "nothing is marked");
};
