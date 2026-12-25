/**
 * #5318, the walk «as a contractor»: a supplier chosen for the whole order is not «another supplier»; more came than was ordered — said
 * first; need below ordered — said; the received and the way to a sent order in «Материалы»; cancelled orders folded on the job; an empty
 * draft; our own gaps are not words on a line.
 */
const { objSection } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const press = (id) => tid(id).locator('[role="button"]').first().click();
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const stored = async (id) => (await read()).db.purchaseOrders.find((o) => o.id === id);
  const body = () => p.locator("body").innerText();
  const shot = async (name) => { await settle(p, { quietMs: 400 }); await h.shot(name); };
  const LONG = "Railing bracket, heavy duty, powder coated, for square posts and handrail, with screws and end caps";
  const now = new Date().toISOString();
  const line = (id, over) => ({ id, position: 0, catalogItemId: "cat-bracket", name: LONG, qty: "27", unit: "ea", itemUnit: "ea", packSize: "1", receivedQty: "0", checkPack: false, ...over });
  const order = (id, status, lines, over) => ({ id, jobId: "j2", supplierId: "sup-hd", status, revision: status === "draft" ? 0 : 1, fulfillment: "delivery", printPrices: false, taxRatePpm: 102500, createdAt: now, ...(status === "draft" ? {} : { sentAt: now }), lines, ...over });

  await h.go("/today");
  await p.waitForFunction(() => !!localStorage.getItem("octo.db.v5"), null, { timeout: 8000 });
  const base = await read();
  base.db.jobs.find((j) => j.id === "j2").estimateId = "e6";
  const put = async (orders, catalog) => {
    const box = JSON.parse(JSON.stringify(base));
    box.db.purchaseOrders = box.db.purchaseOrders.filter((o) => o.jobId !== "j2").concat(orders);
    if (catalog) box.db.catalog = box.db.catalog.map((c) => (/^cat-(bracket|led)$/.test(c.id) ? { ...c, ...catalog } : c));
    await h.seed("octo.db.v5", box);
  };
  const plan = async () => {
    await h.go("/job/plan?jobId=j2");
    await tid("job-materials").waitFor({ timeout: 6000 });
  };
  const openPo = async (id) => {
    await h.go(`/purchase-order/${id}`);
  };

  // 1. the supplier is chosen for the whole order; the price list names none
  const sup = base.db.suppliers.find((s) => s.id === "sup-sw") ?? base.db.suppliers.find((s) => s.id !== "sup-hd");
  await put([order("po-d", "draft", [line("l1", { qty: "5", bomQty: "5" })], { supplierId: sup.id })], { supplierId: undefined, supplier: undefined, supplierName: undefined });
  await openPo("po-d");
  await tid("po-line-0").waitFor({ timeout: 5000 });
  h.expect(!(await p.getByTestId("po-line-0-elsewhere").count()), "no «Другой поставщик» when the price list names none");
  await plan();
  h.expect(!(await p.getByTestId("mat-elsewhere").count()), "…nor in the list");
  await tid(`mat-group-${sup.id}`).waitFor({ timeout: 5000 }).catch(() => h.expect(false, "the row is listed under the supplier of its draft"));
  await shot("5453-01-whole-order-supplier");

  // 2. + 3. + 5. ordered 27, needed 12
  await put([order("po-s", "sent", [line("l2", {})]), order("po-x", "cancelled", [line("l3", { qty: "2" })])]);
  await plan();
  await tid("mat-over-cat-bracket").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "said in «Материалы»: more ordered than needed"));
  h.expect(/Заказано 27 ea, нужно 12 ea: лишних 15 ea/.test(await body()), "with the three numbers");
  await tid("mat-sent").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "a sent order opens from the list while there is more to order"));
  await shot("5453-02-over-and-sent");
  await openPo("po-s");
  await tid("po-line-0-over").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "said in the order"));
  await tid("po-line-0-over").scrollIntoViewIfNeeded();
  await shot("5453-03-over-in-order");
  h.expect((await stored("po-s")).status === "sent" && (await stored("po-s")).lines[0].qty === "27", "nothing is cancelled or changed by itself");
  const field = () => tid("po-recv-0").locator("input").first();
  const receive = async (q) => {
    await press("po-receive");
    await tid("po-recv-0").waitFor({ timeout: 5000 });
    if (q !== undefined) await field().fill(q);
  };
  const got = async (n, what) => {
    await p.waitForFunction((v) => JSON.parse(localStorage.getItem("octo.db.v5")).db.purchaseOrders.find((o) => o.id === "po-s").lines[0].receivedQty === v, n, { timeout: 5000 }).catch(() => {});
    const v = (await stored("po-s")).lines[0].receivedQty;
    h.expect(v === n, `${what} (${v})`);
  };
  await receive("10");
  await press("po-recv-save");
  await got("10", "the first delivery");
  await receive();
  h.expect((await field().inputValue()) === "", "the field is this delivery, empty");
  h.expect(/получено 10 · осталось 17/.test(await tid("po-recv-0").innerText()), "what came and what is left");
  await field().fill("5");
  await shot("5453-04-receive");
  await press("po-recv-save");
  await got("15", "the second delivery is added");
  await plan();
  await tid("mat-came-cat-bracket").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "«Получено» at the ordered material"));
  h.expect(/Получено 15 ea из 27 ea|Получено 15 из 27 ea/.test(await body()), "«Получено 15 из 27»");
  await shot("5453-05-received");
  await openPo("po-s");
  await receive("25");
  await press("po-recv-save");
  await tid("po-recv-over").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "more than ordered is asked first"));
  h.expect(/40 из 27 ea/.test(await tid("po-recv-over").innerText()), "«40 из 27»");
  await shot("5453-06-more-came");
  await tid("po-recv-over-back").click();
  await tid("po-recv-over").waitFor({ state: "hidden", timeout: 5000 });
  h.expect((await stored("po-s")).lines[0].receivedQty === "15", "«Отмена» keeps nothing");
  await press("po-recv-save");
  await tid("po-recv-over-ok").click();
  await got("40", "accepted after the question");

  // 5. cancelled orders: folded on the job
  await h.go("/job/j2");
  await objSection(p, "job-screen", "money");
  await tid("job-po-cancelled").waitFor({ timeout: 6000 }).catch(() => h.expect(false, "cancelled orders are seen on the job, folded"));
  h.expect(!(await p.getByTestId("job-po-po-x").count()), "folded");
  await tid("job-po-cancelled").click();
  await tid("job-po-po-x").waitFor({ timeout: 5000 });
  await shot("5453-07-cancelled");

  // 4. an empty draft: not listed; opened — says what to do
  await put([order("po-e", "draft", [], { supplierId: sup.id })]);
  await h.go("/job/j2");
  await objSection(p, "job-screen", "money");
  await tid("job-orders").waitFor({ timeout: 6000 });
  h.expect(!(await p.getByTestId("job-po-po-e").count()), "an empty draft is not listed on the job");
  await openPo("po-e");
  await tid("po-empty").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "an open empty draft says what to do"));
  await shot("5453-08-empty-draft");
  await tid("po-empty-action").click();
  await tid("job-materials").waitFor({ timeout: 5000 });

  // 6. our own gaps: not words on a line; the pack is asked about only with a way to set it
  await put([order("po-g", "draft", [
    line("l4", { qty: "1", unit: "box", packSize: undefined, checkPack: true, note: "color code not set" }),
    line("l5", { position: 1, catalogItemId: "cat-led", name: "LED bulb A19", qty: "1", packSize: undefined, checkPack: true }),
  ])], { packSize: undefined });
  await openPo("po-g");
  await tid("po-line-0-pack").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "asked about the pack, with a button"));
  h.expect(!/проверьте упаковку|code not set/i.test(await body()), "no «проверьте упаковку», no «code not set»"); // i18n-old: ok
  h.expect(!(await p.getByTestId("po-line-1-pack").count()), "the same unit: nothing to ask");
  await tid("po-line-0-pack").scrollIntoViewIfNeeded();
  await shot("5453-09-pack");
  await tid("po-line-0-pack-action").click();
  await p.waitForURL(/\/catalog\/cat-bracket/, { timeout: 5000 });
};
