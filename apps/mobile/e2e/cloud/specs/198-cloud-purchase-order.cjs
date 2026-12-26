/**
 * e2e 198 cloud — spec 37 SUP2 against a real Supabase: an order for stock made on the phone → the server's number
 * PO-…, a draft (t26); the supplier and a line from the price list → «Отправить» → sent, revision 1, the supplier's
 * snapshot; «Отметить получение» → public.po_receive → received; the expected cost only in the side table.
 * #5257: the answer to «sent» is lost on its way (the server has it) — the order goes again, the marking is still written.
 * #5318: more of one line came than was ordered — the server takes the whole marking, the right lines of it too.
 * The supplier and the item are put in through the API (test prices); everything else through the app.
 */
const { signIn, waitRows } = require("../signIn.cjs");
const { openedDoc, closeDoc } = require("../../docView.cjs");

// #5257: the answer this spec itself cuts off (route.abort) — only that exact line, any other console error still fails it
exports.allowConsole = [/^Failed to load resource: net::ERR_FAILED$/];

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const a1 = seed.users.a1;
  await signIn(h, a1);
  const tag = `P198 ${Date.now().toString(36)}`;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SERVICE_ROLE_KEY;
  const post = async (table, row) => {
    const r = await fetch(`${seed.url}/rest/v1/${table}`, {
      method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=representation" }, body: JSON.stringify(row),
    });
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`);
    return (await r.json())[0];
  };
  const patch = async (table, id, row) => {
    const r = await fetch(`${seed.url}/rest/v1/${table}?id=eq.${id}`, { method: "PATCH", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(row) });
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`);
  };
  const sup = await post("suppliers", { company_id: a1.companyId, name: `${tag} Supply`, phone: "555-0198" });
  const item = await post("catalog_items", { company_id: a1.companyId, kind: "material", name: `${tag} bracket (test)`, unit: "ea", unit_price_cents: 0, supplier_id: sup.id, purchase_unit: "box", pack_size: 50 });
  await post("catalog_item_costs", { item_id: item.id, company_id: a1.companyId, unit_cost_cents: 37 });
  const tap = (id, scope = p) => scope.getByTestId(id).locator("visible=true").first().locator('[role="button"]').first().click();

  // the phone reads the new supplier and item
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.cloud.v1.")).forEach((k) => localStorage.removeItem(k)));
  await h.go("/purchase-orders");
  await p.getByRole("button", { name: "Новый заказ" }).first().click();
  await p.waitForURL(/\/purchase-order\/new/, { timeout: 10000 });
  // nothing is made on opening (review SUP2-б №4): no empty numbered order
  h.expect((await admin(`purchase_orders?select=id&company_id=eq.${a1.companyId}&supplier_id=is.null`)).length === 0, "opening «Новый заказ» makes nothing on the server");
  await tap("po-supplier");
  await h.sheet().getByTestId(`sup-pick-${sup.id}`).locator('[role="button"]').first().click();
  await tap("po-add");
  await h.sheet().getByPlaceholder(/Найти|Search|Поиск/).first().fill(tag);
  await h.sheet().getByText(`${tag} bracket (test)`, { exact: true }).first().click();
  await p.getByTestId("po-qty-0").locator("visible=true").first().locator("input").first().fill("2");
  // #5257: the server writes «sent», the phone never hears it — after the page is opened again the order goes a second time
  let lost = 0;
  const orders = /\/rest\/v1\/purchase_orders(\?|$)/;
  await p.route(orders, async (route) => {
    const q = route.request();
    if (lost || q.method() !== "PATCH" || q.postDataJSON()?.status !== "sent") return route.fallback();
    lost += 1;
    await route.fetch();
    return route.abort("failed");
  });
  await tap("po-send");
  // the web shows the order's PDF in the document view (#4821): it covers the screen — closed before going on
  await openedDoc(p);
  await closeDoc(p);
  const [made] = await waitRows(admin, `purchase_orders?select=id,number&supplier_id=eq.${sup.id}`, (r) => r.length === 1 && /^PO-/.test(r[0].number), "the order with the server's number");
  const id = made.id;
  const [sent] = await waitRows(admin, `purchase_orders?select=status,revision,supplier_id,supplier_name&id=eq.${id}`, (r) => r[0]?.status === "sent", "the sent order");
  h.expect(sent.revision === 1 && sent.supplier_id === sup.id && sent.supplier_name === `${tag} Supply`, `sent with the supplier's snapshot (${JSON.stringify(sent)})`);
  const [line] = await waitRows(admin, `purchase_order_lines?select=id,qty,unit,check_pack&po_id=eq.${id}&deleted_at=is.null`, (r) => r.length === 1, "the line");
  h.expect(Number(line.qty) === 2 && line.unit === "box" && line.check_pack === false, `the line in boxes (${JSON.stringify(line)})`);
  const [cost] = await waitRows(admin, `purchase_order_line_costs?select=unit_cost_cents&line_id=eq.${line.id}`, (r) => r.length === 1, "the expected cost");
  h.expect(cost.unit_cost_cents === 1850, `a box of 50 at $0.37 = $18.50 (${cost.unit_cost_cents})`);

  // what came
  await h.go(`/purchase-order/${id}`);
  await tap("po-receive");
  await tap("po-recv-all", h.sheet());
  await tap("po-recv-save", h.sheet());
  const [rec] = await waitRows(admin, `purchase_orders?select=status,received_at&id=eq.${id}`, (r) => r[0]?.status === "received", "the received order");
  h.expect(!!rec.received_at, "received, with the time");
  h.expect(lost === 1, `the answer to «sent» was lost once (${lost})`);
  // one step for each change — made, the draft, sent, received: the repeat moved nothing
  const [ver] = await admin(`purchase_orders?select=row_version,revision&id=eq.${id}`);
  h.expect(Number(ver.row_version) === 4 && ver.revision === 1, `the repeat did not move the version (${JSON.stringify(ver)})`);
  await p.unroute(orders);
  await h.shot("received");

  // #5318: three lines, the first came with one more than ordered: all three are written, the order is received
  const po = await post("purchase_orders", { company_id: a1.companyId, supplier_id: sup.id, status: "draft", fulfillment: "delivery" });
  const lines = [];
  for (const [i, qty] of [[0, 2], [1, 3], [2, 4]]) lines.push(await post("purchase_order_lines", { company_id: a1.companyId, po_id: po.id, position: i, name: `${tag} part ${i} (test)`, qty, unit: "ea" }));
  await patch("purchase_orders", po.id, { status: "sent", revision: 1, sent_at: new Date().toISOString() });
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.cloud.v1.")).forEach((k) => localStorage.removeItem(k)));
  await h.go(`/purchase-order/${po.id}`);
  await tap("po-receive");
  for (const [i, n] of [[0, "3"], [1, "3"], [2, "4"]]) await p.getByTestId(`po-recv-${i}`).locator("visible=true").first().locator("input").first().fill(n);
  await tap("po-recv-save", h.sheet());
  await p.getByTestId("po-recv-over-ok").locator("visible=true").first().click();
  await waitRows(admin, `purchase_orders?select=status&id=eq.${po.id}`, (r) => r[0]?.status === "received", "the order with more than ordered is received");
  const came = await admin(`purchase_order_lines?select=received_qty&po_id=eq.${po.id}&order=position`);
  h.expect(came.map((l) => Number(l.received_qty)).join() === "3,3,4", `what came of every line (${JSON.stringify(came)})`);
  h.expect(!(await p.getByText("Не сохранено", { exact: false }).locator("visible=true").count()), "nothing is refused");
  await h.shot("received-more");
};
