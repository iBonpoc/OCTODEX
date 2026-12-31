/**
 * e2e 5232 «Закупки» (#5230; docs/specs/87 §3, §5 п.5) — «Поставщики» and «Заказы поставщикам» are one screen «Закупки» with a switch
 * «Заказы · Поставщики», the open orders first: one row in «Ещё» and in the side menu, the view stays after a reload, the old
 * /suppliers address opens the suppliers, an empty view has its button; sales has neither the row nor the screen.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width >= 820;
  const url = () => new URL(p.url());
  const id = (t) => p.getByTestId(t).locator("visible=true");
  const view = (k) => id(`purchasing-view-${k}`).first();
  const at = (v) => url().pathname === "/purchase-orders" && (url().searchParams.get("view") ?? "orders") === v;

  await h.go("/more");
  h.expect((await p.locator('[data-testid="more-suppliers"], [data-testid="side-suppliers"]').count()) === 0, "no row of its own for the suppliers");
  const row = p.locator(`[data-testid="${wide ? "side" : "more"}-purchase-orders"]:visible`).first();
  h.expect(/Закупки и поставщики/.test(await row.innerText()), "the row says «Закупки и поставщики»");
  await row.click();
  await id("po-card-po-demo-1").first().waitFor({ timeout: 8000 });
  h.expect((await view("orders").getAttribute("aria-selected")) === "true" && (await view("suppliers").getAttribute("aria-selected")) === "false", "it opens on the orders");
  h.expect((await p.getByText("Закупки и поставщики", { exact: true }).locator("visible=true").count()) >= 1, "the title is the row's name");
  h.expect((await id("po-new").count()) === 1 && (await id("sup-new").count()) === 0, "«＋» makes an order here");
  // «?» tells about the view that is open
  const helpSays = async (words) => {
    const mark = p.getByRole("button", { name: /: Закупки и поставщики$/ }).locator("visible=true").first();
    await mark.waitFor({ timeout: 5000 });
    // #5495: a view just switched to draws its title and «?» unseen until the title is measured (#5377), and «?» stands elsewhere
    // meanwhile — a press aimed there lands on nothing. Pressed once it is seen, in its place
    await p.waitForFunction((el) => {
      for (let e = el; e; e = e.parentElement) if (getComputedStyle(e).opacity === "0") return false;
      return true;
    }, await mark.elementHandle(), { timeout: 5000 });
    await mark.click();
    await p.getByText(words).locator("visible=true").first().waitFor({ timeout: 5000 });
    await pressEscUntilClosed(p, p.getByText(words).locator("visible=true").first());
  };
  await helpSays(/открыты «Заказы»/);
  await h.shot("orders");
  await view("suppliers").click();
  await id("sup-card-sup-hd").first().waitFor({ timeout: 5000 });
  h.expect(at("suppliers"), `the address keeps the view (${p.url()})`);
  h.expect((await id("sup-new").count()) === 1 && (await id("po-new").count()) === 0, "«＋» makes a supplier here");
  await helpSays(/открыты «Поставщики»/);
  await h.shot("suppliers");
  await p.reload();
  await id("sup-card-sup-hd").first().waitFor({ timeout: 8000 });
  if (!wide) {
    // the switch is not a step of the history: one «‹ Ещё» leaves the screen
    await id("back-more").click();
    await p.waitForURL((u) => u.pathname === "/more", { timeout: 5000 });
  }

  // the old addresses
  await h.go("/suppliers");
  await id("sup-card-sup-hd").first().waitFor({ timeout: 8000 });
  h.expect(at("suppliers"), `/suppliers opens the suppliers view (${p.url()})`);
  if (!wide) h.expect((await id("back-more").count()) === 1, "«‹ Ещё» on the old address too");
  await h.go("/purchase-orders");
  await id("po-card-po-demo-1").first().waitFor({ timeout: 8000 });
  h.expect(at("orders"), `/purchase-orders opens the orders (${p.url()})`);

  // «Закрытые» empty while there are open orders: its own words, no button, no «create an order»
  await h.seed("octo.filter.purchase-orders.v1.lane", "done");
  await h.go("/purchase-orders");
  await p.getByText("Закрытых заказов нет", { exact: true }).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await id("po-empty-new").count()) === 0, "no button on the empty closed orders");
  await h.seed("octo.filter.purchase-orders.v1.lane", "open");

  // nothing yet: what to do and the button that does it
  const db = await h.db();
  const state = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  await h.seed("octo.db.v5", { ...state, db: { ...db, purchaseOrders: [], suppliers: [] } });
  await h.go("/purchase-orders");
  await p.getByText(/Открытых заказов нет — нажмите «Новый заказ»/).locator("visible=true").first().waitFor({ timeout: 8000 });
  await id("po-empty-new").first().click();
  await p.waitForURL((u) => u.pathname === "/purchase-order/new", { timeout: 5000 });
  await h.go("/purchase-orders?view=suppliers");
  await id("sup-empty-new").first().click();
  await p.waitForURL((u) => u.pathname === "/suppliers/new", { timeout: 5000 });

  // sales: no row, the screen is closed
  await h.seed("octo.role.v1", "sales");
  await h.go("/more");
  h.expect((await p.locator('[data-testid="more-purchase-orders"], [data-testid="side-purchase-orders"]').count()) === 0, "sales: no «Закупки»");
  await h.go("/purchase-orders");
  h.expect((await p.getByTestId("purchasing-view-orders").count()) === 0, "sales: «Закупки» is closed");
};
